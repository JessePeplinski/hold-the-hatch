import { W, T, MID, SIZE, ROLES, BUILD, BOTS, BOT_KINDS, CALLOUTS } from "../defs.js";
const TAU = Math.PI * 2;
const C = (MID + 0.5) * T;
const hash = (i, k = 0) => { let h = (i * 374761393 + k * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const canvas = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });

export class Renderer {
  constructor(el) {
    this.el = el;
    this.c = el.getContext("2d", { alpha: false });
    this.dark = canvas(8, 8);
    this.dc = this.dark.getContext("2d");
    this.ground = [canvas(SIZE, SIZE), canvas(SIZE, SIZE)];
    this.gc = this.ground.map((g) => g.getContext("2d"));
    this.cam = { x: C, y: C, l: 0 };
    this.bits = []; this.lines = []; this.text = []; this.rings = []; this.says = new Map();
    this.shake = 0; this.flash = 0; this.night = 0.3;
    this.glow = canvas(128, 128);
    const g = this.glow.getContext("2d"), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.35, "rgba(255,255,255,.72)"); r.addColorStop(0.7, "rgba(255,255,255,.22)"); r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    this.tints = {};
    this.resize();
  }
  tint(color) {
    if (this.tints[color]) return this.tints[color];
    const c = canvas(128, 128), g = c.getContext("2d");
    g.drawImage(this.glow, 0, 0);
    g.globalCompositeOperation = "source-in"; g.fillStyle = color; g.fillRect(0, 0, 128, 128);
    return (this.tints[color] = c);
  }
  resize() {
    const dpr = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight;
    this.el.width = w * dpr; this.el.height = h * dpr;
    this.dark.width = Math.ceil(w / 3); this.dark.height = Math.ceil(h / 3);
    this.w = w; this.h = h; this.dpr = dpr;
    // Everyone sees about the same slice of map, phones a little less.
    this.zoom = Math.max(w / (34 * T), h / (20 * T));
    if (w < 700 || h < 480) this.zoom = Math.max(w, h) / (24 * T);
  }
  toWorld(sx, sy) { return [(sx - this.w / 2) / this.zoom + this.cam.x, (sy - this.h / 2) / this.zoom + this.cam.y]; }

  // ---------- baked ground ----------
  paint(v) {
    if (!v.redraw) return;
    if (v.redraw === "all") { this.paintTop(v); this.paintLow(v); }
    else {
      const todo = new Set();
      for (const [l, i] of v.redraw) if (l === 1) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) todo.add(i + y * W + x);
      for (const i of todo) if (i >= 0 && i < W * W) this.lowTile(v, i);
    }
    v.redraw = null;
  }
  paintTop() {
    const g = this.gc[0];
    g.fillStyle = "#8a7552"; g.fillRect(0, 0, SIZE, SIZE);
    for (let k = 0; k < 900; k++) {
      g.fillStyle = ["rgba(110,90,58,.16)", "rgba(166,142,98,.15)", "rgba(88,92,62,.17)"][k % 3];
      g.beginPath(); g.ellipse(hash(k, 1) * SIZE, hash(k, 2) * SIZE, 18 + hash(k, 3) * 66, 12 + hash(k, 4) * 38, hash(k, 5) * 3, 0, TAU); g.fill();
    }
    // An old road runs past the shelter.
    const road = (x, y, w, h) => { g.fillStyle = "#55524d"; g.fillRect(x, y, w, h); };
    g.save();
    road(0, C - 46, SIZE, 92); road(C - 46, 0, 92, SIZE);
    g.fillStyle = "rgba(230,196,96,.6)";
    for (let k = 0; k < SIZE; k += 54) { if (hash(k, 9) > 0.2) g.fillRect(k, C - 3, 28, 5); if (hash(k, 8) > 0.2) g.fillRect(C - 3, k, 5, 28); }
    for (let k = 0; k < 320; k++) {
      const a = hash(k, 11) * SIZE, b = C - 52 + hash(k, 12) * 104, s = 3 + hash(k, 13) * 13;
      g.fillStyle = hash(k, 14) > 0.5 ? "#8a7552" : "rgba(40,38,36,.5)";
      g.beginPath(); k % 2 ? g.ellipse(a, b, s, s * 0.6, a, 0, TAU) : g.ellipse(b, a, s * 0.6, s, a, 0, TAU); g.fill();
    }
    g.restore();
    for (let k = 0; k < 2600; k++) {
      const x = hash(k, 21) * SIZE, y = hash(k, 22) * SIZE;
      if (k % 3) { g.fillStyle = hash(k, 23) > 0.5 ? "rgba(60,48,32,.35)" : "rgba(205,184,140,.35)"; g.fillRect(x, y, 2 + hash(k, 24) * 3, 2); }
      else { g.strokeStyle = "rgba(92,98,56,.75)"; g.lineWidth = 1.4; g.beginPath(); for (let j = -1; j < 2; j++) { g.moveTo(x, y); g.lineTo(x + j * 4, y - 6 - hash(k, j) * 4); } g.stroke(); }
    }
    // Concrete apron with the hazard ring.
    g.fillStyle = "#a39c8c"; g.beginPath(); g.roundRect(C - 150, C - 150, 300, 300, 26); g.fill();
    g.strokeStyle = "rgba(70,64,54,.45)"; g.lineWidth = 2;
    for (let k = -100; k <= 100; k += 50) { g.beginPath(); g.moveTo(C + k, C - 150); g.lineTo(C + k, C + 150); g.moveTo(C - 150, C + k); g.lineTo(C + 150, C + k); g.stroke(); }
    g.save(); g.beginPath(); g.roundRect(C - 84, C - 84, 168, 168, 14); g.roundRect(C - 70, C - 70, 140, 140, 8); g.clip("evenodd");
    g.fillStyle = "#e9b824"; g.fillRect(C - 90, C - 90, 180, 180); g.fillStyle = "#2a2722";
    for (let k = -200; k < 200; k += 24) { g.beginPath(); g.moveTo(C + k, C - 90); g.lineTo(C + k + 12, C - 90); g.lineTo(C + k + 192, C + 90); g.lineTo(C + k + 180, C + 90); g.fill(); }
    g.restore();
    g.font = '34px "Saira Stencil One"'; g.textAlign = "center"; g.fillStyle = "rgba(58,52,42,.5)";
    g.fillText("SHELTER 16", C, C + 128);
    g.font = '120px "Saira Stencil One"'; g.fillStyle = "rgba(240,220,170,.13)";
    g.fillText("N", C + 130, 190); g.fillText("S", C + 130, SIZE - 110); g.fillText("W", 130, C - 80); g.fillText("E", SIZE - 130, C - 80);
  }
  paintLow(v) { for (let i = 0; i < W * W; i++) this.lowTile(v, i); }
  lowTile(v, i) {
    const g = this.gc[1], cx = i % W, cy = (i / W) | 0, x = cx * T, y = cy * T, t = v.terr[1][i];
    const code = (dx, dy) => (cx + dx < 0 || cy + dy < 0 || cx + dx >= W || cy + dy >= W ? 3 : v.terr[1][(cy + dy) * W + cx + dx]);
    g.save(); g.beginPath(); g.rect(x, y, T, T); g.clip();
    if (!t) {
      const core = Math.max(Math.abs(cx - MID), Math.abs(cy - MID)) <= 4;
      if (core) {
        g.fillStyle = (cx + cy) % 2 ? "#6f7d7a" : "#7b8a86"; g.fillRect(x, y, T, T);
        g.strokeStyle = "rgba(20,28,30,.4)"; g.strokeRect(x + 0.5, y + 0.5, T, T);
        if (hash(i) > 0.8) { g.fillStyle = "rgba(40,40,36,.2)"; g.beginPath(); g.ellipse(x + 16, y + 16, 12, 8, i, 0, TAU); g.fill(); }
      } else {
        g.fillStyle = "#6a4f38"; g.fillRect(x, y, T, T);
        for (let k = 0; k < 4; k++) { g.fillStyle = k % 2 ? "#755a40" : "#6e533b"; g.fillRect(x, y + k * 8, T, 7); }
        g.fillStyle = "rgba(20,12,6,.35)"; g.fillRect(x + hash(i) * 24, y + 8 * Math.floor(hash(i, 2) * 4), 2, 7);
        if (hash(i, 3) > 0.7) { g.fillStyle = "#4d3726"; g.beginPath(); g.arc(x + hash(i, 4) * 28, y + hash(i, 5) * 28, 3, 0, TAU); g.fill(); }
      }
      // The walls stand taller than the floor, so they shade it.
      const top = code(0, -1), left = code(-1, 0), right = code(1, 0);
      if (top) { const s = g.createLinearGradient(0, y, 0, y + 17); s.addColorStop(0, "rgba(10,5,2,.72)"); s.addColorStop(1, "rgba(10,5,2,0)"); g.fillStyle = s; g.fillRect(x, y, T, 17); }
      if (left) { g.fillStyle = "rgba(10,5,2,.3)"; g.fillRect(x, y, 5, T); }
      if (right) { g.fillStyle = "rgba(10,5,2,.16)"; g.fillRect(x + T - 4, y, 4, T); }
    } else {
      const rock = t === 3;
      g.fillStyle = rock ? "#3b4252" : "#33231b"; g.fillRect(x, y, T, T);
      for (let k = 0; k < 7; k++) {
        g.fillStyle = rock ? ["#454e61", "#343a49", "#4d576b"][k % 3] : ["#3d2b21", "#2b1c15", "#463226"][k % 3];
        g.beginPath(); g.ellipse(x + hash(i, k) * T, y + hash(i, k + 9) * T, 3 + hash(i, k + 18) * 6, 2 + hash(i, k + 27) * 4, hash(i, k) * 3, 0, TAU); g.fill();
      }
      if (t === 2 || t === 4) for (let k = 0; k < (t === 4 ? 7 : 5); k++) {
        const a = x + 5 + hash(i, k + 40) * 22, b = y + 5 + hash(i, k + 50) * 22, s = 3 + hash(i, k + 60) * 4;
        g.save(); g.translate(a, b); g.rotate(hash(i, k + 70) * 3);
        g.fillStyle = "rgba(0,0,0,.4)"; g.fillRect(-s + 1, -s / 2 + 2, s * 2, s);
        g.fillStyle = t === 4 ? ["#ffd75e", "#fff0a8", "#e8a92c"][k % 3] : ["#c57f4b", "#9fb0b5", "#dd9a5e"][k % 3];
        g.fillRect(-s, -s / 2, s * 2, s); g.restore();
      }
      if (t === 5) { g.fillStyle = "#1d2b2a"; g.fillRect(x + 5, y + 7, 22, 19); g.fillStyle = "#3fa796"; g.fillRect(x + 6, y + 7, 20, 16); g.fillStyle = "#7fe0cf"; g.fillRect(x + 6, y + 7, 20, 3); g.fillStyle = "#f3e7c9"; g.beginPath(); g.arc(x + 16, y + 16, 4, 0, TAU); g.fill(); }
      // Lit lip wherever solid ground meets a tunnel.
      const lip = rock ? "#77839c" : "#7d5a41";
      if (!code(0, 1)) { g.fillStyle = rock ? "#262b37" : "#1f130d"; g.fillRect(x, y + T - 9, T, 9); g.fillStyle = lip; g.fillRect(x, y + T - 11, T, 3); }
      if (!code(0, -1)) { g.fillStyle = lip; g.fillRect(x, y, T, 2); }
      if (!code(-1, 0)) { g.fillStyle = lip; g.fillRect(x, y, 2, T); }
      if (!code(1, 0)) { g.fillStyle = lip; g.fillRect(x + T - 2, y, 2, T); }
    }
    g.restore();
  }
  scorch(l, x, y, r) {
    const g = this.gc[l], s = g.createRadialGradient(x, y, 0, x, y, r);
    s.addColorStop(0, "rgba(18,14,12,.55)"); s.addColorStop(1, "rgba(18,14,12,0)");
    g.fillStyle = s; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }

  // ---------- effects ----------
  spray(l, x, y, n, color, speed = 90, life = 0.5, size = 3) {
    if (this.bits.length > 700) n = Math.ceil(n / 4);
    for (let k = 0; k < n; k++) { const a = Math.random() * TAU, v = speed * (0.3 + Math.random()); this.bits.push({ l, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: life * (0.5 + Math.random() * 0.7), life, color, size: size * (0.5 + Math.random()) }); }
  }
  near(l, x, y) { return l === this.cam.l && Math.abs(x - this.cam.x) < this.w / this.zoom / 2 + 60 && Math.abs(y - this.cam.y) < this.h / this.zoom / 2 + 60; }
  effect(f, v, meId) {
    const [k, l, x, y] = f;
    const now = performance.now();
    if (k === "s") {
      if (f[6] === meId) { if (f[7]) this.spray(l, f[4], f[5], 4, "#ffd98a", 110, 0.22, 2); return; }
      const up = v.structs.get(v.grid[l][Math.floor(y / T) * W + Math.floor(x / T)]);
      this.lines.push({ l, x0: x, y0: y - (up?.k === "tower" && up.done >= 1 ? 26 : 0), x1: f[4], y1: f[5], t: 0.09, color: "#ffe9b0", w: 2 });
      if (f[7]) this.spray(l, f[4], f[5], 3, "#ffd98a", 100, 0.2, 2);
    } else if (k === "t") {
      const s = v.structs.get(f[6]);
      if (s) { s.aim = Math.atan2(f[5] - y, f[4] - x); s.kick = now; }
      this.lines.push({ l, x0: x, y0: y - 12, x1: f[4], y1: f[5], t: 0.08, color: "#8fe8ff", w: 2 });
    } else if (k === "g") {
      this.lines.push({ l, x0: x, y0: y, x1: f[4], y1: f[5], t: 0.16, color: "#a8ff6a", w: 3 });
      this.spray(l, f[4], f[5], 4, "#a8ff6a", 70, 0.3, 2.5);
    } else if (k === "z") this.lines.push({ l, path: x, t: 0.2, color: "#b7f4ff", w: 3 });
    else if (k === "x") {
      const r = f[4];
      this.rings.push({ l, x, y, r, t: 0.4, life: 0.4, color: "#ffcf7a", fill: true });
      this.spray(l, x, y, Math.min(46, r / 2), "#ff9d3c", r * 3.4, 0.55, 5);
      this.spray(l, x, y, Math.min(24, r / 4), "#5b5148", r * 2, 0.9, 6);
      this.scorch(l, x, y, r * 0.8);
      if (l === this.cam.l) this.shake = Math.min(16, this.shake + (r / 9) * Math.max(0, 1 - Math.hypot(x - this.cam.x, y - this.cam.y) / 700));
    } else if (k === "die") {
      const kind = BOT_KINDS[f[4]], big = BOTS[kind].r;
      this.spray(l, x, y, 6 + big / 2, "#c9ced2", 120, 0.6, 3.5); this.spray(l, x, y, 5, "#ff8a3c", 90, 0.35, 3); this.scorch(l, x, y, big * 1.3);
      if (kind === "boss") { this.shake = 18; this.rings.push({ l, x, y, r: 190, t: 0.8, life: 0.8, color: "#ffcf7a", fill: true }); }
    } else if (k === "hit") this.spray(l, x + (Math.random() - 0.5) * 20, y + (Math.random() - 0.5) * 20, 3, "#d9b48a", 70, 0.35, 3);
    else if (k === "ow") this.spray(l, x, y, 4, "#e5483a", 80, 0.35, 3);
    else if (k === "dig") this.spray(l, x, y, 10, l ? "#6a4c38" : "#9c8a68", 90, 0.5, 4);
    else if (k === "put") this.spray(l, x, y, 6, "#d8c8a4", 60, 0.4, 3);
    else if (k === "done") { this.rings.push({ l, x, y, r: 26, t: 0.35, life: 0.35, color: "#f7c12d" }); this.spray(l, x, y, 8, "#f7c12d", 80, 0.4, 2.5); }
    else if (k === "hatch") this.rings.push({ l, x, y, r: 30, t: 0.4, life: 0.4, color: "#f3e7c9" });
    else if (k === "warn") this.rings.push({ l, x, y, r: f[4], t: 1.2, life: 1.2, color: "#e5483a", warn: true });
    else if (k === "breach") { this.spray(0, x, y, 24, "#8a7552", 140, 0.8, 5); this.shake = Math.min(12, this.shake + 5); }
    else if (k === "drop") this.rings.push({ l, x, y, r: 60, t: 1, life: 1, color: "#4fb7a8" });
    else if (k === "+") this.text.push({ l, x, y: y - 14, s: f[4], t: 1, color: { scrap: "#ffcf6b", food: "#a6e06b", heal: "#8ff0b0", power: "#7fe3ff" }[f[5]] || "#fff" });
    else if (k === "say") this.says.set(l, { s: CALLOUTS[x], t: now + 3200 });
  }
  shot(l, x, y, x1, y1) { this.lines.push({ l, x0: x, y0: y, x1, y1, t: 0.07, color: "#fff3c4", w: 2.5 }); }

  // ---------- frame ----------
  frame(v, me, ui, now, dt) {
    const { c, cam } = this, z = this.zoom;
    this.paint(v);
    const jx = (Math.random() - 0.5) * this.shake, jy = (Math.random() - 0.5) * this.shake;
    this.shake = ui.calm ? 0 : Math.max(0, this.shake - dt * 34);
    const L = cam.l, ox = cam.x + jx - this.w / 2 / z, oy = cam.y + jy - this.h / 2 / z, ex = ox + this.w / z, ey = oy + this.h / z;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = L ? "#1a120e" : "#4b402d"; c.fillRect(0, 0, this.el.width, this.el.height);
    const k = this.dpr * z;
    c.setTransform(k, 0, 0, k, -ox * k, -oy * k);
    const sx = Math.max(0, ox), sy = Math.max(0, oy), sw = Math.min(SIZE, ex) - sx, sh = Math.min(SIZE, ey) - sy;
    if (sw > 0 && sh > 0) c.drawImage(this.ground[L], sx, sy, sw, sh, sx, sy, sw, sh);
    const lights = [], vis = (x, y, m = 50) => x > ox - m && y > oy - m && x < ex + m && y < ey + m;
    const list = [], flat = [];
    for (let cy = Math.max(0, Math.floor(oy / T) - 1); cy <= Math.min(W - 1, Math.floor(ey / T) + 1); cy++) for (let cx = Math.max(0, Math.floor(ox / T) - 1); cx <= Math.min(W - 1, Math.floor(ex / T) + 1); cx++) {
      const t = v.terr[L][cy * W + cx];
      if (L === 0 && t) list.push({ y: (cy + 0.9) * T, f: () => this.prop(t, cx, cy, now, lights) });
      if (L === 1 && (t === 4 || t === 5)) lights.push([(cx + 0.5) * T, (cy + 0.5) * T, 46, t === 4 ? "#ffcf4a" : "#5fe0c8", 0.35]);
    }
    for (const s of v.structs.values()) {
      if ((s.l !== 2 && s.l !== L) || !vis(s.x, s.y, 80)) continue;
      const low = s.k === "garden" || s.k === "mine" || s.k === "breach" || s.k === "ladder" || s.k === "medbay" || s.done < 1;
      (low ? flat : list).push({ y: s.y + (s.k === "main" ? 40 : 12), f: () => this.struct(s, v, L, now, lights) });
    }
    for (const p of v.players.values()) if (p.l === L && vis(p.rx, p.ry)) {
      const up = v.structs.get(v.grid[L][Math.floor(p.ry / T) * W + Math.floor(p.rx / T)]);
      const lift = up?.k === "tower" && up.done >= 1 ? 26 : 0;
      list.push({ y: p.ry + (lift ? 14 : 4), f: () => this.player(p, p === me, lift, now, lights) });
    }
    for (const e of v.robots.values()) if (e.l === L && vis(e.rx, e.ry, 80)) list.push({ y: e.ry + (e.k === "drone" ? 40 : e.r * 0.4), f: () => this.robot(e, now, lights) });
    for (const o of flat) o.f();
    list.sort((a, b) => a.y - b.y);
    for (const o of list) o.f();
    if (ui.ghost && me) this.ghost(ui.ghost, me);
    this.particles(L, dt, lights);
    this.lighting(v, L, lights, ox, oy, dt);
    c.setTransform(k, 0, 0, k, -ox * k, -oy * k);
    this.overlay(v, me, L, now, dt, ui, vis);
    if (me && L === 0 && v.phase !== "over") this.arrows(v, now, ox, oy, ex, ey);
  }
  lighting(v, L, lights, ox, oy, dt) {
    const { c, dc: d } = this;
    const goal = L ? 0.8 : v.phase === "wave" ? (v.event === "fog" ? 0.92 : 0.56) : 0.2;
    this.night += (goal - this.night) * Math.min(1, dt * 1.4);
    const w = this.dark.width, h = this.dark.height, z = this.zoom * (w / this.w);
    d.globalCompositeOperation = "source-over"; d.globalAlpha = 1;
    d.clearRect(0, 0, w, h);
    d.fillStyle = L ? `rgba(12,8,14,${this.night})` : v.event === "fog" ? `rgba(58,54,50,${this.night})` : v.event === "acid" && v.phase === "wave" ? `rgba(20,38,18,${this.night})` : `rgba(10,14,52,${this.night})`;
    d.fillRect(0, 0, w, h);
    d.globalCompositeOperation = "destination-out";
    for (const [x, y, r, , a = 1] of lights) { d.globalAlpha = Math.min(1, a * 1.15); const q = r * z; d.drawImage(this.glow, (x - ox) * z - q, (y - oy) * z - q, q * 2, q * 2); }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = true;
    c.drawImage(this.dark, 0, 0, this.el.width, this.el.height);
    c.globalCompositeOperation = "lighter";
    const k = this.zoom * this.dpr;
    for (const [x, y, r, color, a = 1] of lights) if (color) { c.globalAlpha = 0.085 * a; const q = r * k * 0.8; c.drawImage(this.tint(color), (x - ox) * k - q, (y - oy) * k - q, q * 2, q * 2); }
    c.globalAlpha = 1; c.globalCompositeOperation = "source-over";
  }
  particles(L, dt, lights) {
    const c = this.c;
    for (const b of this.bits) {
      b.t -= dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= 1 - dt * 3; b.vy *= 1 - dt * 3;
      if (b.l !== L || b.t <= 0) continue;
      c.globalAlpha = Math.min(1, (b.t / b.life) * 1.6); c.fillStyle = b.color; c.fillRect(b.x - b.size / 2, b.y - b.size / 2, b.size, b.size);
    }
    this.bits = this.bits.filter((b) => b.t > 0);
    c.globalAlpha = 1;
    for (const r of this.rings) {
      r.t -= dt;
      if (r.l !== L || r.t <= 0) continue;
      const q = 1 - r.t / r.life;
      c.globalAlpha = r.warn ? 0.5 + 0.5 * Math.sin(q * 30) : 1 - q; c.strokeStyle = r.color; c.lineWidth = r.warn ? 3 : 5 * (1 - q) + 1;
      c.beginPath(); c.arc(r.x, r.y, r.warn ? r.r : r.r * (0.3 + q * 0.8), 0, TAU); c.stroke();
      if (r.fill) { c.globalAlpha = (1 - q) * 0.55; c.fillStyle = r.color; c.fill(); lights.push([r.x, r.y, r.r * 3, "#ff9d3c", 1 - q]); }
    }
    this.rings = this.rings.filter((r) => r.t > 0);
    c.globalAlpha = 1; c.lineCap = "round";
    for (const s of this.lines) {
      s.t -= dt;
      if (s.l !== L || s.t <= -dt) continue;
      c.strokeStyle = s.color; c.lineWidth = s.w; c.beginPath();
      if (s.path) {
        for (let i = 0; i + 3 < s.path.length; i += 2) {
          const [a, b, x, y] = s.path.slice(i, i + 4), y0 = i ? b : b - 25;
          c.moveTo(a, y0);
          for (let j = 1; j < 6; j++) c.lineTo(a + ((x - a) * j) / 6 + (Math.random() - 0.5) * 16, y0 + ((y - y0) * j) / 6 + (Math.random() - 0.5) * 16);
          c.lineTo(x, y); lights.push([x, y, 70, "#8fe8ff", 0.9]);
        }
      } else { c.moveTo(s.x0, s.y0); c.lineTo(s.x1, s.y1); lights.push([s.x0, s.y0, 80, s.color, 0.6]); }
      c.stroke();
    }
    this.lines = this.lines.filter((s) => s.t > 0);
  }

  // ---------- props ----------
  shadow(x, y, rx, ry) { const c = this.c; c.fillStyle = "rgba(20,14,10,.34)"; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.fill(); }
  prop(t, cx, cy, now, lights) {
    const c = this.c, i = cy * W + cx, x = (cx + 0.5) * T, y = (cy + 0.5) * T;
    c.save(); c.translate(x, y);
    if (t === 6) {
      this.shadow(6, 8, 16, 8);
      c.strokeStyle = "#3d3026"; c.lineCap = "round"; c.lineWidth = 7; c.beginPath(); c.moveTo(0, 8); c.lineTo(0, -12); c.stroke();
      c.lineWidth = 3.5; c.beginPath();
      for (let k = 0; k < 6; k++) { const a = hash(i, k) * TAU, r = 13 + hash(i, k + 9) * 10; c.moveTo(0, -10); c.lineTo(Math.cos(a) * r * 0.6, -14 + Math.sin(a) * r * 0.5); c.lineTo(Math.cos(a + 0.3) * r, -16 + Math.sin(a + 0.3) * r * 0.8); }
      c.stroke();
      c.strokeStyle = "#7c6650"; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-1, 7); c.lineTo(-1, -12); c.stroke();
    } else if (t === 7) {
      this.shadow(4, 8, 18, 10);
      c.fillStyle = "#5f5b56"; c.beginPath(); c.moveTo(-15, 8); c.lineTo(-13, -8); c.lineTo(-2, -15); c.lineTo(12, -10); c.lineTo(16, 4); c.lineTo(9, 13); c.lineTo(-8, 13); c.fill();
      c.fillStyle = "#8b867d"; c.beginPath(); c.moveTo(-13, -8); c.lineTo(-2, -15); c.lineTo(12, -10); c.lineTo(6, -2); c.lineTo(-7, 0); c.fill();
    } else if (t === 8) {
      c.rotate(hash(i) * TAU);
      this.shadow(2, 3, 24, 14);
      const body = ["#8c4a35", "#4d7370", "#a18a4d", "#6c5a6e"][Math.floor(hash(i, 2) * 4)];
      c.fillStyle = "#231f1c"; for (const [a, b] of [[-13, -12], [13, -12], [-13, 9], [13, 9]]) c.fillRect(a - 4, b, 8, 4);
      c.fillStyle = body; c.beginPath(); c.roundRect(-22, -10, 44, 20, 7); c.fill();
      c.fillStyle = "#20292b"; c.beginPath(); c.roundRect(-9, -8, 20, 16, 4); c.fill();
      c.fillStyle = body; c.fillRect(-4, -7, 10, 14);
      c.fillStyle = "rgba(150,84,40,.7)"; for (let k = 0; k < 4; k++) { c.beginPath(); c.arc(-18 + hash(i, k) * 36, -8 + hash(i, k + 5) * 16, 2 + hash(i, k + 8) * 3, 0, TAU); c.fill(); }
      c.fillStyle = "rgba(255,255,255,.18)"; c.fillRect(-20, -9, 40, 2);
    } else if (t === 9) {
      const b = Math.sin(now / 260);
      this.shadow(3, 10, 17, 8);
      c.fillStyle = "#2f766c"; c.fillRect(-14, -8, 28, 21); c.fillStyle = "#4fb7a8"; c.fillRect(-14, -14, 28, 18);
      c.fillStyle = "#f3e7c9"; c.fillRect(-3, -14, 6, 27); c.fillRect(-14, -8, 28, 5);
      c.fillStyle = `rgba(79,183,168,${0.25 + 0.1 * b})`; c.beginPath(); c.moveTo(-8, -14); c.lineTo(-20, -190); c.lineTo(20, -190); c.lineTo(8, -14); c.fill();
      lights.push([x, y, 120 + 10 * b, "#4fb7a8", 0.9]);
    }
    c.restore();
  }

  // A raised block: dark front face, lighter top. Walls join up because they fill the whole tile.
  block(top, side, h, inset = 0) {
    const c = this.c, a = -16 + inset, s = 32 - inset * 2;
    c.fillStyle = side; c.fillRect(a, a + s - h, s, h + 0.5);
    c.fillStyle = top; c.fillRect(a, a - h, s, s);
  }
  struct(s, v, L, now, lights) {
    const c = this.c, { x, y } = s;
    c.save(); c.translate(x, y);
    if (s.done < 1 && s.k !== "breach") {
      c.globalAlpha = 0.9; c.strokeStyle = s.ruin ? "#e5483a" : "#f7c12d"; c.lineWidth = 2; c.setLineDash([5, 4]);
      c.strokeRect(-14, -14, 28, 28); c.setLineDash([]);
      if (s.ruin) { c.fillStyle = "#4a4038"; for (let k = 0; k < 5; k++) c.fillRect(-13 + hash(s.id, k) * 20, -12 + hash(s.id, k + 5) * 19, 4 + hash(s.id, k + 9) * 8, 4); }
      else { c.fillStyle = "rgba(247,193,45,.2)"; c.fillRect(-14, 14 - 28 * s.done, 28, 28 * s.done); }
      c.globalAlpha = 0.75; icon(c, s.k, 0, 0, 0.62); c.globalAlpha = 1;
      if (s.done > 0) bar(c, 0, -21, 26, s.done, "#f7c12d");
      c.restore(); return;
    }
    const hurt = now - s.flash < 90, frac = s.hp / s.max;
    if (hurt) c.translate((Math.random() - 0.5) * 3, 0);
    const near = (dx, dy) => { const o = v.structs.get(v.grid[L][(s.cy + dy) * W + s.cx + dx]); return o && o.done >= 1 && (o.k === "wall" || o.k === "steel" || o.k === "gate"); };
    if (s.k === "main") L ? this.reactor(s, now, lights, x, y) : this.bunker(s, now, lights, x, y);
    else if (s.k === "wall") {
      this.shadow(4, 14, 18, 7);
      this.block("#a3713f", "#5e3d22", 9);
      c.fillStyle = "#b98650"; for (let k = 0; k < 4; k++) c.fillRect(-15 + k * 8, -24, 6, 30);
      c.fillStyle = "#6b4727"; c.fillRect(-16, -18, 32, 4); c.fillRect(-16, -3, 32, 4);
      c.fillStyle = "#e0c89a"; for (const a of [-12, 4]) { c.fillRect(a, -17, 2, 2); c.fillRect(a, -2, 2, 2); }
      if (near(1, 0)) { c.fillStyle = "#6b4727"; c.fillRect(13, -18, 6, 4); }
    } else if (s.k === "steel") {
      this.shadow(4, 14, 18, 7);
      this.block("#8797a0", "#45525b", 11);
      c.fillStyle = "#a9b8c0"; c.fillRect(-16, -27, 32, 3); c.fillStyle = "#6f7f88"; c.fillRect(-12, -20, 24, 16);
      c.fillStyle = "#d3dde2"; for (const [a, b] of [[-14, -23], [12, -23], [-14, 1], [12, 1]]) c.fillRect(a, b, 2.5, 2.5);
      c.fillStyle = "#e9b824"; c.fillRect(-16, 7, 32, 3);
    } else if (s.k === "gate") {
      const vert = near(0, -1) || near(0, 1);
      c.save(); if (vert) c.rotate(Math.PI / 2);
      c.fillStyle = "#45525b"; c.fillRect(-16, -9, 32, 18); c.fillStyle = "#e9b824"; c.fillRect(-16, -7, 32, 14); c.fillStyle = "#2a2722";
      c.beginPath(); for (let k = -16; k < 16; k += 11) { c.moveTo(k, -7); c.lineTo(k + 5, -7); c.lineTo(k + 10, 7); c.lineTo(k + 5, 7); } c.fill();
      c.restore(); this.post(vert ? 0 : -14, vert ? -14 : 0); this.post(vert ? 0 : 14, vert ? 14 : 0);
      lights.push([x, y, 46, "#a6e06b", 0.4]);
    } else if (s.k === "tower") {
      this.shadow(7, 15, 24, 10);
      c.strokeStyle = "#5e3d22"; c.lineWidth = 5; c.beginPath(); c.moveTo(-13, 14); c.lineTo(-10, -14); c.moveTo(13, 14); c.lineTo(10, -14); c.stroke();
      c.lineWidth = 3; c.beginPath(); c.moveTo(-13, 11); c.lineTo(11, -9); c.moveTo(13, 11); c.lineTo(-11, -9); c.stroke();
      c.fillStyle = "#6b4727"; c.fillRect(-20, -36, 40, 30); c.fillStyle = "#b98650"; for (let k = 0; k < 5; k++) c.fillRect(-19 + k * 8, -35, 6, 26);
      c.fillStyle = "#8c9b8a"; c.fillRect(-22, -39, 44, 5); c.fillRect(-22, -10, 44, 6);
      lights.push([x, y - 20, 130, "#ffe2a0", 0.75]);
    } else if (s.k === "turret") {
      this.shadow(4, 11, 17, 8);
      c.fillStyle = "#3c4a52"; c.beginPath(); c.arc(0, 3, 14, 0, TAU); c.fill(); c.fillStyle = "#5f717b"; c.beginPath(); c.arc(0, -1, 13, 0, TAU); c.fill();
      c.save(); c.translate(0, -7); c.rotate(s.aim); const kick = Math.max(0, 1 - (now - (s.kick || 0)) / 90) * 4;
      c.fillStyle = "#22292e"; c.fillRect(4 - kick, -6, 19, 4); c.fillRect(4 - kick, 2, 19, 4);
      c.fillStyle = "#4fc4e8"; c.beginPath(); c.roundRect(-9, -8, 18, 16, 5); c.fill(); c.fillStyle = "#c9f3ff"; c.fillRect(3, -2, 4, 4); c.restore();
      if (kick > 1) lights.push([x + Math.cos(s.aim) * 24, y - 7 + Math.sin(s.aim) * 24, 90, "#8fe8ff", 0.8]);
      lights.push([x, y, 60, "#4fc4e8", 0.5]);
    } else if (s.k === "tesla") {
      this.shadow(4, 11, 17, 8);
      c.fillStyle = "#3c4a52"; c.beginPath(); c.arc(0, 4, 14, 0, TAU); c.fill();
      for (let k = 0; k < 4; k++) { c.fillStyle = k % 2 ? "#8a4f2a" : "#cf8448"; c.beginPath(); c.ellipse(0, 1 - k * 7, 10 - k * 1.5, 5, 0, 0, TAU); c.fill(); }
      c.fillStyle = "#dff8ff"; c.beginPath(); c.arc(0, -25, 7 + Math.sin(now / 90 + s.id), 0, TAU); c.fill();
      lights.push([x, y - 26, 110 + Math.sin(now / 70) * 8, "#8fe8ff", 0.85]);
    } else if (s.k === "mine") {
      c.fillStyle = "#2a2722"; c.beginPath(); c.arc(0, 0, 10, 0, TAU); c.fill(); c.fillStyle = "#6b6a4d"; c.beginPath(); c.arc(0, -2, 9, 0, TAU); c.fill();
      c.fillStyle = Math.sin(now / 200 + s.id) > 0.4 ? "#ff5a4a" : "#6e221b"; c.beginPath(); c.arc(0, -3, 3, 0, TAU); c.fill();
    } else if (s.k === "garden") {
      c.fillStyle = "#6b4727"; c.fillRect(-15, -13, 30, 27); c.fillStyle = "#2f2018"; c.fillRect(-12, -10, 24, 21);
      const q = s.grow, sway = Math.sin(now / 600 + s.id) * 1.5;
      for (const [a, b] of [[-6, -4], [6, -4], [-6, 7], [6, 7]]) {
        c.strokeStyle = "#6fae45"; c.lineWidth = 2; c.beginPath(); c.moveTo(a, b); c.lineTo(a + sway * q, b - 3 - q * 11); c.stroke();
        c.fillStyle = "#8fce5a"; c.beginPath(); c.ellipse(a - 3 * q + sway * q, b - q * 7, 2 + 3 * q, 1 + 2 * q, -0.5, 0, TAU); c.ellipse(a + 3 * q + sway * q, b - q * 9, 2 + 3 * q, 1 + 2 * q, 0.5, 0, TAU); c.fill();
        if (q > 0.7) { c.fillStyle = q >= 1 ? "#ff5a3c" : "#e0a83c"; c.beginPath(); c.arc(a + sway, b - 10, 3.6 * (q - 0.3), 0, TAU); c.fill(); }
      }
      lights.push([x, y, q >= 1 ? 85 : 60, q >= 1 ? "#ff9ad0" : "#d06bff", 0.6]);
    } else if (s.k === "gen") {
      const on = !s.spark, wob = on ? Math.sin(now / 40) * 0.6 : 0;
      this.shadow(4, 12, 18, 8); c.translate(wob, 0);
      this.block("#d8a02c", "#7a5514", 9, 1); c.fillStyle = "#2a2722"; c.fillRect(-10, -19, 20, 11);
      c.save(); c.translate(0, -13.5); c.rotate(on ? now / 90 : 0); c.fillStyle = "#c9ced2"; for (let k = 0; k < 3; k++) { c.rotate(TAU / 3); c.fillRect(-1.5, 0, 3, 5); } c.restore();
      c.fillStyle = on ? "#a6e06b" : "#ff5a4a"; c.fillRect(-10, -4, 6, 4); c.fillStyle = "#5c3f0e"; for (let k = 0; k < 3; k++) c.fillRect(0, -4 + k * 3, 10, 1.5);
      if (!on && Math.random() < 0.5) { this.spray(L, x + (Math.random() - 0.5) * 20, y - 12, 2, "#8fe8ff", 100, 0.25, 2.5); lights.push([x, y, 120, "#8fe8ff", Math.random()]); }
      lights.push([x, y, 80, on ? "#ffcf6b" : "#ff5a4a", 0.6]);
    } else if (s.k === "medbay") {
      c.fillStyle = "rgba(244,240,228,.12)"; c.beginPath(); c.arc(0, 0, T * 2.6, 0, TAU); c.fill();
      c.fillStyle = "#c9c2b0"; c.beginPath(); c.roundRect(-13, -15, 26, 31, 5); c.fill(); c.fillStyle = "#f4f0e4"; c.beginPath(); c.roundRect(-11, -14, 22, 9, 4); c.fill();
      c.fillStyle = "#e5483a"; c.fillRect(-2.5, -1, 5, 13); c.fillRect(-6.5, 3, 13, 5); lights.push([x, y, 110, "#ffd9d0", 0.8]);
    } else if (s.k === "shop") {
      this.shadow(4, 12, 18, 8); this.block("#7d8f6a", "#46523a", 10, 1);
      c.fillStyle = "#c9ced2"; c.fillRect(-10, -20, 13, 3); c.fillRect(-10, -20, 3, 9); c.fillStyle = "#b98650"; c.fillRect(-4, -14, 15, 3); c.fillStyle = "#e5483a"; c.fillRect(4, -22, 7, 5);
      if (Math.random() < 0.03) this.spray(L, x, y - 14, 4, "#ffcf6b", 70, 0.3, 2); lights.push([x, y, 85, "#ffcf6b", 0.7]);
    } else if (s.k === "ladder") {
      c.fillStyle = "#45525b"; c.beginPath(); c.arc(0, 0, 15, 0, TAU); c.fill(); c.fillStyle = "#15100e"; c.beginPath(); c.arc(0, 0, 11, 0, TAU); c.fill();
      c.strokeStyle = "#e9b824"; c.lineWidth = 2.5; c.beginPath(); c.moveTo(-5, -9); c.lineTo(-5, 9); c.moveTo(5, -9); c.lineTo(5, 9); for (let k = -6; k <= 6; k += 4) { c.moveTo(-5, k); c.lineTo(5, k); } c.stroke();
      lights.push([x, y, 80, "#ffe2a0", 0.7]);
    } else if (s.k === "breach") {
      const q = 1 - s.done; c.fillStyle = "#2a1c14"; c.beginPath(); for (let k = 0; k < 9; k++) { const a = (k / 9) * TAU, r = 17 * (0.8 + hash(s.id, k) * 0.45); c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.fill();
      c.fillStyle = "#050303"; c.beginPath(); c.arc(0, 0, 11 * s.done, 0, TAU); c.fill();
      c.strokeStyle = "#e5483a"; c.lineWidth = 2; c.globalAlpha = 0.5 + 0.5 * Math.sin(now / 130); c.beginPath(); c.arc(0, 0, 23, 0, TAU); c.stroke(); c.globalAlpha = 1;
      if (q > 0) bar(c, 0, -28, 30, q, "#4fb7a8"); lights.push([x, y, 85, "#ff5a4a", 0.8]);
      c.restore(); return;
    }
    if (frac < 0.7 && s.k !== "main") {
      c.strokeStyle = "rgba(24,16,12,.75)"; c.lineWidth = 1.6; c.beginPath();
      for (let k = 0; k < (frac < 0.35 ? 5 : 2); k++) { const a = -12 + hash(s.id, k) * 24, b = -18 + hash(s.id, k + 4) * 22; c.moveTo(a, b); c.lineTo(a + 6 - hash(s.id, k + 7) * 12, b + 7); c.lineTo(a + 3, b + 12); }
      c.stroke();
    }
    if (hurt) { c.globalAlpha = 0.4; c.fillStyle = "#fff"; if (s.k !== "main") c.fillRect(-16, -22, 32, 38); c.globalAlpha = 1; }
    if (frac < 0.99 && s.k !== "main") bar(c, 0, s.k === "tower" ? -46 : -32, 26, frac, frac < 0.35 ? "#e5483a" : "#f3e7c9");
    c.restore();
  }
  post(a, b) { const c = this.c; c.fillStyle = "#2f3940"; c.fillRect(a - 4, b - 6, 8, 14); c.fillStyle = "#8797a0"; c.fillRect(a - 4, b - 12, 8, 9); }
  bunker(s, now, lights, x, y) {
    const c = this.c, f = s.hp / s.max;
    this.shadow(8, 44, 58, 18);
    c.fillStyle = "#57544a"; c.beginPath(); c.roundRect(-48, -40, 96, 90, 14); c.fill();
    c.fillStyle = "#8f8a7a"; c.beginPath(); c.roundRect(-48, -54, 96, 86, 14); c.fill();
    c.fillStyle = "#a8a28f"; c.beginPath(); c.roundRect(-43, -50, 86, 74, 11); c.fill();
    c.fillStyle = "#3f4a50"; c.beginPath(); c.arc(0, -12, 32, 0, TAU); c.fill(); c.fillStyle = "#e9b824"; c.beginPath(); c.arc(0, -15, 30, 0, TAU); c.fill();
    c.fillStyle = "#c4951a"; c.beginPath(); c.arc(0, -15, 24, 0, TAU); c.fill();
    c.save(); c.translate(0, -15); c.rotate(now / 5000); c.strokeStyle = "#2f3940"; c.lineWidth = 5; c.beginPath(); c.arc(0, 0, 13, 0, TAU); for (let k = 0; k < 3; k++) { c.moveTo(0, 0); c.lineTo(Math.cos((k * TAU) / 3) * 18, Math.sin((k * TAU) / 3) * 18); } c.stroke(); c.restore();
    for (const [a, b] of [[-37, -44], [37, -44], [-37, 17], [37, 17]]) { const on = Math.sin(now / 260 + a) > 0; c.fillStyle = f < 0.35 ? (on ? "#ff5a4a" : "#6e221b") : "#ffe2a0"; c.beginPath(); c.arc(a, b, 4, 0, TAU); c.fill(); lights.push([x + a, y + b, 90, f < 0.35 ? "#ff5a4a" : "#ffe2a0", f < 0.35 && !on ? 0.2 : 0.8]); }
    if (f < 0.75) { c.strokeStyle = "#2b2620"; c.lineWidth = 2; c.beginPath(); for (let k = 0; k < (1 - f) * 12; k++) { const a = hash(k, 3) * 80 - 40, b = hash(k, 4) * 70 - 48; c.moveTo(a, b); c.lineTo(a + 9, b + 7); c.lineTo(a + 5, b + 15); } c.stroke(); }
    if (f < 0.5 && Math.random() < 0.4) this.spray(0, x + (Math.random() - 0.5) * 60, y - 20, 1, "#4a443e", 50, 1.3, 9);
    if (f < 1) bar(c, 0, -66, 84, f, f < 0.35 ? "#e5483a" : "#a6e06b", 6);
    lights.push([x, y, 230, "#ffe2a0", 0.75]);
  }
  reactor(s, now, lights, x, y) {
    const c = this.c, f = s.hp / s.max, pulse = 0.5 + 0.5 * Math.sin(now / 420), col = f < 0.35 ? "#ff5a4a" : "#6fe8d0";
    this.shadow(6, 42, 54, 16);
    c.fillStyle = "#2d3a40"; c.beginPath(); c.roundRect(-48, -34, 96, 82, 20); c.fill(); c.fillStyle = "#56676f"; c.beginPath(); c.roundRect(-48, -48, 96, 80, 20); c.fill();
    c.fillStyle = "#1a2327"; c.beginPath(); c.arc(0, -8, 31, 0, TAU); c.fill();
    c.fillStyle = col; c.globalAlpha = 0.55 + 0.4 * pulse; c.beginPath(); c.arc(0, -8, 21 + pulse * 2, 0, TAU); c.fill(); c.globalAlpha = 1;
    c.fillStyle = "#e9fff9"; c.beginPath(); c.arc(0, -8, 10, 0, TAU); c.fill();
    c.strokeStyle = "#a9b8c0"; c.lineWidth = 4; for (let k = 0; k < 6; k++) { const a = now / 1600 + (k / 6) * TAU; c.beginPath(); c.arc(0, -8, 27, a, a + 0.55); c.stroke(); }
    c.strokeStyle = "#e9b824"; c.lineWidth = 3; c.beginPath(); c.moveTo(-7, 30); c.lineTo(-7, 48); c.moveTo(7, 30); c.lineTo(7, 48); for (const k of [34, 40, 46]) { c.moveTo(-7, k); c.lineTo(7, k); } c.stroke();
    if (f < 1) bar(c, 0, -60, 84, f, f < 0.35 ? "#e5483a" : "#a6e06b", 6);
    lights.push([x, y - 8, 290 + pulse * 18, col, 1]);
  }

  // ---------- people and robots ----------
  player(p, mine, lift, now, lights) {
    const c = this.c, col = ROLES[p.role].color, x = p.rx, y = p.ry;
    c.save(); c.translate(x, y - lift);
    if (p.down) {
      c.rotate(1.3); c.fillStyle = "rgba(120,20,16,.4)"; c.beginPath(); c.ellipse(4, 2, 20, 12, 0, 0, TAU); c.fill();
      c.fillStyle = "#4a5560"; c.fillRect(-4, -5, 17, 10); c.fillStyle = col; c.fillRect(-9, -7, 13, 14); c.fillStyle = "#e9bd94"; c.beginPath(); c.arc(-13, 0, 6.5, 0, TAU); c.fill();
      c.restore(); lights.push([x, y, 80, "#ff5a4a", 0.6 + 0.3 * Math.sin(now / 160)]); return;
    }
    const step = Math.sin(p.walk * 1.7) * Math.min(1, p.moving / 60);
    if (!lift) this.shadow(3, 7, 12, 7);
    if (mine) { c.strokeStyle = "rgba(255,255,255,.8)"; c.lineWidth = 1.5; c.beginPath(); c.ellipse(0, 6, 15, 9, 0, 0, TAU); c.stroke(); }
    if (p.away) c.globalAlpha = 0.45;
    c.rotate(p.aim);
    c.fillStyle = "#2f3842"; c.beginPath(); c.ellipse(step * 6, -5, 6, 3.6, 0, 0, TAU); c.ellipse(-step * 6, 5, 6, 3.6, 0, 0, TAU); c.fill();
    c.fillStyle = "#5e4a36"; c.beginPath(); c.roundRect(-14, -6, 8, 12, 3); c.fill();
    c.fillStyle = "rgba(0,0,0,.35)"; c.beginPath(); c.ellipse(0, 0, 8.5, 11.5, 0, 0, TAU); c.fill();
    c.fillStyle = col; c.beginPath(); c.ellipse(0, 0, 7.5, 10.5, 0, 0, TAU); c.fill();
    c.save();
    if (p.busy) {
      c.rotate(Math.sin(now / 75) * 0.55); c.strokeStyle = "#e9bd94"; c.lineWidth = 4; c.lineCap = "round"; c.beginPath(); c.moveTo(2, 8); c.lineTo(12, 3); c.stroke();
      if (p.role === "digger") { c.strokeStyle = "#8a6238"; c.lineWidth = 3; c.beginPath(); c.moveTo(8, 4); c.lineTo(23, 0); c.stroke(); c.strokeStyle = "#c9ced2"; c.beginPath(); c.arc(17, 0, 9, -0.9, 0.9); c.stroke(); }
      else { c.fillStyle = "#c9ced2"; c.fillRect(11, 0, 12, 3.5); c.fillRect(20, -4, 5, 11); }
    } else {
      c.strokeStyle = "#e9bd94"; c.lineWidth = 4; c.lineCap = "round"; c.beginPath(); c.moveTo(2, 8); c.lineTo(11, 4); c.moveTo(2, -8); c.lineTo(15, 1); c.stroke();
      c.fillStyle = "#22292e"; c.fillRect(7, 1, 17, 4.5); c.fillStyle = "#8a6238"; c.fillRect(3, 1.5, 7, 5);
    }
    c.restore();
    c.fillStyle = "#e9bd94"; c.beginPath(); c.arc(2, 0, 6.6, 0, TAU); c.fill();
    c.fillStyle = "rgba(0,0,0,.28)"; c.beginPath(); c.arc(-0.5, 0, 7.2, 0.8, TAU - 0.8); c.fill();
    c.fillStyle = col; c.beginPath(); c.arc(-1, 0, 6.8, 0.75, TAU - 0.75); c.fill();
    c.fillStyle = "rgba(255,255,255,.35)"; c.beginPath(); c.arc(-2, -2.5, 2.4, 0, TAU); c.fill();
    c.fillStyle = "#fff6d0"; c.fillRect(4, -1.5, 3, 3);
    c.restore();
    if (now - (p.flash || 0) < 110) { c.globalAlpha = 0.5; c.fillStyle = "#ff5a4a"; c.beginPath(); c.arc(x, y - lift, 13, 0, TAU); c.fill(); c.globalAlpha = 1; }
    lights.push([x, y - lift, mine ? 190 : 120, null, 0.85]);
    lights.push([x + Math.cos(p.aim) * 75, y - lift + Math.sin(p.aim) * 75, mine ? 125 : 80, null, 0.75]);
  }
  key(now, x, y, s = 1) {
    // Every robot is a wind-up toy.
    const c = this.c; c.save(); c.translate(x, y); c.scale(1, Math.cos(now / 170)); c.strokeStyle = "#f0d27a"; c.lineWidth = 2.4 * s; c.beginPath(); c.moveTo(4 * s, 0); c.lineTo(-2 * s, 0); c.stroke();
    c.beginPath(); c.arc(-4 * s, -3.4 * s, 3 * s, 0, TAU); c.moveTo(-1 * s, 3.4 * s); c.arc(-4 * s, 3.4 * s, 3 * s, 0, TAU); c.stroke(); c.restore();
  }
  robot(e, now, lights) {
    const c = this.c, w = e.walk * 2, x = e.rx, y = e.ry, k = e.k;
    const eye = (a, b, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(a, b, r, 0, TAU); c.fill(); c.fillStyle = "rgba(255,255,255,.75)"; c.beginPath(); c.arc(a + r * 0.2, b - r * 0.3, r * 0.35, 0, TAU); c.fill(); };
    c.save(); c.translate(x, y);
    if (k === "drone") { this.shadow(4, 24, 11, 6); c.translate(0, -16 + Math.sin(now / 200 + e.id) * 3); } else this.shadow(3, 5, e.r * 1.15, e.r * 0.75);
    if (now - (e.flash || 0) < 60) c.filter = "brightness(2.2)";
    c.rotate(e.dir);
    if (k === "scuttler") {
      c.strokeStyle = "#3a3f44"; c.lineWidth = 2.6; c.lineCap = "round"; c.beginPath();
      for (const s of [-1, 1]) for (let j = -1; j <= 1; j++) { const o = Math.sin(w + j * 2 + s) * 4; c.moveTo(j * 4, s * 5); c.lineTo(j * 7 + o, s * 13); } c.stroke();
      this.key(now, -11, 0); c.fillStyle = "#8d3b30"; c.beginPath(); c.arc(0, 1.5, 9, 0, TAU); c.fill(); c.fillStyle = "#c9574a"; c.beginPath(); c.arc(0, 0, 8.6, 0, TAU); c.fill();
      c.fillStyle = "#e88a72"; c.fillRect(-6, -1.4, 9, 2.8); eye(5.5, -2.8, 2.5, "#ffe05a"); eye(5.5, 2.8, 2.5, "#ffe05a");
    } else if (k === "runner") {
      c.fillStyle = "#26323a"; c.beginPath(); c.arc(-5, 0, 5.5, 0, TAU); c.fill(); c.strokeStyle = "#7a8b95"; c.lineWidth = 2; c.save(); c.translate(-5, 0); c.rotate(w * 2); c.beginPath(); c.moveTo(-5, 0); c.lineTo(5, 0); c.moveTo(0, -5); c.lineTo(0, 5); c.stroke(); c.restore();
      this.key(now, -10, 0, 0.8); c.fillStyle = "#3c8f9c"; c.beginPath(); c.moveTo(11, 0); c.lineTo(-3, -7); c.lineTo(-6, 0); c.lineTo(-3, 7); c.fill(); c.fillStyle = "#77d3dd"; c.beginPath(); c.moveTo(9, 0); c.lineTo(-2, -4); c.lineTo(-2, 4); c.fill(); eye(3, 0, 2.6, "#ff5a4a");
    } else if (k === "spitter") {
      c.strokeStyle = "#3a3f44"; c.lineWidth = 3.4; c.beginPath(); for (let j = 0; j < 3; j++) { const a = (j / 3) * TAU + 0.5 + Math.sin(w + j) * 0.2; c.moveTo(0, 0); c.lineTo(Math.cos(a) * 14, Math.sin(a) * 14); } c.stroke();
      this.key(now, -12, 0); c.fillStyle = "#4d6b2f"; c.beginPath(); c.arc(0, 1.5, 9.6, 0, TAU); c.fill(); c.fillStyle = "#7d9f4a"; c.beginPath(); c.arc(0, 0, 9, 0, TAU); c.fill();
      c.fillStyle = "#2c3820"; c.fillRect(4, -3.6, 13, 7.2); c.fillStyle = "#b6ff6a"; c.beginPath(); c.arc(17, 0, 3.4 + Math.sin(now / 130), 0, TAU); c.fill(); eye(1, -4, 2, "#ffe05a"); eye(1, 4, 2, "#ffe05a");
      lights.push([x + Math.cos(e.dir) * 16, y + Math.sin(e.dir) * 16, 46, "#a8ff6a", 0.7]);
    } else if (k === "driller") {
      c.fillStyle = "#2f3336"; c.fillRect(-11, -13, 20, 6); c.fillRect(-11, 7, 20, 6); this.key(now, -14, 0);
      c.fillStyle = "#a8621f"; c.beginPath(); c.roundRect(-11, -9, 20, 20, 5); c.fill(); c.fillStyle = "#e08a34"; c.beginPath(); c.roundRect(-11, -10, 20, 18, 5); c.fill();
      c.fillStyle = "#9aa6ad"; c.beginPath(); c.moveTo(9, -9); c.lineTo(25, 0); c.lineTo(9, 9); c.fill(); c.strokeStyle = "#4a545a"; c.lineWidth = 2; c.beginPath(); for (let j = 0; j < 3; j++) { const q = ((j * 5 + now / 26) % 14) + 9; const h = 9 * (1 - (q - 9) / 16); c.moveTo(q, -h); c.lineTo(q + 3, h); } c.stroke(); eye(2, 0, 3.4, "#ffe05a");
    } else if (k === "bomber") {
      const b = Math.sin(now / 90 + e.id) > 0; c.fillStyle = "#4b4f54"; c.beginPath(); c.ellipse(Math.sin(w) * 5, -7, 5, 3, 0, 0, TAU); c.ellipse(-Math.sin(w) * 5, 7, 5, 3, 0, 0, TAU); c.fill(); this.key(now, -13, 0);
      c.fillStyle = "#17191c"; c.beginPath(); c.arc(0, 0, 10.5, 0, TAU); c.fill(); c.fillStyle = "#363c42"; c.beginPath(); c.arc(-1, -2, 8, 0, TAU); c.fill(); c.fillStyle = "#e9b824"; c.fillRect(-10, -1.5, 13, 3); eye(6, 0, 3.6, b ? "#ff5a4a" : "#5c1a14");
      if (b) lights.push([x, y, 70, "#ff5a4a", 0.9]);
    } else if (k === "brute") {
      const s = Math.sin(w) * 4; c.fillStyle = "#33383d"; c.fillRect(-7 + s, -15, 14, 8); c.fillRect(-7 - s, 7, 14, 8); this.key(now, -19, 0, 1.4);
      c.fillStyle = "#454f6b"; c.beginPath(); c.roundRect(-14, -16, 25, 33, 6); c.fill(); c.fillStyle = "#6c7ba3"; c.beginPath(); c.roundRect(-14, -17, 25, 31, 6); c.fill(); c.fillStyle = "#8c9cc4"; c.fillRect(-10, -13, 5, 24);
      c.fillStyle = "#39415a"; c.beginPath(); c.arc(13 + s, -15, 7, 0, TAU); c.arc(13 - s, 15, 7, 0, TAU); c.fill(); c.fillStyle = "#c9ced2"; c.beginPath(); c.roundRect(0, -7, 12, 14, 3); c.fill(); eye(9, -3, 2.6, "#ff5a4a"); eye(9, 3, 2.6, "#ff5a4a");
    } else if (k === "drone") {
      c.strokeStyle = "#4a5258"; c.lineWidth = 3; c.beginPath(); c.moveTo(-9, -9); c.lineTo(9, 9); c.moveTo(9, -9); c.lineTo(-9, 9); c.stroke();
      c.fillStyle = "rgba(210,225,235,.4)"; for (const [a, b] of [[-9, -9], [9, 9], [9, -9], [-9, 9]]) { c.beginPath(); c.ellipse(a, b, 7, 2, now / 30 + a, 0, TAU); c.fill(); }
      c.fillStyle = "#7a4f9c"; c.beginPath(); c.arc(0, 0, 7, 0, TAU); c.fill(); eye(3, 0, 3, "#ff8ae0"); lights.push([x, y - 14, 60, "#ff8ae0", 0.7]);
    } else {
      const s = Math.sin(w * 0.6) * 9; c.fillStyle = "#26292d"; c.beginPath(); c.roundRect(-14 + s, -33, 32, 17, 6); c.roundRect(-14 - s, 16, 32, 17, 6); c.fill(); this.key(now, -42, 0, 3.2);
      c.fillStyle = "#6e221b"; c.beginPath(); c.roundRect(-30, -34, 50, 72, 14); c.fill(); c.fillStyle = "#b5382c"; c.beginPath(); c.roundRect(-30, -37, 50, 70, 14); c.fill();
      c.fillStyle = "#e9b824"; c.fillRect(-24, -30, 6, 56); c.fillStyle = "#d9604f"; c.fillRect(-14, -30, 10, 56); c.fillStyle = "#3a3f44"; c.beginPath(); c.arc(24 + s, -32, 13, 0, TAU); c.arc(24 - s, 32, 13, 0, TAU); c.fill();
      c.fillStyle = "#d9d4c4"; c.beginPath(); c.roundRect(-4, -17, 28, 34, 8); c.fill(); eye(16, -8, 5.5, "#ffe05a"); eye(16, 8, 5.5, "#ffe05a"); c.fillStyle = "#26292d"; c.fillRect(21, -7, 3, 14);
      lights.push([x, y, 170, "#ff8a5a", 0.9]);
    }
    c.restore();
    c.filter = "none";
    lights.push([x + Math.cos(e.dir) * e.r * 0.5, y + Math.sin(e.dir) * e.r * 0.5, 34, "#ff5a4a", 0.55]);
    if (e.hp < 100) { c.save(); c.translate(x, y - e.r - 12 - (k === "drone" ? 14 : 0)); bar(c, 0, 0, Math.max(18, e.r * 2), e.hp / 100, "#ff7a5a", k === "boss" ? 6 : 3); c.restore(); }
  }

  // ---------- over the lighting ----------
  ghost(g, me) {
    const c = this.c, x = (g.cx + 0.5) * T, y = (g.cy + 0.5) * T;
    c.strokeStyle = "rgba(247,193,45,.25)"; c.lineWidth = 2; c.beginPath(); c.arc(me.rx, me.ry, 7 * T, 0, TAU); c.stroke();
    if (g.k === "turret" || g.k === "tesla") { c.strokeStyle = "rgba(143,232,255,.4)"; c.beginPath(); c.arc(x, y, (g.k === "turret" ? 7.5 : 5.5) * T, 0, TAU); c.stroke(); }
    c.save(); c.translate(x, y); c.globalAlpha = 0.8; c.fillStyle = g.no ? "rgba(229,72,58,.4)" : "rgba(247,193,45,.35)"; c.fillRect(-16, -16, 32, 32); c.strokeStyle = g.no ? "#e5483a" : "#f7c12d"; c.strokeRect(-15, -15, 30, 30);
    if (g.k === "x") { c.strokeStyle = "#fff"; c.lineWidth = 4; c.beginPath(); c.moveTo(-8, -8); c.lineTo(8, 8); c.moveTo(8, -8); c.lineTo(-8, 8); c.stroke(); } else icon(c, g.k, 0, 0, 0.75);
    c.restore();
  }
  overlay(v, me, L, now, dt, ui, vis) {
    const c = this.c;
    c.textAlign = "center"; c.lineJoin = "round";
    const label = (s, x, y, color, size, weight = 700) => { c.font = `${weight} ${size}px "Barlow Semi Condensed"`; c.lineWidth = 3.5; c.strokeStyle = "rgba(16,14,20,.85)"; c.strokeText(s, x, y); c.fillStyle = color; c.fillText(s, x, y); };
    for (const p of v.players.values()) {
      if (p.l !== L || !vis(p.rx, p.ry)) continue;
      const s = v.structs.get(v.grid[L][Math.floor(p.ry / T) * W + Math.floor(p.rx / T)]), up = s?.k === "tower" && s.done >= 1 ? 26 : 0, y = p.ry - up;
      if (p !== me || p.down) label(p.name + (p.away ? " (away)" : ""), p.rx, y - 22, p.bot ? "#c9c2b0" : ROLES[p.role].color, 12);
      if (p.down) { label(`DOWN ${p.down}`, p.rx, y - 36, "#ff7a6a", 14); continue; }
      if (p.hp < 100 && p !== me) { c.save(); c.translate(p.rx, y - 17); bar(c, 0, 0, 22, p.hp / 100, "#a6e06b"); c.restore(); }
      if (p.act) {
        c.strokeStyle = ROLES[p.role].color; c.globalAlpha = 0.5; c.lineWidth = 2; c.setLineDash([3, 5]); c.lineDashOffset = -now / 40; c.beginPath(); c.moveTo(p.rx, y); c.lineTo(p.act[0], p.act[1]); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
        if (p === me) { c.lineWidth = 5; c.strokeStyle = "rgba(16,14,20,.7)"; c.beginPath(); c.arc(p.act[0], p.act[1], 13, 0, TAU); c.stroke(); c.strokeStyle = "#f7c12d"; c.lineWidth = 3.5; c.beginPath(); c.arc(p.act[0], p.act[1], 13, -Math.PI / 2, -Math.PI / 2 + TAU * p.prog); c.stroke(); }
      }
      const say = this.says.get(p.id);
      if (say) { if (say.t < now) this.says.delete(p.id); else { c.font = '700 14px "Barlow Semi Condensed"'; const w = c.measureText(say.s).width + 16; c.fillStyle = "#f3e7c9"; c.beginPath(); c.roundRect(p.rx - w / 2, y - 58, w, 22, 6); c.moveTo(p.rx - 5, y - 37); c.lineTo(p.rx, y - 30); c.lineTo(p.rx + 5, y - 37); c.fill(); c.fillStyle = "#1a1612"; c.fillText(say.s, p.rx, y - 42); } }
    }
    for (const t of this.text) { t.t -= dt; t.y -= dt * 26; if (t.l === L && t.t > 0) { c.globalAlpha = Math.min(1, t.t * 2); label(t.s, t.x, t.y, t.color, 15); } }
    c.globalAlpha = 1;
    this.text = this.text.filter((t) => t.t > 0);
    if (ui.hint) label(ui.hint.s, ui.hint.x, ui.hint.y, "#fff3d0", 14);
  }
  arrows(v, now, ox, oy, ex, ey) {
    // Big chevrons on the sides the next wave will use.
    const c = this.c, pulse = 0.45 + 0.3 * Math.sin(now / 280);
    if (v.phase === "wave" && !v.queued) return;
    c.fillStyle = "#e5483a"; c.globalAlpha = pulse;
    for (const d of v.dirs) for (let k = -1; k <= 1; k++) {
      const a = [Math.PI / 2, Math.PI, -Math.PI / 2, 0][d];
      const px = d === 1 ? Math.min(ex - 34 / this.zoom, SIZE - 20) : d === 3 ? Math.max(ox + 34 / this.zoom, 20) : (ox + ex) / 2 + k * 46, py = d === 0 ? Math.max(oy + 96 / this.zoom, 20) : d === 2 ? Math.min(ey - 130 / this.zoom, SIZE - 20) : (oy + ey) / 2 + k * 46;
      c.save(); c.translate(px, py); c.rotate(a); c.beginPath(); c.moveTo(14, 0); c.lineTo(-8, -15); c.lineTo(-2, 0); c.lineTo(-8, 15); c.fill(); c.restore();
    }
    c.globalAlpha = 1;
  }
  minimap(el, v, me) {
    const c = el.getContext("2d"), L = me ? me.l : this.cam.l, s = el.width / W;
    c.fillStyle = L ? "#1c1410" : "#55492f"; c.fillRect(0, 0, el.width, el.height);
    const colors = L ? { 0: "#8a6a4c", 2: "#c57f4b", 3: "#3b4252", 4: "#ffd75e", 5: "#5fe0c8" } : { 6: "#3d3026", 7: "#77726a", 8: "#a0604a", 9: "#5fe0c8" };
    for (let i = 0; i < W * W; i++) { const k = colors[v.terr[L][i]]; if (k) { c.fillStyle = k; c.fillRect((i % W) * s, ((i / W) | 0) * s, s + 0.3, s + 0.3); } }
    for (const q of v.structs.values()) if (q.l === 2 || q.l === L) { const b = q.k === "main" ? 3 : 1; c.fillStyle = q.done < 1 ? "#a08a50" : q.k === "breach" ? "#ff5a4a" : q.k === "main" ? "#f7c12d" : q.k === "wall" || q.k === "steel" || q.k === "gate" ? "#e8dcc0" : "#8fe8ff"; c.fillRect((q.cx - (b - 1) / 2) * s, (q.cy - (b - 1) / 2) * s, b * s, b * s); }
    c.fillStyle = "#ff4a3a"; for (const e of v.robots.values()) if (e.l === L) { const b = e.k === "boss" ? 9 : 3.4; c.fillRect((e.rx / T) * s - b / 2, (e.ry / T) * s - b / 2, b, b); }
    for (const p of v.players.values()) if (p.l === L) { c.fillStyle = ROLES[p.role].color; c.beginPath(); c.arc((p.rx / T) * s, (p.ry / T) * s, p === me ? 4 : 2.8, 0, TAU); c.fill(); if (p === me) { c.strokeStyle = "#fff"; c.lineWidth = 1.5; c.stroke(); } }
  }
}
function bar(c, x, y, w, f, color, h = 4) { c.fillStyle = "rgba(16,14,20,.8)"; c.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2); c.fillStyle = color; c.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, f)), h); }

// Flat icons, shared by blueprints on the map and the build bar.
export function icon(c, k, x, y, s = 1) {
  c.save(); c.translate(x, y); c.scale(s, s); c.lineCap = "round"; c.lineJoin = "round";
  const f = (col, ...r) => { c.fillStyle = col; for (const q of r) c.fillRect(...q); };
  if (k === "wall") f("#c08a50", [-14, -10, 8, 22], [-4, -10, 8, 22], [6, -10, 8, 22]), f("#6b4727", [-16, -5, 32, 4], [-16, 4, 32, 4]);
  else if (k === "steel") f("#8797a0", [-14, -12, 28, 24]), f("#d3dde2", [-11, -9, 3, 3], [8, -9, 3, 3], [-11, 6, 3, 3], [8, 6, 3, 3]), f("#e9b824", [-14, -2, 28, 4]);
  else if (k === "gate") f("#5b6a73", [-15, -13, 5, 26], [10, -13, 5, 26]), f("#e9b824", [-10, -5, 20, 9]), f("#2a2722", [-6, -5, 4, 9], [3, -5, 4, 9]);
  else if (k === "tower") { c.strokeStyle = "#a3713f"; c.lineWidth = 3; c.beginPath(); c.moveTo(-9, 14); c.lineTo(-6, -2); c.moveTo(9, 14); c.lineTo(6, -2); c.moveTo(-8, 10); c.lineTo(7, 1); c.stroke(); f("#c08a50", [-12, -12, 24, 10]); f("#8c9b8a", [-14, -15, 28, 4]); }
  else if (k === "turret") { c.fillStyle = "#5f717b"; c.beginPath(); c.arc(-3, 4, 10, 0, TAU); c.fill(); f("#c9ced2", [0, -4, 16, 3.5], [0, 2, 16, 3.5]); c.fillStyle = "#4fc4e8"; c.beginPath(); c.arc(-3, 0, 7, 0, TAU); c.fill(); }
  else if (k === "tesla") { f("#cf8448", [-8, 4, 16, 4], [-6, -1, 12, 4], [-4, -6, 8, 4]); f("#5f717b", [-11, 9, 22, 5]); c.fillStyle = "#c9f3ff"; c.beginPath(); c.arc(0, -11, 5, 0, TAU); c.fill(); }
  else if (k === "mine") { c.fillStyle = "#7c7b57"; c.beginPath(); c.arc(0, 1, 11, 0, TAU); c.fill(); c.fillStyle = "#ff5a4a"; c.beginPath(); c.arc(0, 0, 4, 0, TAU); c.fill(); }
  else if (k === "garden") { f("#6b4727", [-13, 5, 26, 8]); c.strokeStyle = "#8fce5a"; c.lineWidth = 3; c.beginPath(); c.moveTo(0, 5); c.lineTo(0, -5); c.moveTo(0, 1); c.lineTo(-7, -4); c.moveTo(0, 0); c.lineTo(7, -5); c.stroke(); c.fillStyle = "#ff5a3c"; c.beginPath(); c.arc(0, -8, 5, 0, TAU); c.fill(); }
  else if (k === "gen") { c.fillStyle = "#f7c12d"; c.beginPath(); c.moveTo(4, -14); c.lineTo(-9, 3); c.lineTo(-1, 3); c.lineTo(-4, 14); c.lineTo(9, -3); c.lineTo(1, -3); c.fill(); }
  else if (k === "medbay") f("#f4f0e4", [-12, -12, 24, 24]), f("#e5483a", [-3, -8, 6, 16], [-8, -3, 16, 6]);
  else if (k === "shop") { c.save(); c.rotate(-0.7); f("#b98650", [-2, -4, 4, 19]); f("#c9ced2", [-9, -13, 18, 9]); c.restore(); }
  else if (k === "ladder") { c.strokeStyle = "#e9b824"; c.lineWidth = 3.4; c.beginPath(); c.moveTo(-6, -13); c.lineTo(-6, 13); c.moveTo(6, -13); c.lineTo(6, 13); for (let j = -9; j <= 9; j += 6) { c.moveTo(-6, j); c.lineTo(6, j); } c.stroke(); }
  else if (k === "x") { c.strokeStyle = "#ff7a6a"; c.lineWidth = 5; c.beginPath(); c.moveTo(-9, -9); c.lineTo(9, 9); c.moveTo(9, -9); c.lineTo(-9, 9); c.stroke(); }
  c.restore();
}
