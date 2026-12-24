// Helper survivors. They fill empty seats, drive the title screen and double as the balance test.
import { SKILL, W, T, MID, BUILD, REACH, TERR, WEAPONS, AMMO } from "./defs.js";
import { at, solid, outward } from "./grid.js";
const mid = (c) => (c + 0.5) * T;
const C = mid(MID);
const dist = (a, b, c, d) => Math.hypot(a - c, b - d);

// Shared blueprint: a ring wall with gates, towers just inside it, then guns, then the farm.
const PLAN = [];
const ring = (r, k) => {
  for (let a = -r; a <= r; a++) for (const [x, y] of [[a, -r], [r, a], [a, r], [-r, a]]) {
    PLAN.push([Math.abs(a) === 0 ? "gate" : k, 0, MID + x, MID + y, "builder"]);
  }
};
for (const [x, y] of [[-2, -4], [2, -4], [0, -4]]) PLAN.push(["garden", 1, MID + x, MID + y, "farmer"]);
for (const [x, y] of [[-4, -2], [4, 2], [-4, 2], [4, -2]]) PLAN.push(["gen", 1, MID + x, MID + y, "sparky"]);
PLAN.push(["press", 1, MID - 4, MID, "press"], ["stove", 1, MID + 4, MID, "cook"]);
for (const [x, y] of [[-4, -4], [4, 4], [4, -4], [-4, 4]]) PLAN.push(["tower", 0, MID + x, MID + y, "gunner"]);
for (const [x, y] of [[0, -5], [5, 1], [0, 5], [-5, -1], [-5, 3], [5, -3], [3, 5], [-3, -5]]) PLAN.push(["turret", 0, MID + x, MID + y, "sparky"]);
ring(7, "wall");
PLAN.push(["medbay", 1, MID - 3, MID + 4, "medic"], ["shop", 1, MID + 3, MID + 4, "builder"]);
for (const [x, y] of [[-1, 4], [1, 4], [3, -4], [-3, -4]]) PLAN.push(["garden", 1, MID + x, MID + y, "farmer"]);
for (const [x, y] of [[3, -6], [-3, 6], [6, 3], [-6, -3]]) PLAN.push(["tesla", 0, MID + x, MID + y, "sparky"]);
// Guns on the tower roofs, then on the walls.
for (const [x, y] of [[-4, -4], [4, 4], [4, -4], [-4, 4], [2, -7], [-2, 7], [7, 2], [-7, -2]]) PLAN.push(["turret", 0, MID + x, MID + y, "sparky", true]);
// Then better versions of what is already standing, cheapest first.
const guns = PLAN.filter((q) => q[0] === "turret"), coils = PLAN.filter((q) => q[0] === "tesla");
for (const [, l, x, y, who] of guns) PLAN.push(["turret2", l, x, y, who]);
for (const [, l, x, y, who] of coils) PLAN.push(["tesla2", l, x, y, who]);
ring(7, "steel");
const posts = PLAN.filter((q) => q[0] === "tower");
for (const [, l, x, y, who] of posts) PLAN.push(["tower2", l, x, y, who]);
for (const [, l, x, y, who] of guns) PLAN.push(["turret3", l, x, y, who]);
for (const [, l, x, y, who] of coils) PLAN.push(["tesla3", l, x, y, who]);
for (const [, l, x, y, who] of posts) PLAN.push(["tower3", l, x, y, who]);
ring(7, "blast");

function route(g, p, tx, ty, dig) {
  // Breadth-first from the player's tile. Diggers may path through dirt; others stay on open floor.
  const start = at(p.x, p.y), goal = at(tx, ty);
  if (start < 0 || goal < 0) return null;
  if (start === goal) return [];
  const from = new Int32Array(W * W).fill(-1), q = [start];
  from[start] = start;
  // The hatch itself is solid, so arriving beside it counts.
  const hatch = Math.max(Math.abs((goal % W) - MID), Math.abs(((goal / W) | 0) - MID)) <= 1;
  const there = (n) => n === goal || (hatch && Math.max(Math.abs((n % W) - MID), Math.abs(((n / W) | 0) - MID)) <= 2 && !solid(g, p.l, n));
  if (there(start)) return [];
  for (let h = 0; h < q.length; h++) {
    const i = q[h], cx = i % W;
    for (const n of [i + 1, i - 1, i + W, i - W]) {
      if (n < 0 || n >= W * W || from[n] >= 0 || Math.abs((n % W) - cx) > 1) continue;
      if (there(n)) { const path = [n]; for (let k = i; k !== start; k = from[k]) path.push(k); return path.reverse(); }
      if (solid(g, p.l, n) && !(dig && p.l === 1 && TERR[g.terr[1][n]]?.time)) continue;
      from[n] = i;
      q.push(n);
    }
  }
  return null;
}

function go(g, p, l, x, y, dt, dig) {
  const b = p.brain;
  if (p.l !== l) {
    if (dist(p.x, p.y, C, C) < T * 2.8) { if ((b.swap = (b.swap || 0) + dt) > 0.4) (b.swap = 0), (b.path = null), g.useHatch(p); return; }
    (x = C), (y = C);
  }
  const key = p.l * 1e7 + at(x, y);
  if (!b.path || b.key !== key || (b.age += dt) > 1.4) { b.path = route(g, p, x, y, dig); b.key = key; b.age = 0; }
  if (!b.path) return void (b.stuck = (b.stuck || 0) + dt);
  while (b.path.length && at(p.x, p.y) === b.path[0]) b.path.shift();
  const n = b.path[0], gx = n === undefined ? x : mid(n % W), gy = n === undefined ? y : mid((n / W) | 0);
  if (n !== undefined && g.terr[p.l][n] && TERR[g.terr[p.l][n]]?.time) { p.inp.ax = gx; p.inp.ay = gy; p.inp.work = true; }
  const d = dist(p.x, p.y, gx, gy) || 1, s = Math.min(d, g.speedOf(p) * dt * 0.95);
  // Line up with the tile centre first so corners don't catch.
  p.inp.x = p.x + ((gx - p.x) / d) * s;
  p.inp.y = p.y + ((gy - p.y) / d) * s;
}
function workOn(g, p, l, x, y, dt, reach = REACH * 0.8, dig = false) {
  if (p.l === l && dist(p.x, p.y, x, y) < reach) { p.inp.ax = x; p.inp.ay = y; p.inp.work = true; }
  else go(g, p, l, x, y, dt, dig);
}

// When a helper would press Q. Each one waits for a moment where it clearly helps.
const count = (list, f) => { let n = 0; for (const q of list) if (f(q)) n++; return n; };
function useSkill(g, p, foe) {
  const crew = [...g.players.values()].filter((q) => !q.away), near = (q, r) => q.l === p.l && dist(q.x, q.y, p.x, p.y) < r;
  const pack = foe && count(g.robots.values(), (e) => e.l === foe.l && dist(e.x, e.y, foe.x, foe.y) < 2.4 * T) >= 4;
  const ask = {
    builder: () => count(g.structs.values(), (s) => (s.l === 2 || s.l === p.l) && s.done >= 1 && s.hp < s.max * 0.65 && near({ ...s, l: p.l }, SKILL.patch.near)) >= 3,
    gunner: () => foe && !p.own.has("fists") && dist(foe.x, foe.y, p.x, p.y) < WEAPONS[p.gun].range * T,
    digger: () => pack && dist(foe.x, foe.y, p.x, p.y) < SKILL.cave.reach,
    farmer: () => pack && dist(foe.x, foe.y, p.x, p.y) < SKILL.bramble.reach,
    sparky: () => count(g.robots.values(), (e) => e.l === 0 && dist(e.x, e.y, C, C) < 10 * T) >= 6,
    medic: () => crew.some((q) => q.down && near(q, SKILL.heal.r)) || count(crew, (q) => !q.down && q.hp < q.max * 0.6 && near(q, SKILL.heal.r)) >= 2 || crew.some((q) => q !== p && !q.down && q.hp < q.max * 0.35 && near(q, SKILL.kit.reach)),
    armorer: () => foe && count(crew, (q) => !q.down && near(q, SKILL.hot.r)) >= Math.min(2, crew.length),
    cook: () => count(crew, (q) => !q.down && q.hp < q.max * 0.55 && near(q, SKILL.stew.r)) >= 1,
  }[p.role];
  if (!ask()) return;
  g.skill(p, true); p.brain.useAt = g.t + 0.4; p.brain.useOn = foe; // long enough for people to see it
}

// Holding their item: thrown things go to the robot, a Medic or Cook sees to one friend by hand, and the rest goes down where they stand.
function handOver(g, p) {
  let to = p;
  const foe = p.brain.useOn;
  if (["digger", "farmer", "sparky"].includes(p.role)) to = foe || p;
  else if (p.role === "medic" || p.role === "cook") {
    const sore = [...g.players.values()].filter((q) => q !== p && !q.away && q.l === p.l && dist(q.x, q.y, p.x, p.y) < SKILL.kit.reach && (q.down ? p.role === "medic" : q.hp < q.max * 0.6));
    if (sore.length === 1 && p.hp > p.max * 0.6) to = sore[0];
  }
  if (!g.useKit(p, to.x, to.y)) p.kit = false;
}

export function think(g, p, dt) {
  const b = (p.brain ||= { next: g.rand(), job: null });
  const inp = p.inp;
  inp.fire = inp.work = false;
  inp.x = p.x; inp.y = p.y;
  if (p.kit) { if (g.t >= (b.useAt || 0)) handOver(g, p); return; }
  if (g.vote && !g.vote.by.has(p.id) && g.rand() < dt * 0.3) g.command(p, ["v", Math.floor(g.rand() * g.vote.cards.length)]);
  // Bandages are the only quick way to heal, so a bot in real trouble uses one at once.
  if (p.hp < 60 && p.heal <= 0 && p.band && (p.hp < 40 || g.rand() < dt)) { inp.ax = p.x; inp.ay = p.y; g.bandage(p); }
  if (armUp(g, p, dt)) return;
  // Nothing left to load: fall back on the pistol, which never runs out. Top up between fights.
  if (g.dry(p) && p.own.has("pistol")) p.gun = "pistol";
  else if (p.gun === "pistol" && p.own.size > 1 && g.ammo > g.crew * 6) p.gun = [...p.own].find((k) => k !== "pistol");
  // Whoever makes the ammo leaves the fight for it when the crew runs low.
  if (g.phase === "wave" && !g.nearestRobot(1, p.x, p.y, p.l ? 5 * T : 0) && p.role === pressRole(g, cookRole(g))) {
    b.pressing = g.scrap >= AMMO.scrap && g.ammo < g.crew * (b.pressing ? 35 : 18);
    if (b.pressing) for (const s of g.structs.values()) if (s.k === "press" && s.done >= 1) return workOn(g, p, 1, s.x, s.y, dt);
  }
  const tower = g.towerOf(p), foe = g.nearestRobot(p.l, p.x, p.y, (tower ? 14 : 8) * T);
  if (g.phase === "wave" && p.rest <= 0 && g.rand() < dt * 0.7) useSkill(g, p, foe);
  if (foe && (p.l === 0 || g.clearShot(p.x, p.y, foe.x, foe.y))) {
    const wob = Math.sin(g.t * 3 + p.x) * 26; // roughly how a person tracks a moving target
    inp.ax = foe.x + wob; inp.ay = foe.y - wob; inp.fire = dist(foe.x, foe.y, p.x, p.y) < WEAPONS[p.gun].range * T * (tower ? BUILD[tower.k].post.reach : 1) + foe.r;
    if (p.gun === "fists") { if (dist(foe.x, foe.y, p.x, p.y) > T * 1.2) go(g, p, p.l, foe.x, foe.y, dt); return; }
    if (p.nade > 0 && g.rand() < dt * 0.5) { let n = 0; for (const e of g.robots.values()) if (e.l === p.l && dist(e.x, e.y, foe.x, foe.y) < 70) n++; if (n > 4) g.toss(p); }
    if (g.t > p.jumped + 1 && g.rand() < dt * 2) for (const q of g.bullets) if (q.l === p.l && dist(q.x, q.y, p.x, p.y) < 45) { g.jump(p); break; }
    if (dist(foe.x, foe.y, p.x, p.y) < T * 3 && !tower) go(g, p, p.l, C + (p.x < C ? -1 : 1) * T * 2.2, C, dt);
    if (p.role !== "builder" || g.main.hp > g.main.max * 0.5) return;
    inp.fire = false;
  }
  if (!foe && g.clip(p) < WEAPONS[p.gun].mag * 0.5) g.reload(p);
  b.next -= dt;
  if (b.next <= 0 || !b.job || !b.job.ok()) { b.next = 1.5 + g.rand(); b.job = choose(g, p); b.stuck = 0; }
  if (b.stuck > 1.5) (b.skip ||= new Set()).add(b.job?.id), (b.job = null), (b.stuck = 0);
  b.job?.run(dt);
}

// First things first: a gun. Off the rack if there is one, otherwise from whatever is lying about.
// Returns true while it is busy with that.
const CRAFTS = ["rifle", "shotgun", "smg", "sniper"];
function armUp(g, p, dt) {
  const b = p.brain, bare = p.own.has("fists"), rack = g.rackUp(), busy = g.phase === "wave";
  if (b.stuck > 1.5 && b.arming) { b.giveUp = g.t + 15; b.stuck = 0; }
  b.arming = false;
  if (b.giveUp > g.t) return false;
  if (rack) {
    const pick = wantsRack(g, p, bare), make = !pick && !busy && g.wave > 0 && g.scrap > 260 && !g.handsFull(p);
    if (!pick && !make) return false;
    b.arming = true;
    if (!g.nearRack(p)) go(g, p, rack.l, rack.x, rack.y, dt, p.role === "digger");
    else if (pick) g.take(p, pick);
    else g.craft(p, CRAFTS[Math.floor(g.rand() * 4)]);
    return true;
  }
  if (!bare || busy) return false;
  const far = (q, o) => dist(q.x, q.y, o.x, o.y) + (q.l === o.l ? 0 : 200);
  let best = null, bd = 1e9;
  for (const o of g.strays) {
    if (!g.canLoot(p, o)) continue;
    const d = far(p, o);
    // Leave it to a closer helper who also needs one.
    let mine = d < bd;
    for (const q of g.players.values()) if (mine && q !== p && q.bot && q.own.has("fists") && far(q, o) < d) mine = false;
    if (mine) (bd = d), (best = o);
  }
  if (!best) return false;
  b.arming = true;
  workOn(g, p, best.l, best.x, best.y, dt, REACH * 0.8, true);
  return true;
}
function wantsRack(g, p, bare) {
  if (g.rack.length && !p.took && (bare || (p.own.size < 2 && g.phase !== "wave"))) {
    let waiting = false;
    for (const q of g.players.values()) if (!q.bot && !q.away && (g.wave === 0 || !q.took)) waiting = true;
    if (!waiting) return g.rack[0];
  }
  return bare ? "pistol" : null;
}

// One helper does the cooking: the cook if there is one, then the farmer, otherwise whoever is most often below.
const COOKS = ["cook", "farmer", "sparky", "medic", "builder", "armorer", "gunner", "digger"];
function cookRole(g) {
  let best = COOKS.length;
  for (const p of g.players.values()) if (p.bot) best = Math.min(best, COOKS.indexOf(p.role));
  return COOKS[best];
}
// Another makes the ammo, unless there is nobody else.
const PRESSERS = ["armorer", "sparky", "medic", "builder", "digger", "farmer", "gunner", "cook"];
function pressRole(g, cook) {
  const have = new Set([...g.players.values()].filter((p) => p.bot).map((p) => p.role));
  return PRESSERS.find((r) => have.has(r) && r !== cook) || cook;
}
function choose(g, p) {
  if (g.rand() < 0.01) p.brain.skip = null; // walls come and go, so try again now and then
  const fight = g.phase === "wave", r = p.role, cook = r === cookRole(g), press = r === pressRole(g, cookRole(g)), low = r === "farmer" || r === "cook"; // low: stays below
  const structJob = (s, l = s.l === 2 ? p.l : s.l) => ({ id: s.id, ok: () => g.structs.has(s.id), run: (dt) => workOn(g, p, l, s.x, s.y, dt, s.k === "main" ? T * 2.7 : REACH * 0.8) });
  const near = (list, f) => list.reduce((a, s) => { if (p.brain.skip?.has(s.id)) return a; const d = dist(s.x, s.y, p.x, p.y) + (s.l !== 2 && s.l !== p.l ? 300 : 0) + (f ? f(s) : 0); return !a || d < a[0] ? [d, s] : a; }, null)?.[1];
  for (const q of g.players.values()) if (q.down && q.l === p.l && dist(p.x, p.y, q.x, q.y) < (r === "medic" ? 20 : 7) * T)
    return { ok: () => q.down > 0 && q.l === p.l, run: (dt) => workOn(g, p, q.l, q.x, q.y, dt) };
  const all = [...g.structs.values()];
  const breach = near(all.filter((s) => s.k === "breach"));
  if (breach && (r === "digger" || low || cook)) return structJob(breach, 1);
  // With no digger or farmer around, the cook goes down to deal with whatever got in.
  if (cook && !low && p.l === 0) for (const e of g.robots.values()) if (e.l === 1 && !e.of) return { ok: () => p.l === 0 && g.robots.has(e.id), run: (dt) => go(g, p, 1, C, C + T * 2.6, dt) };
  if (r === "sparky" || low) { const s = near(all.filter((q) => q.spark)); if (s) return structJob(s); }
  if (r === "farmer") { const s = near(all.filter((q) => q.k === "garden" && q.done >= 1 && q.grow >= 1)); if (s) return structJob(s); }
  // A person playing the Cook gets first go at the meat. Helpers only step in when a wave is close.
  const chef = [...g.players.values()].some((q) => !q.bot && q.role === "cook" && !q.away);
  if (cook && g.meat > 0 && (!chef || (!fight && g.timer < 30))) { const s = near(all.filter((q) => q.k === "stove" && q.done >= 1)); if (s) return structJob(s); }
  if (press && g.ammo < g.crew * (fight ? 15 : 45) && g.scrap >= AMMO.scrap + (g.people ? 40 : 10)) { const s = near(all.filter((q) => q.k === "press" && q.done >= 1)); if (s) return structJob(s); }
  if (r !== "digger" && !(fight && (low || r === "gunner"))) {
    const mine = near(all.filter((s) => s.up || (s.done < 1 && (!s.ruin || g.scrap > 30)) || (s.hp < s.max * 0.75 && s.done >= 1 && s.k !== "breach" && (r === "builder" || s === g.main))), (s) => (s.done < 1 || s.up ? 0 : (s.hp / s.max) * 200));
    if (mine) return structJob(mine);
  }
  if (!fight && r === "gunner") {
    const short = g.mealNeed - g.stew - g.meat; // meat still missing from the next crew meal
    if (p.meat && (p.meat >= Math.min(4, Math.max(1, short)) || g.timer < 25)) return { ok: () => p.meat > 0, run: (dt) => go(g, p, 0, C, C, dt) };
    const game = (short > 0 || g.food + g.meat * 4 < g.crew * 5) && g.timer > 20 && near([...g.animals.values()].filter((a) => dist(a.x, a.y, C, C) < 20 * T));
    if (game) return { ok: () => g.animals.has(game.id), run: (dt) => {
      if (game.dead) return workOn(g, p, 0, game.x, game.y, dt);
      if (p.l === 0 && dist(p.x, p.y, game.x, game.y) < 6.5 * T) { p.inp.ax = game.x; p.inp.ay = game.y; p.inp.fire = true; } else go(g, p, 0, game.x, game.y, dt);
    } };
  }
  // The crew needs a rack. Real people get most of the opening to choose a spot before a helper does it.
  const keen = [...g.players.values()].some((q) => q.bot && q.role === "builder") ? r === "builder" : r !== "digger";
  if (keen && g.scrap >= BUILD.rack.cost && (!g.people || g.wave > 0 || g.timer < 45) && !all.some((s) => s.k === "rack")) {
    const spot = [[3, -2], [-3, 2], [3, 2], [-3, -2]].map(([x, y]) => [MID + x, MID + y]).find(([x, y]) => !g.terr[0][y * W + x] && !g.grid[0][y * W + x]);
    if (spot) return { ok: () => !g.grid[0][spot[1] * W + spot[0]], run: (dt) => {
      if (p.l === 0 && dist(p.x, p.y, mid(spot[0]), mid(spot[1])) < T * 2.2) { g.place(p, "rack", ...spot, 0); p.brain.job = null; }
      else go(g, p, 0, mid(spot[0]), mid(spot[1]), dt);
    } };
  }
  // Leave some scrap on the table so people always have something to spend.
  // With real players around they leave enough for a weapon and a few walls.
  const spare = g.scrap - (g.people ? 80 : g.wave ? 25 : 10);
  let planned = 0; // power for everything placed so far, finished or not
  for (const s of all) planned += BUILD[s.k]?.power || 0;
  if (r !== "digger") for (const [k, l, cx, cy, who, up] of PLAN) {
    if (!(who === "cook" && cook) && !(who === "press" && press) && who !== r && !(who === "builder" && (r === "gunner" || r === "medic" || r === "armorer") && !fight)) continue;
    const s = g.structs.get(g.grid[l][cy * W + cx]), tier = BUILD[k].from, spot = tier && g.tierSpot(k, l, cy * W + cx);
    if (up ? g.over[l][cy * W + cx] || !g.mountable(k, l, cy * W + cx) : tier ? !spot || spot.up : s) continue;
    if (!tier && BUILD[k].power && planned + BUILD[k].power > g.supply) continue;
    if (spare < BUILD[k].cost + (tier ? 120 : 0)) break;
    if (g.terr[l][cy * W + cx]) return digJob(g, p, l, cy * W + cx);
    return { ok: () => up || tier || !g.grid[l][cy * W + cx], run: (dt) => {
      if (p.l === l && dist(p.x, p.y, mid(cx), mid(cy)) < T * 2.2) { g.place(p, k, cx, cy, k === "gate" ? (Math.abs(cx - MID) > Math.abs(cy - MID) ? 1 : 0) : outward(cx - MID, cy - MID)); p.brain.job = null; }
      else go(g, p, l, mid(cx), mid(cy), dt);
    } };
  }
  // The cook helps in the garden, but leaves ripe beds to a farmer, who gets twice as much out of them.
  const farmer = [...g.players.values()].some((q) => q.role === "farmer" && !q.away);
  if (low) { const s = near(all.filter((q) => q.k === "garden" && q.done >= 1 && (r === "farmer" || !farmer || q.grow < 1)), (q) => q.grow * 50); if (s) return structJob(s); }
  if (r === "digger" || (!fight && !low)) {
    const l = r === "digger" ? 1 : 0;
    let best = -1, bd = 1e9;
    for (let i = 0; i < W * W; i++) {
      const c = g.terr[l][i];
      if (p.brain.skip?.has(-i) || (l ? c !== 2 && c !== 4 && c !== 5 : c !== 8 && c !== 9)) continue;
      const d = dist(mid(i % W), mid((i / W) | 0), p.x, p.y) * (0.8 + g.rand() * 0.4);
      if (d < bd) (bd = d), (best = i);
    }
    if (best >= 0 && (l || bd < 16 * T)) return digJob(g, p, l, best);
  }
  // Nothing to build: man a tower, or hold the side the robots are coming from.
  const taken = new Set([...g.players.values()].filter((q) => q !== p).map((q) => at(q.x, q.y)));
  const tower = near(all.filter((s) => BUILD[s.k].post && s.done >= 1 && !taken.has(s.cy * W + s.cx)));
  if (tower && !low) return { ok: () => tower.done >= 1, run: (dt) => go(g, p, 0, tower.x, tower.y, dt) };
  const a = [-1.57, 0, 1.57, 3.14][g.dirs[p.id.length % Math.max(1, g.dirs.length)] || 0] + (g.rand() - 0.5) * 1.6;
  const x = C + Math.cos(a) * T * 3.5, y = C + Math.sin(a) * T * 3.5;
  return { ok: () => true, run: (dt) => go(g, p, low ? 1 : 0, x, y, dt) };
}
function digJob(g, p, l, i) {
  return { id: -i, ok: () => g.terr[l][i] !== 0, run: (dt) => workOn(g, p, l, mid(i % W), mid((i / W) | 0), dt, REACH * 0.8, true) };
}
