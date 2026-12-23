// Flying and burrowing bosses. The Colossus walks like any other robot and lives in sim.js.
// Everything big is announced first: a ring on the ground, a pause, or a roar.
import { T, MID, SIZE, W, BOT_KINDS, BOTS, TERR, TITAN, bossName } from "./defs.js";
import { at } from "./grid.js";
const C = (MID + 0.5) * T;
const dist = (a, b, c, d) => Math.hypot(a - c, b - d);
const turn = (from, to, max) => { const d = Math.atan2(Math.sin(to - from), Math.cos(to - from)); return from + Math.max(-max, Math.min(max, d)); };

function target(g, e) {
  let best = null, bd = 16 * T;
  for (const p of g.players.values()) if (p.l === e.l && !p.down && !p.away) { const d = dist(p.x, p.y, e.x, e.y); if (d < bd) (bd = d), (best = p); }
  return best || g.main;
}
function touch(g, e, r, dmg, smash) {
  if (e.cd > 0) return;
  if (e.big) (r *= TITAN.body), (dmg *= e.pow), (smash *= e.pow);
  let hit = false;
  for (const p of g.players.values()) if (p.l === e.l && !p.down && p.air <= 0 && dist(p.x, p.y, e.x, e.y) < r + 10) { g.hurtPlayer(p, dmg); hit = true; }
  if (smash) for (const s of [...g.structs.values()]) if (!s.mnt && s.done >= 1 && s.k !== "breach" && (s.l === 2 || s.l === e.l) && dist(s.x, s.y, e.x, e.y) < r + (s === g.main ? 40 : 14)) { g.hurtStruct(s, smash, e.l); hit = true; }
  if (hit) e.cd = BOTS[e.k].rate;
}
function enrage(g, e) {
  if (e.rage || e.hp > e.max / 2) return;
  e.rage = true;
  g.fx.push(["roar", e.l, Math.round(e.x), Math.round(e.y), BOT_KINDS.indexOf(e.k), 0]);
  g.news.push(`${bossName(e.k, e.big)} is furious!`);
}

export function updateBoss(g, e, dt) {
  e.clock += dt;
  enrage(g, e);
  if (e.k === "watcher") watcher(g, e, dt);
  else if (e.k === "worm") worm(g, e, dt);
  else queen(g, e, dt);
}

// Circles and shoots. At half health it stops being polite and starts charging.
function watcher(g, e, dt) {
  const q = target(g, e), a = Math.atan2(q.y - e.y, q.x - e.x);
  if (e.dash > 0) {
    e.dash -= dt;
    if (e.dash > 0.8) { e.face = turn(e.face, a, dt * 5); return; } // winding up
    e.x += Math.cos(e.face) * 400 * dt; e.y += Math.sin(e.face) * 400 * dt;
    return touch(g, e, e.r, 26, 55);
  }
  e.face = turn(e.face, a, dt * 4);
  const d = dist(q.x, q.y, e.x, e.y), pull = d > 6.5 * T ? 1 : d < 4 * T ? -0.8 : 0, v = BOTS.watcher.speed * (e.big ? TITAN.speed : 1) * dt;
  e.x += (Math.cos(a) * pull - Math.sin(a) * 0.7) * v; e.y += (Math.sin(a) * pull + Math.cos(a) * 0.7) * v;
  if (d > 11 * T) return;
  e.slam -= dt; e.sum -= dt;
  if (e.sum <= 0) {
    if (e.rage) { e.sum = 3.2; e.dash = 1.5; g.fx.push(["warn", e.l, Math.round(e.x), Math.round(e.y), 46 * (e.big ? 2 : 1)]); return; }
    const n = e.big ? 24 : 14; e.sum = 6; for (let k = 0; k < n; k++) g.fire(e.l, e.x, e.y, (k / n) * 6.283, 105, 11 * e.pow);
  }
  if (e.slam <= 0) { e.slam = e.rage ? 1.1 : 1.8; for (const k of e.big ? [-0.44, -0.22, 0, 0.22, 0.44] : [-0.22, 0, 0.22]) g.fire(e.l, e.x, e.y, a + k, 165, 11 * e.pow); }
}

// Swims through the ground on both layers, eating whatever it passes and leaving tunnels behind.
function worm(g, e, dt) {
  e.trail ||= [];
  e.sum -= dt; e.slam -= dt;
  if (!e.goal || e.slam <= 0) { e.slam = 3.5; const l = [...g.structs.values()].filter((s) => s.done >= 1 && (s.l === 2 || s.l === e.l)), p = target(g, e); e.goal = g.rand() < 0.5 && p !== g.main ? p : g.pick(l); }
  const far = dist(e.x, e.y, C, C) > 19 * T, gx = far ? C : e.goal.x, gy = far ? C : e.goal.y;
  e.face = turn(e.face, Math.atan2(gy - e.y, gx - e.x), dt * (e.rage ? 2.3 : 1.7));
  const v = BOTS.worm.speed * (e.big ? TITAN.speed : 1) * (e.rage ? 1.35 : 1) * dt;
  e.x = Math.max(40, Math.min(SIZE - 40, e.x + Math.cos(e.face) * v)); e.y = Math.max(40, Math.min(SIZE - 40, e.y + Math.sin(e.face) * v));
  if (e.sum <= 0 && dist(e.x, e.y, C, C) > 3 * T) { e.sum = e.l ? 9 : 13; e.l = 1 - e.l; g.fx.push(["burst", 0, Math.round(e.x), Math.round(e.y)], ["burst", 1, Math.round(e.x), Math.round(e.y)]); }
  if (e.l === 1) for (const ox of e.big ? [-T, 0, T] : [0]) for (const oy of e.big ? [-T, 0, T] : [0]) { // a Titan leaves a tunnel three wide
    const i = at(e.x + ox, e.y + oy); if (TERR[g.terr[1][i]]?.time) { g.setTerr(1, i, 0); if (!ox && !oy) g.fx.push(["dig", 1, (i % W + 0.5) * T, (Math.floor(i / W) + 0.5) * T, 1]); }
  }
  if (e.rage && Math.floor(e.clock / 2.4) !== Math.floor((e.clock - dt) / 2.4)) for (const k of [-1.57, 1.57]) g.fire(e.l, e.x, e.y, e.face + k, 130, 11 * e.pow);
  touch(g, e, e.r, BOTS.worm.dmg, 48);
  e.trail.unshift([e.x, e.y, e.l]);
  if (e.trail.length > (e.big ? 320 : 160)) e.trail.pop();
  // Segments follow the head's exact path, spaced by distance rather than time.
  let left = 24 * e.size, k = 0;
  for (const s of g.robots.values()) if (s.of === e) {
    let need = left;
    while (k + 1 < e.trail.length) { const [ax, ay] = e.trail[k], [bx, by] = e.trail[k + 1], q = dist(ax, ay, bx, by); if (need <= q) break; need -= q; k++; }
    [s.x, s.y, s.l] = e.trail[Math.min(k, e.trail.length - 1)];
    s.hp = s.max * (e.hp / e.max);
  }
}

// Carrier: launches drones, bombs in a line, and spins out a spiral when hurt.
function queen(g, e, dt) {
  const a = e.clock * 0.28 + 1, R = (e.rage ? 5.5 : 7.5) * T, tx = C + Math.cos(a) * R, ty = C + Math.sin(a) * R, d = dist(tx, ty, e.x, e.y) || 1, v = Math.min(d, BOTS.queen.speed * (e.big ? TITAN.speed : 1) * dt);
  e.x += ((tx - e.x) / d) * v; e.y += ((ty - e.y) / d) * v;
  e.face = turn(e.face, Math.atan2(C - e.y, C - e.x), dt * 2);
  if (d > 6 * T) return;
  e.sum -= dt; e.slam -= dt;
  if (e.sum <= 0) { e.sum = 6; if (g.robots.size < 110) for (let k = 0; k < 2 + Math.floor(g.fielded / 5) + (e.big ? 1 : 0); k++) g.spawnRobot("drone", 0, e.x + g.rand() * 50 - 25, e.y + g.rand() * 50 - 25); }
  if (e.slam <= 0) {
    e.slam = e.rage ? 5 : 8;
    for (const side of e.big ? [-0.5, 0, 0.5] : [0]) for (let b = e.face + side + g.rand() * 0.6 - 0.3, k = 1; k <= 6; k++) g.lob(0, e.x, e.y, e.x + Math.cos(b) * k * 58, e.y + Math.sin(b) * k * 58, 1.1 + k * 0.14, 50, (42 + 2 * g.wave) * e.pow);
  }
  if (e.rage && e.clock % 5 < 2 && (e.spin = (e.spin || 0) - dt) <= 0) { e.spin = 0.12; for (const q of e.big ? [0, 1.57, 3.14, 4.71] : [0, 3.14]) g.fire(0, e.x, e.y, e.clock * 3.4 + q, 125, 11 * e.pow); }
}
