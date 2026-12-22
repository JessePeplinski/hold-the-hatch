import { DurableObject } from "cloudflare:workers";
import { Room } from "./room.js";

const LETTERS = "BCDFGHJKLMNPQRSTVWXZ"; // no vowels, so codes never spell anything
const ROOM_LIFE = 12 * 3600e3;
const LOBBY_IDLE = 45 * 60e3;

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
    const m = url.pathname.match(/^\/api\/room\/([A-Z]{4})$/);
    if (m && req.headers.get("Upgrade") === "websocket") return env.SHELTER.getByName(m[1]).fetch(req);
    return new Response("Not found", { status: 404 });
  },
};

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
    this.room ||= new Room(this.code, crypto.getRandomValues(new Uint32Array(1))[0]);
    if (this.room.open(conn)) {
      this.run();
      const bye = () => { this.room?.close(conn); if (!this.room?.conns.size) this.halt(); };
      ws.addEventListener("message", (e) => { this.lastSeen = Date.now(); this.room?.message(conn, e.data); });
      ws.addEventListener("close", bye);
      ws.addEventListener("error", bye);
    }
    return new Response(null, { status: 101, webSocket: client });
  }
  run() {
    this.lastSeen = Date.now();
    if (this.timer) return;
    let last = Date.now();
    this.timer = setInterval(() => {
      const now = Date.now(), dt = (now - last) / 1000;
      last = now;
      try { this.room.tick(dt); } catch (e) { console.error("tick failed", e); }
      if (this.room.state !== "play" && now - this.lastSeen > LOBBY_IDLE)
        for (const c of [...this.room.conns]) { c.send(JSON.stringify({ k: "err", text: "This shelter closed because nothing was happening.", fatal: true })); c.close("idle"); }
    }, 50);
  }
  halt() { clearInterval(this.timer); this.timer = null; }
}
