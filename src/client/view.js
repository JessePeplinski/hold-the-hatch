// The browser's copy of the world, rebuilt from server messages.
import { W, T, KINDS, BOT_KINDS, BOTS } from "../defs.js";

export class View {
  constructor() { this.reset(); }
  reset() {
    this.terr = [new Uint8Array(W * W), new Uint8Array(W * W)];
    this.grid = [new Int32Array(W * W), new Int32Array(W * W)];
    this.structs = new Map();
    this.players = new Map();
    this.robots = new Map();
    this.main = null;
    this.phase = "build"; this.timer = 0; this.wave = 0; this.scrap = 0; this.food = 0;
    this.supply = 6; this.demand = 0; this.dirs = []; this.event = null; this.vote = null; this.boots = 1; this.queued = 0;
    this.ready = null;
    this.live = false;
    this.redraw = "all"; // terrain tiles the renderer still has to repaint
  }
  full(m) {
    const { players } = this;
    this.reset();
    this.players = players;
    m.terr.forEach((s, l) => { for (let i = 0; i < s.length; i++) this.terr[l][i] = s.charCodeAt(i) - 48; });
    for (const s of m.S) this.struct(s);
    this.live = true;
  }
  cells(s) {
    if (s.k !== "main") return [s.cy * W + s.cx];
    const out = [];
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) out.push((s.cy + y) * W + s.cx + x);
    return out;
  }
  struct([id, k, cx, cy, l, hp, max, done, grow, flags]) {
    let s = this.structs.get(id);
    if (!s) {
      s = { id, k: KINDS[k], cx, cy, l, x: (cx + 0.5) * T, y: (cy + 0.5) * T, aim: 0, flash: 0, born: performance.now() };
      this.structs.set(id, s);
      for (const ly of l === 2 ? [0, 1] : [l]) for (const i of this.cells(s)) this.grid[ly][i] = id;
      if (s.k === "main") this.main = s;
    }
    if (hp < s.hp) s.flash = performance.now();
    s.hp = hp; s.max = max; s.done = done / 100; s.grow = grow / 100; s.spark = flags & 1; s.ruin = flags & 2;
  }
  drop(id) {
    const s = this.structs.get(id);
    if (!s) return;
    for (const ly of s.l === 2 ? [0, 1] : [s.l]) for (const i of this.cells(s)) if (this.grid[ly][i] === id) this.grid[ly][i] = 0;
    this.structs.delete(id);
  }
  delta(m, crew) {
    const now = performance.now();
    this.phase = m.ph; this.timer = m.tm; this.wave = m.w; this.scrap = m.sc; this.food = m.fo;
    [this.supply, this.demand] = m.pw;
    this.dirs = m.di; this.event = m.ev; this.vote = m.V || null; this.ready = m.rd;
    [this.boots, this.queued] = m.md;
    for (const id of m.G || []) this.drop(id);
    for (const s of m.S || []) this.struct(s);
    for (const [l, i, v] of m.T || []) { this.terr[l][i] = v; if (this.redraw !== "all") (this.redraw ||= []).push([l, i]); }
    const seen = new Set();
    for (const [id, x, y, aim, hp, l, f, warp, down, ax, ay, prog] of m.P) {
      seen.add(id);
      let p = this.players.get(id);
      if (!p) this.players.set(id, (p = { id, rx: x, ry: y, walk: 0, inp: { ax: x, ay: y } }));
      if (hp < p.hp) p.flash = now;
      if (p.warp !== warp || p.l !== l) { p.rx = x; p.ry = y; }
      const c = crew.get(id);
      Object.assign(p, { fx: p.rx, fy: p.ry, x, y, aim, hp, max: 100, l, warp, at: now, down, hungry: f & 2, away: f & 4, ready: f & 8, busy: f & 16, fed: !(f & 2), act: ax === undefined ? null : [ax, ay], prog: (prog || 0) / 100, name: c?.name || "", role: c?.role || "builder", bot: c?.bot });
    }
    for (const id of [...this.players.keys()]) if (!seen.has(id)) this.players.delete(id);
    seen.clear();
    for (const [id, k, x, y, hp, l] of m.E) {
      seen.add(id);
      let e = this.robots.get(id);
      if (!e) this.robots.set(id, (e = { id, k: BOT_KINDS[k], r: BOTS[BOT_KINDS[k]].r, rx: x, ry: y, dir: 0, walk: Math.random() * 9 }));
      if (hp < e.hp) e.flash = now;
      if (e.l !== l) { e.rx = x; e.ry = y; }
      const dx = x - e.x, dy = y - e.y;
      if (dx * dx + dy * dy > 1) e.want = Math.atan2(dy, dx);
      Object.assign(e, { fx: e.rx, fy: e.ry, x, y, hp, l, at: now });
    }
    for (const id of [...this.robots.keys()]) if (!seen.has(id)) this.robots.delete(id);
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
    for (const p of this.players.values()) go(p);
    for (const e of this.robots.values()) {
      go(e);
      if (e.want !== undefined) { let d = e.want - e.dir; d = Math.atan2(Math.sin(d), Math.cos(d)); e.dir += d * Math.min(1, dt * 9); }
    }
  }
}
