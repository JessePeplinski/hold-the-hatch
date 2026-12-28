// The browser's copy of the world, rebuilt from server messages.
import { W, T, KINDS, BOT_KINDS, TITAN, BOTS, ANIMAL_KINDS, GUNS, SLOTS, ZONES, BUFFS, lookFor } from "../defs.js";
import { World } from "../sim.js";
import { follow } from "./reload.js";

export class View {
  constructor() { this.reset(); }
  reset() {
    this.terr = [new Uint8Array(W * W), new Uint8Array(W * W)];
    this.grid = [new Int32Array(W * W), new Int32Array(W * W)];
    this.over = [new Int32Array(W * W), new Int32Array(W * W)];
    this.structs = new Map();
    this.animals = new Map();
    this.players = new Map();
    this.robots = new Map();
    this.main = null; this.map = "field"; this.bridges = []; this.places = []; this.won = false;
    this.phase = "build"; this.timer = 0; this.wave = 0; this.scrap = 0; this.food = 0; this.ammo = 0; this.ammoMax = 0; this.meat = 0; this.meal = [0, 2, 0, 0]; // cooked, needed, eaten for this wave, well fed this wave
    this.supply = 0; this.demand = 0; this.firm = 0; this.dirs = []; this.event = null; this.vote = null; this.taken = {}; this.queued = 0;
    this.scores = []; // leaderboard rows: id, then one number per SCORES
    this.ready = null; this.strays = []; this.zones = [];
    this.live = false;
    this.redraw = "all"; // terrain tiles the renderer still has to repaint
  }
  full(m) {
    const { players } = this;
    this.reset();
    this.players = players; this.scores = m.L || []; this.map = m.mp; this.bridges = m.br; this.places = m.pl || [];
    m.terr.forEach((s, l) => { for (let i = 0; i < s.length; i++) this.terr[l][i] = s.charCodeAt(i) - 48; });
    for (const s of m.S) this.struct(s);
    this.taken = m.U || {};
    this.live = true;
  }
  cells(s) {
    if (s.k !== "main") return [s.cy * W + s.cx];
    const out = [];
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) out.push((s.cy + y) * W + s.cx + x);
    return out;
  }
  struct([id, k, cx, cy, l, hp, max, done, grow, flags, rot]) {
    let s = this.structs.get(id);
    if (!s) {
      s = { id, k: KINDS[k], cx, cy, l, x: (cx + 0.5) * T, y: (cy + 0.5) * T, aim: (rot * Math.PI) / 2, mnt: !!(flags & 4), flash: 0, born: performance.now() };
      this.structs.set(id, s);
      if (s.mnt) this.over[l][this.cells(s)[0]] = id;
      else for (const ly of l === 2 ? [0, 1] : [l]) for (const i of this.cells(s)) this.grid[ly][i] = id;
      if (s.k === "main") this.main = s;
    }
    if (hp < s.hp) s.flash = performance.now();
    s.hp = hp; s.max = max; s.done = done / 100; s.grow = grow / 100; s.spark = flags & 1; s.ruin = flags & 2; s.up = flags & 8; s.off = flags & 16; s.hot = flags & 32;
    if (s.k !== KINDS[k]) { s.k = KINDS[k]; s.doneAt = 0; } // upgraded to its next tier
    if (s.rot !== rot) { s.rot = rot; s.aim = (rot * Math.PI) / 2; }
  }
  drop(id) {
    const s = this.structs.get(id);
    if (!s) return;
    const i = this.cells(s)[0];
    if (s.mnt) { if (this.over[s.l][i] === id) this.over[s.l][i] = 0; }
    else for (const ly of s.l === 2 ? [0, 1] : [s.l]) for (const i of this.cells(s)) if (this.grid[ly][i] === id) this.grid[ly][i] = 0;
    this.structs.delete(id);
  }
  delta(m, crew) {
    const now = performance.now();
    this.phase = m.ph; this.timer = m.tm; this.wave = m.w; this.won = !!m.wn; this.scrap = m.sc; this.food = m.fo; this.meat = m.mt; this.meal = m.ml;
    [this.supply, this.demand, this.firm] = m.pw; [this.ammo, this.ammoMax] = m.am;
    this.dirs = m.di; this.event = m.ev; this.vote = m.V || null; this.ready = m.rd;
    this.strays = m.lt.map(([k, l, i]) => ({ k: GUNS[k], l, i, x: ((i % W) + 0.5) * T, y: (Math.floor(i / W) + 0.5) * T }));
    this.queued = m.qu; if (m.U) this.taken = m.U; if (m.L) this.scores = m.L;
    for (const id of m.G || []) this.drop(id);
    for (const s of m.S || []) this.struct(s);
    for (const [l, i, v] of m.T || []) { this.terr[l][i] = v; if (this.redraw !== "all") (this.redraw ||= []).push([l, i]); }
    this.zones = (m.Z || []).map(([k, l, x, y, r, t, left]) => ({ k: ZONES[k], l, x, y, r, t, left: left === undefined ? undefined : left / 100 }));
    const seen = new Set();
    for (const [id, x, y, aim, hp, l, f, warp, down, gun, nade, band, meat, own, max, mag, load, rest, buffs, ax, ay, prog] of m.P) {
      seen.add(id);
      let p = this.players.get(id);
      if (!p) this.players.set(id, (p = { id, rx: x, ry: y, walk: 0, inp: { ax: x, ay: y } }));
      if (hp < p.hp) p.flash = now;
      if (p.warp !== warp || p.l !== l) { p.rx = x; p.ry = y; }
      const c = crew.get(id);
      Object.assign(p, { fx: p.rx, fy: p.ry, x, y, aim, hp, max, gun: GUNS[gun], mag, load: load / 100, rest, buff: Object.fromEntries(BUFFS.map((k, i) => [k, !!(buffs & (1 << i))])), nade, band, meat, own: SLOTS.filter((k) => own & (1 << GUNS.indexOf(k))), kit: !!(f & 256), air: f & 32, heal: f & 64, l, warp, at: now, down, hungry: f & 2, away: f & 4, ready: f & 8, busy: f & 16, fed: !(f & 2), act: ax === undefined ? null : [ax, ay], prog: (prog || 0) / 100, name: c?.name || "", role: c?.role || "builder", look: c?.look || lookFor(c?.name || id), bot: c?.bot });
    }
    for (const id of [...this.players.keys()]) if (!seen.has(id)) this.players.delete(id);
    seen.clear();
    for (const [id, k, x, y, hp, l, bits] of m.E) {
      const big = bits & 1;
      seen.add(id);
      let e = this.robots.get(id);
      if (!e) this.robots.set(id, (e = { id, k: BOT_KINDS[k], r: BOTS[BOT_KINDS[k]].r * (big ? TITAN.size : 1), big: !!big, rx: x, ry: y, dir: 0, walk: Math.random() * 9 }));
      if (hp < e.hp) e.flash = now;
      if (e.l !== l) { e.rx = x; e.ry = y; }
      const dx = x - e.x, dy = y - e.y;
      if (dx * dx + dy * dy > 1) e.want = Math.atan2(dy, dx);
      Object.assign(e, { fx: e.rx, fy: e.ry, x, y, hp, l, at: now, stun: bits & 2, slow: bits & 4 });
    }
    for (const id of [...this.robots.keys()]) if (!seen.has(id)) this.robots.delete(id);
    seen.clear();
    for (const [id, k, x, y, dead] of m.A || []) {
      seen.add(id);
      let a = this.animals.get(id);
      if (!a) this.animals.set(id, (a = { id, k: ANIMAL_KINDS[k], r: 11, l: 0, rx: x, ry: y, dir: id, walk: 0 }));
      const dx = x - a.x, dy = y - a.y;
      if (dx * dx + dy * dy > 1) a.want = Math.atan2(dy, dx);
      if (dead && !a.dead) a.fell = now;
      Object.assign(a, { fx: a.rx, fy: a.ry, x, y, dead, at: now });
    }
    for (const id of [...this.animals.keys()]) if (!seen.has(id)) this.animals.delete(id);
  }
  // Glide everyone toward their newest position over roughly one packet interval.
  tween(now, dt) {
    const go = (o) => {
      const k = Math.min(1.15, (now - o.at) / 115), px = o.rx, py = o.ry;
      o.rx = o.fx + (o.x - o.fx) * k; o.ry = o.fy + (o.y - o.fy) * k;
      const v = Math.hypot(o.rx - px, o.ry - py);
      o.moving = v / Math.max(0.001, dt);
      o.walk += v * 0.09;
    };
    for (const p of this.players.values()) { go(p); follow(p, now, dt, p.load > 0 && this.quick(p), this.rounds()); }
    for (const e of [...this.robots.values(), ...this.animals.values()]) {
      go(e);
      if (e.want !== undefined) { let d = e.want - e.dir; d = Math.atan2(Math.sin(d), Math.cos(d)); e.dir += d * Math.min(1, dt * 9); }
    }
  }
}
// The placement rules ask this too, so the browser and the server always agree.
View.prototype.mountable = World.prototype.mountable;
View.prototype.tierSpot = World.prototype.tierSpot;
for (const k of ["rounds", "canLoot", "canSwap", "handsFull", "quick", "aimSpot", "kitFriend", "kitSpot", "kitNo", "worn", "mends"]) View.prototype[k] = World.prototype[k];
