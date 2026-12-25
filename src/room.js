// One shelter: seats, lobby, host controls and the game loop. No Cloudflare code in here,
// so tests can drive a full 16-player room in plain Node.
import { World } from "./sim.js";
import { gameNote } from "./notes.js";
import { MAX_PLAYERS, MAPS, MAP_IDS, ROLES, ROLE_IDS, CALLOUTS, PINGS, SIZE, CHAT_MAX, AMMO, cleanLook, lookFor } from "./defs.js";

const HELPERS = ["Rusty", "Dot", "Gizmo", "Pickles", "Hank", "Olive", "Sprocket", "Biscuit", "Mabel", "Fuse", "Clementine", "Duke", "Penny", "Moss", "Walt", "Beans"];
const SEAT_HOLD = 45000; // how long a dropped player keeps their seat
const MAX_CONNS = 80;

const defaultName = (id) => `Survivor ${id.slice(1)}`;
export const cleanName = (v) => String(v ?? "").normalize("NFKC").replace(/[^\p{L}\p{N} _.\-!?]/gu, "").replace(/\s+/g, " ").trim().slice(0, 14);

// Any language and emoji are fine. Control and text-direction characters, and stacks of accents, are not.
export const cleanChat = (v) => [...(typeof v === "string" ? v : "").replace(/[\p{Cc}\p{Zl}\p{Zp}\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/gu, " ").replace(/(\p{M}{2})\p{M}+/gu, "$1").replace(/\s+/g, " ").trim()].slice(0, CHAT_MAX).join("").trim();

export class Room {
  constructor(code, seed = 1, now = Date.now) {
    this.code = code;
    this.seed = seed;
    this.now = now;
    this.state = "lobby";
    this.conns = new Set();
    this.seats = new Map(); // id -> { id, token, name, role, look, conn, leftAt }
    this.watchers = [];
    this.bots = []; // the helper bots standing in the lobby: { name, role }
    this.host = null;
    this.target = 6; // helper bots fill the crew up to this size
    this.map = "any"; // or one of MAPS
    this.banned = new Set();
    this.world = null;
    this.next = 1;
    this.beat = 0;
    this.note = () => {}; // the server listens here for how each game went
    this.leftOn = null; // so people dropping in and out don't count as leaving over and over
  }

  // conn: { send(string), close(reason) }
  open(conn) {
    if (this.conns.size >= MAX_CONNS) { conn.send(JSON.stringify({ k: "err", text: "This shelter is packed. Try again soon.", fatal: true })); conn.close("full"); return false; }
    conn.budget = 90;
    conn.budgetAt = this.now();
    this.conns.add(conn);
    return true;
  }
  close(conn) {
    if (!this.conns.delete(conn)) return;
    this.watchers = this.watchers.filter((w) => w.conn !== conn);
    const seat = conn.seat;
    if (seat && seat.conn === conn) {
      seat.conn = null;
      seat.leftAt = this.now();
      const p = this.world?.players.get(seat.id);
      if (p) p.away = true;
      if (this.state === "lobby") this.seats.delete(seat.id);
      this.pickHost();
      this.seatWatchers();
    }
    if (seat && this.state === "play" && ![...this.seats.values()].some((s) => s.conn) && this.leftOn !== this.world.wave) { this.leftOn = this.world.wave; this.note(gameNote(this.world, "left")); }
    this.syncRoom();
  }

  message(conn, raw) {
    if (typeof raw !== "string" || raw.length > 300) return;
    const t = this.now();
    conn.budget = Math.min(90, conn.budget + ((t - conn.budgetAt) / 1000) * 60);
    conn.budgetAt = t;
    if (conn.budget < 1) return;
    conn.budget--;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!Array.isArray(m)) return;
    if (m[0] === "hi") return this.hello(conn, m);
    const seat = conn.seat;
    // Name, job and look can change any time before a seat too: while waiting for one, or setting up to join a game already going.
    const who = seat || conn.setup || this.watchers.find((w) => w.conn === conn);
    if (!who) return;
    if (m[0] === "look") { const look = cleanLook(m[1]); if (look) { who.look = look; this.syncRoom(); } return; }
    if (m[0] === "tour") { who.tour = m[1] === 1; return seat && this.syncRoom(); } // reading the overview, so the host can wait for them
    if (m[0] === "name") {
      who.name = cleanName(m[1]) || (seat ? defaultName(seat.id) : "");
      const p = seat && this.world?.players.get(seat.id);
      if (p) p.name = who.name;
      return this.syncRoom();
    }
    if (!seat) {
      if (m[0] === "role" && ROLES[m[1]]) who.role = m[1];
      if (m[0] === "in" && conn.setup) this.admit(who);
      return;
    }
    const host = seat.id === this.host;
    const p = this.world?.players.get(seat.id);
    if (m[0] === "role" && ROLES[m[1]] && (this.state !== "play" || this.world.phase !== "wave")) {
      seat.role = m[1];
      if (p) p.role = m[1];
      return this.syncRoom();
    }
    if (host && m[0] === "start" && this.state === "lobby") return this.start();
    if (host && m[0] === "map" && this.state === "lobby" && (m[1] === "any" || (typeof m[1] === "string" && Object.hasOwn(MAPS, m[1])))) { this.map = m[1]; return this.syncRoom(); }
    if (host && m[0] === "again" && (this.state === "over" || this.state === "won")) return this.backToLobby();
    if (host && m[0] === "more" && this.state === "won") return this.keepGoing();
    if (host && m[0] === "crew" && Number.isInteger(m[1])) { this.target = Math.max(0, Math.min(MAX_PLAYERS, m[1])); this.syncBots(); return this.syncRoom(); }
    if (host && m[0] === "kick" && m[1] !== seat.id) return this.kick(m[1]);
    if (this.state !== "play" || !p) return;
    if (m[0] === "say") {
      const text = cleanChat(m[1]);
      // Five quick messages, then one a second.
      seat.chat = Math.min(5, (seat.chat ?? 5) + (t - (seat.chatAt ?? t)) / 1000);
      seat.chatAt = t;
      if (!text || seat.chat < 1) return;
      seat.chat--;
      return this.broadcast(JSON.stringify({ k: "chat", id: seat.id, name: seat.name, role: seat.role, text }));
    }
    if (m[0] === "ping") {
      const [, kind, x, y] = m;
      if (typeof kind !== "string" || !Object.hasOwn(PINGS, kind) || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > SIZE || y > SIZE) return;
      // Three quick ones, then one a second.
      seat.pings = Math.min(3, (seat.pings ?? 3) + (t - (seat.pingAt ?? t)) / 1000);
      seat.pingAt = t;
      if (seat.pings < 1) return;
      seat.pings--;
      return this.broadcast(JSON.stringify({ k: "ping", id: seat.id, name: seat.name, kind, l: p.l, x: Math.round(x), y: Math.round(y) }));
    }
    if (m[0] === "c") {
      if (CALLOUTS[m[1]] && t - (seat.called || 0) > 1500) { seat.called = t; this.world.fx.push(["say", p.id, m[1]]); }
      return;
    }
    this.world.command(p, m);
  }

  // `setup` asks to pick a name, job and look before dropping into a game that is already going.
  hello(conn, [, token, name, role, look, setup]) {
    if (conn.seat || conn.watching || conn.setup) return;
    token = String(token ?? "").slice(0, 40);
    if (token.length < 8) return;
    const who = { token, name: cleanName(name), role: ROLES[role] ? role : "builder", look: cleanLook(look), conn };
    if (setup && this.state !== "lobby" && !this.banned.has(token) && ![...this.seats.values()].some((s) => s.token === token)) { conn.setup = who; return this.syncRoom(); }
    this.admit(who);
  }
  // Give them their old seat back, a new one, or a place in line.
  admit(who) {
    const { conn, token } = who;
    conn.setup = null;
    if (this.banned.has(token)) { conn.send(JSON.stringify({ k: "err", text: "The host removed you from this shelter.", fatal: true })); return conn.close("removed"); }
    const old = [...this.seats.values()].find((s) => s.token === token);
    if (old) {
      const stale = old.conn;
      old.conn = conn;
      old.leftAt = 0;
      old.tour = false;
      if (who.look) old.look = who.look;
      conn.seat = old;
      if (stale) { stale.seat = null; stale.send(JSON.stringify({ k: "err", text: "You joined from another tab.", fatal: true })); stale.close("replaced"); this.conns.delete(stale); }
      const p = this.world?.players.get(old.id);
      if (p) p.away = false;
    } else if (this.seats.size < MAX_PLAYERS) this.seat(who);
    else { conn.watching = true; this.watchers.push(who); }
    this.pickHost();
    this.syncBots();
    this.syncRoom();
    if (this.world) conn.send(this.fullState());
  }
  seat(who) {
    const id = "p" + this.next++;
    const seat = { id, token: who.token, name: who.name || defaultName(id), role: who.role, look: who.look || lookFor(id), tour: who.tour, conn: who.conn, leftAt: 0 };
    who.conn.seat = seat;
    who.conn.watching = false;
    this.seats.set(id, seat);
    if (this.playing) {
      // Someone real always beats a helper bot to a seat.
      this.syncBots();
      this.world.addPlayer(id, seat.name, seat.role);
      this.world.scrap += 20;
      this.world.ammo += AMMO.late;
      this.world.news.push(`${seat.name} joined the shelter`);
    }
    return seat;
  }
  seatWatchers() {
    while (this.watchers.length && this.seats.size < MAX_PLAYERS) this.seat(this.watchers.shift());
  }
  pickHost() {
    if (this.seats.get(this.host)?.conn) return;
    this.host = [...this.seats.values()].find((s) => s.conn)?.id ?? this.host;
  }
  kick(id) {
    const s = this.seats.get(id);
    if (!s) return;
    this.banned.add(s.token);
    this.seats.delete(id);
    this.world?.players.delete(id);
    if (s.conn) { const c = s.conn; c.seat = null; c.send(JSON.stringify({ k: "err", text: "The host removed you from this shelter.", fatal: true })); c.close("removed"); this.conns.delete(c); }
    this.seatWatchers();
    this.syncBots();
    this.syncRoom();
  }

  // Winning only pauses the game: people can still come and go.
  get playing() { return !!this.world && (this.state === "play" || this.state === "won"); }
  syncBots() {
    const w = this.world;
    if (!w || !this.playing) return;
    const people = this.seats.size, want = Math.max(0, Math.min(this.target - people, MAX_PLAYERS - people));
    const bots = [...w.players.values()].filter((p) => p.bot);
    while (bots.length > want) w.players.delete(bots.pop().id);
    while (bots.length < want) {
      const { name, role } = this.nextHelper([...w.players.values()]);
      bots.push(w.addPlayer("b" + this.next++, name, role, true));
    }
  }
  // Who would join this crew next: an unused name, in the job it is shortest of.
  nextHelper(crew) {
    const count = Object.fromEntries(ROLE_IDS.map((r) => [r, 0]));
    for (const p of crew) count[p.role]++;
    const role = ["digger", "builder", "gunner", "sparky", "farmer", "medic", "armorer", "cook"].reduce((a, r) => (count[r] < count[a] ? r : a));
    return { name: HELPERS.find((n) => !crew.some((p) => p.name === n)) || "Helper", role };
  }
  // The helper bots that come along if the host starts right now, for the lobby to show. They stay who they are when
  // somebody joins or changes job: only a bot whose job is now covered takes the one left open, or makes room.
  helpers() {
    const people = [...this.seats.values()], crew = [...people], open = [];
    while (crew.length < Math.min(this.target, MAX_PLAYERS)) { const h = this.nextHelper(crew); crew.push(h); open.push(h.role); }
    const size = open.length, old = this.bots.filter((b) => !people.some((p) => p.name === b.name)), kept = new Map();
    for (const b of old) { const i = open.indexOf(b.role); if (i >= 0) { kept.set(b, b.role); open.splice(i, 1); } }
    for (const b of old) if (!kept.has(b) && kept.size < size) kept.set(b, open.shift());
    this.bots = old.filter((b) => kept.has(b)).map((b) => ({ name: b.name, role: kept.get(b) }));
    for (const role of open) this.bots.push({ name: this.nextHelper([...people, ...this.bots]).name, role });
    return this.bots;
  }
  start() {
    const bots = this.helpers();
    this.seed = (this.seed * 48271 + 11) >>> 0;
    this.world = new World(this.seed, this.map === "any" ? MAP_IDS[Math.floor((this.seed / 2 ** 32) * MAP_IDS.length)] : this.map);
    this.state = "play";
    this.endedAt = 0;
    this.leftOn = null;
    for (const s of this.seats.values()) this.world.addPlayer(s.id, s.name, s.role);
    for (const b of bots) this.world.addPlayer("b" + this.next++, b.name, b.role, true);
    this.world.begin();
    this.world.step(0.01);
    this.world.delta();
    this.syncRoom();
    this.broadcast(this.fullState());
  }
  keepGoing() {
    this.world.keepGoing();
    this.state = "play";
    this.syncRoom();
    this.broadcast(this.fullState());
  }
  backToLobby() {
    this.state = "lobby";
    this.world = null;
    for (const s of [...this.seats.values()]) if (!s.conn) this.seats.delete(s.id);
    this.seatWatchers();
    for (const c of [...this.conns]) if (c.setup) this.admit(c.setup);
    this.pickHost();
    this.syncRoom();
  }

  tick(dt) {
    if (this.state !== "play") return;
    const w = this.world;
    for (let left = Math.min(dt, 0.2); left > 0.001; left -= 0.05) w.step(Math.min(0.05, left));
    if (++this.beat % 2 === 0 || w.phase === "over" || w.phase === "won") {
      const t = this.now();
      for (const s of [...this.seats.values()]) if (!s.conn && t - s.leftAt > SEAT_HOLD) {
        this.seats.delete(s.id);
        w.players.delete(s.id);
        this.seatWatchers();
        this.syncBots();
        this.syncRoom();
      }
      this.broadcast(JSON.stringify({ k: "d", ...w.delta() }));
    }
    if (w.phase === "over" || w.phase === "won") {
      this.state = w.phase;
      this.note(gameNote(w, w.phase === "won" ? "won" : "fell"));
      this.broadcast(JSON.stringify({ k: "over", ...w.results() }));
      this.syncRoom();
    }
  }

  crewList() {
    const list = [...this.seats.values()].map((s) => ({ id: s.id, name: s.name, role: s.role, look: s.look, away: !s.conn, tour: s.tour || undefined }));
    if (this.world) for (const p of this.world.players.values()) if (p.bot) list.push({ id: p.id, name: p.name, role: p.role, bot: true });
    return list;
  }
  syncRoom() {
    const base = { k: "room", code: this.code, state: this.state, map: this.map, host: this.host, target: this.target, crew: this.crewList(), watchers: this.watchers.length, helpers: this.state === "lobby" ? this.helpers() : undefined };
    for (const c of this.conns) if (c.seat || c.watching || c.setup) c.send(JSON.stringify({ ...base, you: c.seat?.id ?? null, setup: c.setup ? true : undefined }));
  }
  fullState() { return JSON.stringify({ k: "full", ...this.world.full(), over: this.state === "over" || this.state === "won" ? this.world.results() : undefined }); }
  broadcast(text) { for (const c of this.conns) if (c.seat || c.watching) c.send(text); }
}
