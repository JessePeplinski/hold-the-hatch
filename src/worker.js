import { DurableObject, WorkerEntrypoint } from "cloudflare:workers";
import { Room } from "./room.js";
import { oopsNote } from "./notes.js";

const LETTERS = "BCDFGHJKLMNPQRSTVWXZ"; // no vowels, so codes never spell anything
const ROOM_LIFE = 12 * 3600e3;
const LOBBY_IDLE = 45 * 60e3;
const OOPS_MAX = 4000, OOPS_RATE = 60; // the longest report taken, and how many a minute
let oopsAt = 0, oopsCount = 0;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.headers.get("Origin") && req.headers.get("Origin") !== url.origin) return new Response("Wrong origin", { status: 403 });
    if (url.pathname === "/api/room" && req.method === "POST") {
      for (let k = 0; k < 6; k++) {
        const code = Array.from(crypto.getRandomValues(new Uint8Array(4)), (v) => LETTERS[v % LETTERS.length]).join("");
        if (await env.SHELTER.getByName(code).claim(code)) return Response.json({ code });
      }
      return Response.json({ error: "No free shelters right now" }, { status: 503 });
    }
    if (url.pathname === "/api/oops" && req.method === "POST") {
      const now = Date.now();
      if (now - oopsAt > 60e3) (oopsAt = now), (oopsCount = 0);
      if (++oopsCount > OOPS_RATE) return new Response(null, { status: 429 });
      if (+req.headers.get("Content-Length") > OOPS_MAX) return new Response(null, { status: 413 });
      const raw = await req.text(), note = raw.length <= OOPS_MAX && oopsNote(raw, req.headers.get("User-Agent") || "");
      if (!note) return new Response(null, { status: 400 });
      console.error(note);
      return new Response(null, { status: 204 });
    }
    const m = url.pathname.match(/^\/api\/room\/([A-Z]{4})$/);
    if (m && req.headers.get("Upgrade") === "websocket") return env.SHELTER.getByName(m[1]).fetch(req);
    return new Response("Not found", { status: 404 });
  },
};

// Writes a line to the log in a request of its own. A room's own request lasts as long as somebody is connected,
// and what it logs may only show up once that ends, or not at all if a deploy cuts it off.
export class Notes extends WorkerEntrypoint {
  write(note) { (note.note === "tick" ? console.error : console.log)(note); }
}

export class Shelter extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => { this.code = await ctx.storage.get("code"); });
  }
  async claim(code) {
    if (this.code) return false;
    this.code = code;
    await this.ctx.storage.put("code", code);
    await this.ctx.storage.setAlarm(Date.now() + ROOM_LIFE);
    return true;
  }
  async alarm() {
    // Give the code back, unless people are still playing.
    if (this.room?.conns.size) return void (await this.ctx.storage.setAlarm(Date.now() + 3600e3));
    this.code = this.room = undefined;
    await this.ctx.storage.deleteAll();
  }
  fetch() {
    const [client, ws] = Object.values(new WebSocketPair());
    // Plain accept: a running game keeps this object in memory anyway, so hibernation buys nothing.
    ws.accept();
    const conn = {
      send: (s) => { try { if (ws.readyState === 1) ws.send(s); } catch {} },
      close: (why) => { try { ws.close(1000, why); } catch {} },
    };
    if (!this.code) {
      conn.send(JSON.stringify({ k: "err", text: "No shelter with that code. Check it, or host your own.", fatal: true }));
      conn.close("missing");
      return new Response(null, { status: 101, webSocket: client });
    }
    if (!this.room) {
      this.room = new Room(this.code, crypto.getRandomValues(new Uint32Array(1))[0]);
      this.room.note = (note) => this.note(note);
      this.broke = new Set();
    }
    if (this.room.open(conn)) {
      this.run();
      const bye = () => { this.room?.close(conn); if (!this.room?.conns.size) this.halt(); };
      ws.addEventListener("message", (e) => { this.lastSeen = Date.now(); this.room?.message(conn, e.data); });
      ws.addEventListener("close", bye);
      ws.addEventListener("error", bye);
    }
    return new Response(null, { status: 101, webSocket: client });
  }
  note(note) { this.ctx.waitUntil(this.ctx.exports.Notes.write(note).catch(() => console.log(note))); }
  // The game loop runs 20 times a second, so the same mistake is only written down once a room.
  oops(e) {
    const message = String(e?.message ?? e).slice(0, 300), w = this.room.world;
    if (this.broke.size >= 5 || this.broke.has(message)) return;
    this.broke.add(message);
    this.note({ note: "tick", message, stack: String(e?.stack ?? "").slice(0, 1500), run: w?.seed, map: w?.map, wave: w?.wave });
  }
  run() {
    this.lastSeen = Date.now();
    if (this.timer) return;
    let last = Date.now();
    this.timer = setInterval(() => {
      const now = Date.now(), dt = (now - last) / 1000;
      last = now;
      try { this.room.tick(dt); } catch (e) { this.oops(e); }
      if (this.room.state !== "play" && now - this.lastSeen > LOBBY_IDLE)
        for (const c of [...this.room.conns]) { c.send(JSON.stringify({ k: "err", text: "This shelter closed because nothing was happening.", fatal: true })); c.close("idle"); }
    }, 50);
  }
  halt() { clearInterval(this.timer); this.timer = null; }
}
