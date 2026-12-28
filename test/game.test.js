import { test } from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/sim.js";
import { Room, cleanName, cleanChat } from "../src/room.js";
import { oopsNote, device } from "../src/notes.js";
import { W, T, MID, SIZE, BUILD, SOLAR, ROLE_IDS, WEAPONS, BOSSES, TITAN, bossesFor, bossName, BOTS, RAMP, MAPS, MAP_IDS, ROLES, SKILLS, SKILL, WIN_WAVE, TERR, PLAYER_SPEED, GUNNER, FINDS, UPGRADES, PLAN, cleanLook, lookFor, LOOT, GEAR, GUN_POOLS, BETTER } from "../src/defs.js";

const mid = (c) => (c + 0.5) * T;
const at = (x, y) => Math.floor(y / T) * W + Math.floor(x / T);
const run = (g, s) => { for (let i = 0; i < s * 20; i++) g.step(0.05); };
const solo = (role = "builder") => { const g = new World(4); const p = g.addPlayer("a", "Ann", role); p.own = new Set(["rifle"]); p.gun = "rifle"; g.scrap = 500; g.food = 50; return [g, p]; };
const put = (g, p, l, cx, cy) => { p.l = l; p.x = p.inp.x = mid(cx); p.y = p.inp.y = mid(cy); };
const wall = (g, l, cx, cy, k = "wall") => { g.terr[l][cy * W + cx] = 0; return g.addStruct(k, l, cx, cy, true); };

test("building costs scrap, takes work, and cannot overlap", () => {
  const [g, p] = solo();
  put(g, p, 0, MID, MID - 4);
  g.command(p, ["b", "wall", MID, MID - 5]);
  assert.equal(g.scrap, 500 - BUILD.wall.cost);
  g.command(p, ["b", "wall", MID, MID - 5]);
  assert.equal(g.scrap, 500 - BUILD.wall.cost, "second one refused");
  const s = g.structs.get(g.grid[0][(MID - 5) * W + MID]);
  assert.ok(s.done < 1);
  g.command(p, ["i", p.x, p.y, s.x, s.y, 2]);
  run(g, 1);
  assert.equal(s.done, 1);
});

test("bad messages are ignored", () => {
  const [g, p] = solo();
  for (const m of [["b", "main", MID, MID - 5], ["b", "__proto__", 3, 3], ["b", "wall", 1.5, "x"], ["i", NaN, 1, 1, 1, 1], ["i", null], ["x", -1, 9e9], ["v", 0], ["v", "constructor"], ["g", "__proto__"], ["g", "constructor"], ["w", "rocket"], ["w", {}], ["o", 1.5, 2], ["o", -4, 9e9], ["o"], ["b", "wall", 2, 2, "north"], []]) g.command(p, m);
  run(g, 0.2);
  assert.equal(g.structs.size, 1);
  assert.equal(g.scrap, 500);
  assert.ok(Number.isFinite(p.x));
});

test("players cannot teleport or walk through finished walls", () => {
  const [g, p] = solo();
  put(g, p, 0, MID, MID - 4);
  for (let x = MID - 6; x <= MID + 6; x++) wall(g, 0, x, MID - 6);
  p.inp.y = mid(3);
  g.step(0.05);
  assert.ok(mid(MID - 4) - p.y < 12);
  run(g, 5);
  assert.ok(p.y > mid(MID - 6));
});

test("a wrecked defense leaves a frame that rebuilds for half price", () => {
  const [g, p] = solo();
  put(g, p, 0, MID, MID - 4);
  const s = wall(g, 0, MID, MID - 5, "steel");
  g.hurtStruct(s, 9999, 0);
  assert.ok(s.ruin && s.done === 0);
  g.command(p, ["i", p.x, p.y, s.x, s.y, 2]);
  run(g, 3);
  assert.equal(s.done, 1);
  assert.equal(g.scrap, 500 - (BUILD.wall.cost + BUILD.steel.cost) / 2);
});

test("digging pays scrap and diggers are faster", () => {
  const time = (role) => { const [g, p] = solo(role); put(g, p, 1, MID, MID - 4); const i = (MID - 5) * W + MID; g.terr[1][i] = 4; g.command(p, ["i", p.x, p.y, mid(MID), mid(MID - 5), 2]); let n = 0; while (g.terr[1][i] && n < 200) { g.step(0.05); n++; } assert.ok(g.scrap > 500); return n; };
  assert.ok(time("digger") * 2 < time("medic"));
});

test("rocks break up for scrap, and every gain says how much scrap it was", () => {
  const [g, p] = solo(), i = (MID - 9) * W + MID, said = () => g.fx.filter((f) => f[0] === "+").map((f) => f[4]);
  put(g, p, 0, MID, MID - 8); g.terr[0].fill(0); g.terr[0][i] = 7;
  g.command(p, ["i", p.x, p.y, mid(MID), mid(MID - 9), 2]); run(g, 3);
  assert.equal(g.terr[0][i], 0); assert.equal(g.scrap, 505); assert.deepEqual(said(), ["+5 scrap"]);
  g.command(p, ["i", p.x, p.y, 0, 0, 0]); g.fx = [];
  wall(g, 0, MID, MID - 9); g.command(p, ["x", MID, MID - 9]);
  const back = Math.floor(BUILD.wall.cost / 2); assert.equal(g.scrap, 505 + back); assert.deepEqual(said(), [`+${back} scrap`]);
  g.fx = []; g.hurtRobot(g.spawnRobot("brute", 0, p.x, p.y), 1e6, p); assert.deepEqual(said(), [`+${BOTS.brute.scrap} scrap`]);
});

test("pressing F while reaching the hatch works, but not from further away", () => {
  const edge = T * 2.9, at = (d) => { const [g, p] = solo(); p.l = 0; p.x = p.inp.x = mid(MID) + d; p.y = p.inp.y = mid(MID); return [g, p]; };
  let [g, p] = at(edge + 12); // the server is a few steps behind the browser, which is already in range
  g.command(p, ["f"]); assert.equal(p.l, 0);
  g.command(p, ["i", mid(MID) + edge - 1, p.y, 0, 0, 0]); run(g, 0.3); assert.equal(p.l, 1);
  run(g, 1); assert.equal(p.l, 1, "one press, one trip");
  [g, p] = at(edge + 12); g.command(p, ["f"]); run(g, 0.5);
  g.command(p, ["i", mid(MID) + edge - 1, p.y, 0, 0, 0]); run(g, 0.5); assert.equal(p.l, 0, "an old press is forgotten");
});

test("the hatch swaps layers and downed friends can be revived", () => {
  const [g, p] = solo("medic");
  put(g, p, 0, MID, MID - 2);
  const l = p.l; g.command(p, ["f"]); assert.equal(p.l, 1 - l);
  const q = g.addPlayer("b", "Bo", "gunner");
  put(g, q, 1, MID, MID - 3); put(g, p, 1, MID + 1, MID - 3);
  g.hurtPlayer(q, 999); assert.ok(q.down);
  g.command(p, ["i", p.x, p.y, q.x, q.y, 2]); run(g, 1.2);
  assert.equal(q.down, 0); assert.ok(q.hp > 0);
});

test("turrets, coils, med bays and workshops only work with power from a generator", () => {
  const [g, p] = solo(); put(g, p, 1, MID, MID + 3);
  for (let k = 0; k < 6; k++) wall(g, 0, MID - 3 + k, MID - 5, "turret");
  const guns = [...g.structs.values()].filter((s) => s.k === "turret"), lit = () => guns.map((s) => (s.off ? 0 : 1)).join("");
  g.step(0.05); assert.deepEqual([g.supply, g.demand, lit()], [0, 12, "000000"]);
  const gen = wall(g, 1, MID + 4, MID + 4, "gen"); g.step(0.05); assert.deepEqual([g.supply, lit()], [8, "111100"], "first built, first served");
  wall(g, 1, MID - 4, MID + 4, "gen"); g.step(0.05); assert.equal(lit(), "111111");
  gen.spark = 1; g.step(0.05); assert.equal(lit(), "111100", "a sparking generator makes nothing"); gen.spark = 0;
  g.phase = "wave"; g.event = "storm"; g.step(0.05); assert.deepEqual([g.supply, lit()], [8, "111100"]);
  // Dark things do nothing at all.
  for (const k of ["turret", "tesla"]) for (const power of [false, true]) {
    const [h] = solo(); h.phase = "wave"; h.timer = 0; for (const q of h.players.values()) q.x = q.inp.x = mid(MID - 3);
    const s = h.addStruct(k, 0, MID + 6, MID, true); if (power) wall(h, 1, MID - 3, MID - 3, "gen");
    const e = h.spawnRobot("brute", 0, s.x + T * 3, s.y); for (let i = 0; i < 40; i++) { e.x = s.x + T * 3; e.y = s.y; h.step(0.05); }
    assert.equal(e.hp < e.max, power, `${k} ${power}`);
  }
  const [h, q] = solo(); put(h, q, 1, MID, MID + 3); wall(h, 1, MID, MID + 4, "medbay"); wall(h, 1, MID + 2, MID + 4, "shop"); q.hp = 40; run(h, 0.5);
  assert.equal(h.shops, 0); const cold = q.hp; wall(h, 1, MID + 4, MID + 4, "gen"); run(h, 0.5); assert.equal(h.shops, 1); assert.ok(q.hp - cold > 5);
});

test("solar panels make power by day, and their batteries cover what generators can't at night", () => {
  const night = (g) => { g.phase = "wave"; g.timer = 0; g.event = null; g.queue = [{ k: "scuttler", at: 1e9 }]; }, near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.02, `${what}: ${a}, not ${b}`);
  const [g] = solo(); g.timer = 1e4; const s = wall(g, 0, MID + 5, MID, "solar"), a = wall(g, 0, MID + 6, MID + 3, "turret"), b = wall(g, 0, MID + 6, MID + 4, "turret");
  g.step(0.05); assert.deepEqual([g.supply, g.firm, !!a.off, !!b.off], [SOLAR.make, 0, false, false], "a new one works at once by day");
  run(g, SOLAR.fill / 2); near(s.grow, 0.5, "half a charge"); run(g, SOLAR.fill); assert.equal(s.grow, 1);
  night(g); run(g, SOLAR.last / 2); near(s.grow, 0.5, "half used"); assert.ok(!a.off && !b.off);
  g.delta(); run(g, SOLAR.last / 2 + 0.2); assert.deepEqual([s.grow, g.supply, !!a.off, !!b.off], [0, 0, true, true], "flat, so everything on it is dark");
  assert.equal(g.news.filter((n) => /run flat/.test(n)).length, 1, "and it says so once");
  g.phase = "rest"; g.timer = 1e4; run(g, 1); assert.ok(s.grow > 0 && !a.off, "morning brings it back");
  // Beside a generator with power to spare, nothing drains. Short by half a panel, it drains at half speed.
  const [h] = solo(); wall(h, 1, MID - 3, MID - 3, "gen"); const p = wall(h, 0, MID + 5, MID, "solar"); p.grow = 1; for (let k = 0; k < 4; k++) wall(h, 0, MID + 6, MID + 1 + k, "turret");
  night(h); run(h, 10); assert.equal(p.grow, 1); wall(h, 0, MID + 6, MID + 5, "turret"); run(h, SOLAR.last / 4); near(p.grow, 0.875, "half speed");
  h.event = "storm"; h.step(0.05); assert.deepEqual([h.supply, h.firm], [6, 4], "a static storm halves it all");
  assert.deepEqual(h.delta().pw, [6, 10, 4]);
});

test("solar panels need open sky", () => {
  const g = new World(4), p = g.addPlayer("a", "Ann", "sparky"); g.scrap = 500; const [, x, y, w, h] = g.places[0], cx = x + (w >> 1), cy = y + (h >> 1);
  g.setTerr(0, cy * W + cx, 0); put(g, p, 0, cx, cy + 1); assert.equal(g.canPlace(p, "solar", cx, cy), "Needs open sky"); assert.equal(g.canPlace(p, "mine", cx, cy), null);
});

test("robots tear through an undefended shelter and end the game", () => {
  const [g] = solo(); for (const p of g.players.values()) p.away = true;
  for (let a = -5; a <= 5; a++) for (const [x, y] of [[a, -5], [a, 5], [5, a], [-5, a]]) if (!g.grid[0][(MID + y) * W + MID + x]) wall(g, 0, MID + x, MID + y);
  g.wave = 3; g.timer = 0.01;
  for (let i = 0; i < 20 * 600 && g.phase !== "over"; i++) g.step(0.05);
  assert.equal(g.phase, "over"); assert.ok(g.wrecked > 0); assert.ok(g.results().wave >= 4);
});

test("later waves are harder", () => {
  const cost = (n) => { const [g] = solo(); g.wave = n - 1; g.event = null; g.startWave(); return g.queue.length; };
  assert.ok(cost(3) < cost(6) && cost(6) < cost(9));
});

test("deltas rebuild the same world the server has", async () => {
  globalThis.performance ??= { now: Date.now };
  const { View } = await import("../src/client/view.js");
  const g = new World(9); for (let i = 0; i < 6; i++) g.addPlayer("b" + i, "B" + i, ROLE_IDS[i], true);
  g.begin(); g.delta(); const v = new View(); v.full(JSON.parse(JSON.stringify(g.full())));
  for (let i = 0; i < 20 * 330; i++) { g.step(0.05); if (i % 2) v.delta(JSON.parse(JSON.stringify(g.delta())), new Map()); }
  v.delta(JSON.parse(JSON.stringify(g.delta())), new Map());
  for (const l of [0, 1]) { assert.deepEqual([...v.terr[l]], [...g.terr[l]]); assert.deepEqual([...v.grid[l]], [...g.grid[l]]); assert.deepEqual([...v.over[l]], [...g.over[l]]); }
  assert.equal(v.animals.size, g.animals.size);
  assert.equal(v.structs.size, g.structs.size); assert.equal(v.robots.size, g.robots.size);
});

const conn = () => ({ out: [], closed: null, send(s) { this.out.push(JSON.parse(s)); }, close(r) { this.closed = r; }, last(k) { return this.out.findLast((m) => m.k === k); } });
const join = (r, n, role = "builder") => { const c = conn(); r.open(c); r.message(c, JSON.stringify(["hi", "token-000" + n, "P" + n, role])); return c; };

test("sixteen seats, then a queue, and late arrivals replace helper bots", () => {
  let now = 0; const r = new Room("TEST", 1, () => now);
  const a = join(r, 0); r.message(a, '["crew",16]'); r.message(a, '["start"]');
  assert.equal(r.world.players.size, 16);
  const all = [a]; for (let i = 1; i < 16; i++) all.push(join(r, i));
  assert.equal(r.world.players.size, 16); assert.ok([...r.world.players.values()].every((p) => !p.bot));
  const w = join(r, 99); assert.equal(w.last("room").you, null); assert.ok(w.last("full"), "watchers can see the game");
  r.close(all[5]); now += 46000; r.tick(0.05); r.tick(0.05);
  assert.ok(w.last("room").you, "watcher got the free seat"); assert.equal(r.world.players.size, 16);
});

test("only the host starts and kicks, hosting moves on, and dropped players get their seat back", () => {
  let now = 0; const r = new Room("TEST", 1, () => now);
  const a = join(r, 1), b = join(r, 2);
  r.message(b, '["start"]'); assert.equal(r.state, "lobby");
  r.message(a, '["start"]'); assert.equal(r.state, "play");
  const id = a.last("room").you; r.close(a); assert.equal(r.host, b.last("room").you);
  const a2 = join(r, 1); assert.equal(a2.last("room").you, id); assert.equal(r.world.players.get(id).away, false);
  r.message(b, JSON.stringify(["kick", id])); assert.equal(a2.closed, "removed");
  const a3 = join(r, 1); assert.equal(a3.closed, "removed", "kicked players stay out");
});

test("names are cleaned and floods are dropped", () => {
  assert.equal(cleanName("  <b>Hi</b>\u202e there friend of mine "), "bHib there fri");
  const r = new Room("TEST", 1, () => 0), a = join(r, 1); r.message(a, '["start"]');
  const p = r.world.players.get(a.last("room").you); let n = 0; const cmd = r.world.command; r.world.command = (...x) => { n++; cmd.apply(r.world, x); };
  for (let i = 0; i < 1000; i++) r.message(a, '["r"]'); assert.ok(n < 100); assert.ok(p);
});

const aim = (g, p, x, y, flags = 0) => g.command(p, ["i", p.x, p.y, x, y, flags]);

test("hunting: shoot a deer, butcher it, hand the meat over, cook it below", () => {
  const [g, p] = solo("medic"); g.herd = 1e9;
  put(g, p, 0, MID, MID - 7);
  const deer = g.addAnimal("deer", p.x + 90, p.y);
  let n = 0; while (!deer.dead && n++ < 200) { aim(g, p, deer.x, deer.y, 1); g.step(0.05); }
  assert.ok(deer.dead, "deer went down");
  p.x = p.inp.x = deer.x - 20; p.y = p.inp.y = deer.y; aim(g, p, deer.x, deer.y, 2); run(g, 2);
  assert.equal(p.meat, 3); assert.equal(g.animals.size, 0);
  put(g, p, 0, MID, MID - 2); aim(g, p, p.x, p.y); run(g, 0.1);
  assert.equal(p.meat, 0); assert.equal(g.meat, 3, "reaching The Hatch hands it over"); assert.equal(g.delta().mt, 3);
  const cook = g.addPlayer("b", "Bo", "digger"), stove = wall(g, 1, MID - 4, MID - 4, "stove"), food = g.food;
  put(g, cook, 1, MID - 4, MID - 3); aim(g, cook, stove.x, stove.y, 2); run(g, 7);
  assert.equal(g.meat, 0); assert.equal(g.food, food + 12, "someone else can cook it");
});

test("each layer has its own builds", () => {
  const [g, p] = solo(), no = (k, l) => { put(g, p, l, MID, MID - 3); g.terr[l][(MID - 4) * W + MID] = 0; return g.canPlace(p, k, MID, MID - 4); };
  for (const k of ["gate", "tower", "tesla", "solar"]) { assert.equal(no(k, 0), null); assert.equal(no(k, 1), "Surface only"); }
  for (const k of ["garden", "gen", "stove", "medbay", "shop"]) { assert.equal(no(k, 1), null); assert.equal(no(k, 0), "Underground only"); }
  for (const k of ["wall", "turret", "mine"]) for (const l of [0, 1]) assert.equal(no(k, l), null);
});

test("wave 2 opens one small breach, and sealing it cuts off the rest", () => {
  for (const seal of [false, true]) for (let seed = 1; seed < 9; seed++) {
    const g = new World(seed); for (let i = 0; i < 6; i++) g.addPlayer("p" + i, "P", "builder"); g.food = 99; g.main.max = g.main.hp = 1e9;
    g.wave = 1; g.startWave(); const total = g.queue.length, below = new Set();
    const holes = () => [...g.structs.values()].filter((s) => s.k === "breach");
    for (let i = 0; i < 15 * 20; i++) { g.step(0.05); for (const e of g.robots.values()) if (e.l === 1) below.add(e.id); if (seal && holes().length) g.removeStruct(holes()[0]); }
    assert.ok(total > 10); assert.equal(holes().length, seal ? 0 : 1); assert.ok(seal ? below.size === 1 : below.size >= 4, `${below.size} got in`);
  }
});

test("a crew meal takes enough cooked meat, lasts one wave, and garden food doesn't count", () => {
  const [g, p] = solo("medic"); for (let i = 0; i < 5; i++) g.addPlayer("q" + i, "Q", "medic");
  assert.equal(g.mealNeed, 3); const plain = g.power(p), hit = () => { p.hp = 100; p.hurt = 0; g.hurtPlayer(p, 10); return 100 - p.hp; }, sore = hit();
  g.food = 500; g.startWave(); assert.ok(!g.feast, "food alone is not a meal"); g.endWave();
  const s = wall(g, 1, MID, MID - 4, "stove"); put(g, p, 1, MID, MID - 3); g.meat = 4; g.timer = 99; aim(g, p, s.x, s.y, 2);
  while (g.stew < 2) g.step(0.05); assert.deepEqual(g.delta().ml, [2, 3, 0, 0]); run(g, 5); assert.equal(g.stew, 4);
  g.startWave(); assert.ok(g.feast); assert.equal(g.stew, 1, "the spare one counts toward the next");
  assert.ok(Math.abs(g.power(p) / plain - 1.2) < 1e-9); assert.ok(Math.abs(hit() / sore - 0.85) < 1e-9);
  g.endWave(); assert.equal(g.power(p), plain);
});

test("nobody playing alone gets the early breach", () => {
  const [g] = solo(); g.main.max = g.main.hp = 1e9; g.wave = 1; g.startWave(); run(g, 20);
  assert.ok(![...g.structs.values()].some((s) => s.k === "breach"));
});

test("a farmer's harvest matches a deer", () => {
  for (const [role, food] of [["farmer", 12], ["medic", 6]]) {
    const [g, p] = solo(role), s = wall(g, 1, MID, MID - 4, "garden"); s.grow = 1; put(g, p, 1, MID, MID - 3); aim(g, p, s.x, s.y, 2);
    const was = g.food; g.step(0.05); assert.equal(g.food, was + food);
  }
});

test("helper bots hand meat over and cook it", () => {
  for (const roles of [["gunner", "farmer"], ["gunner", "sparky", "builder"], ["gunner", "farmer", "cook"]]) {
    const g = new World(9); roles.forEach((r, i) => g.addPlayer("b" + i, r, r, true)); g.begin(); g.scrap = 400;
    let handed = 0, cooked = 0, last = 0;
    for (let i = 0; i < 170 * 20; i++) { g.step(0.05); if (g.meat > last) handed += g.meat - last; if (g.meat < last) cooked += last - g.meat; last = g.meat; }
    assert.ok(handed > 0, roles + " handed meat over"); assert.ok(cooked > 0, roles + " cooked it");
  }
});

test("jumping clears walls, and you can stand on them", () => {
  const [g, p] = solo(); put(g, p, 0, MID, MID - 4);
  for (let x = MID - 6; x <= MID + 6; x++) wall(g, 0, x, MID - 6);
  p.inp.y = mid(MID - 9); run(g, 2); assert.ok(p.y > mid(MID - 6), "walking is blocked");
  g.command(p, ["j"]); run(g, 1.2); assert.ok(p.y < mid(MID - 6) - T / 2, "jumping is not");
  p.y = p.inp.y = mid(MID - 7) + 4; g.command(p, ["j"]); p.inp.y = mid(MID - 6); run(g, 1.5);
  assert.ok(Math.abs(p.y - mid(MID - 6)) < 2, "landed on top"); p.inp.x += 60; run(g, 1); assert.ok(p.x > mid(MID) + 50, "can walk along it");
  put(g, p, 0, MID, MID - 3); p.jumped = 0; g.command(p, ["j"]); p.inp.y = mid(MID); run(g, 1); assert.ok(p.y < mid(MID - 1), "nobody jumps onto The Hatch");
});

test("turrets and coils mount on walls and towers, rotate, and fall with them", () => {
  const [g, p] = solo("sparky"); put(g, p, 0, MID, MID - 4); g.scrap = 900;
  const w = wall(g, 0, MID, MID - 5), t = wall(g, 0, MID + 1, MID - 5, "tower"), i = (MID - 5) * W + MID;
  g.command(p, ["b", "turret", MID, MID - 5, 3]); g.command(p, ["b", "tesla", MID + 1, MID - 5]);
  const a = g.structs.get(g.over[0][i]), b = g.structs.get(g.over[0][i + 1]);
  assert.ok(a?.k === "turret" && a.rot === 3 && b?.k === "tesla"); assert.equal(g.structs.get(g.grid[0][i]), w, "wall is still there");
  g.command(p, ["b", "turret", MID, MID - 5]); assert.equal(g.over[0][i], a.id, "only one per wall");
  g.command(p, ["o", MID, MID - 5]); assert.equal(a.rot, 0);
  aim(g, p, a.x, a.y, 2); run(g, 6); assert.equal(a.done, 1, "it can be built up there");
  g.command(p, ["b", "steel", MID, MID - 5]); aim(g, p, w.x, w.y, 2); run(g, 3); assert.equal(w.k, "steel"); assert.equal(g.structs.get(g.over[0][i]), a, "upgrading the wall keeps the turret");
  g.hurtStruct(t, 1e6, 0); assert.ok(b.ruin && t.ruin);
  g.command(p, ["x", MID, MID - 5]); assert.equal(g.over[0][i], 0, "dismantle takes the top one first"); assert.ok(g.grid[0][i]);
});

test("steel only comes from upgrading a finished barricade, which stands meanwhile", () => {
  const [g, p] = solo(); put(g, p, 0, MID, MID - 4); const i = (MID - 5) * W + MID, steel = () => g.command(p, ["b", "steel", MID, MID - 5]);
  g.terr[0][i] = 0; steel(); assert.equal(g.grid[0][i], 0, "not on open ground"); assert.equal(g.scrap, 500);
  g.command(p, ["b", "wall", MID, MID - 5]); const s = g.structs.get(g.grid[0][i]), left = g.scrap;
  steel(); assert.equal(s.up, 0, "not on a blueprint"); aim(g, p, s.x, s.y, 2); run(g, 1); assert.equal(s.done, 1); aim(g, p, s.x, s.y, 0);
  steel(); steel(); assert.equal(g.scrap, left - BUILD.steel.cost, "paid once"); assert.ok(s.up && s.k === "wall" && s.done === 1 && s.hp === s.max, "barricade still stands");
  aim(g, p, s.x, s.y, 2); run(g, 2); assert.ok(s.k === "steel" && !s.up && s.hp === BUILD.steel.hp && g.grid[0][i] === s.id);
  aim(g, p, s.x, s.y, 0); const t = wall(g, 0, MID + 1, MID - 5); g.command(p, ["b", "steel", MID + 1, MID - 5]); g.hurtStruct(t, 1e6, 0); assert.ok(t.ruin && !t.up && t.k === "wall");
});

test("holding E upgrades a barricade, one per press, never by accident", () => {
  const [g, p] = solo(); put(g, p, 0, MID, MID - 4); run(g, 0.1); const cost = BUILD.steel.cost;
  const s = wall(g, 0, MID, MID - 5), t = wall(g, 0, MID + 1, MID - 5), hold = (o, on = 2) => aim(g, p, o.x, o.y, on);
  hold(s); run(g, 0.2); hold(s, 0); run(g, 0.1); assert.equal(g.scrap, 500, "a tap is free");
  hold(s); run(g, 3); assert.equal(s.k, "steel"); assert.equal(g.scrap, 500 - cost);
  hold(t); run(g, 2); assert.equal(t.k, "wall", "same press does not buy another"); assert.equal(t.up, 0);
  t.hp = 60; hold(t, 0); run(g, 0.1); hold(t); run(g, 3); assert.ok(t.hp === t.max && t.k === "wall", "repairing does not roll into an upgrade");
  hold(t, 0); run(g, 0.1); g.scrap = 5; hold(t); run(g, 1); assert.ok(!t.up && g.scrap === 5, "needs the scrap");
  g.scrap = 100; hold(t, 0); run(g, 0.1); hold(t); run(g, 3); assert.equal(t.k, "steel");
});

test("a turret sees further the way it faces", () => {
  const shoots = (rot) => { const [g] = solo(); g.phase = "wave"; g.timer = 0; const s = g.addStruct("turret", 0, MID + 6, MID, true, null, rot); wall(g, 1, MID - 3, MID - 3, "gen"); const e = g.spawnRobot("brute", 0, s.x + T * 8, s.y); for (let i = 0; i < 20; i++) { e.x = s.x + T * 8; e.y = s.y; g.step(0.05); } return e.hp < e.max; };
  assert.equal(shoots(0), true); assert.equal(shoots(2), false);
});

test("guns cannot be made, and each one hurts", () => {
  const [g, p] = solo(); put(g, p, 0, MID, MID - 3); g.scrap = 2000; assert.equal(BUILD.rack, undefined);
  for (const k of [...Object.keys(WEAPONS), "__proto__"]) { g.command(p, ["g", k]); g.command(p, ["k", k]); } assert.deepEqual([...p.own], ["rifle"]); assert.equal(g.scrap, 2000);
  g.command(p, ["w", "rocket"]); assert.equal(p.gun, "rifle", "cannot hold what you do not own");
  for (const k of Object.keys(WEAPONS)) {
    g.arm(p, k);
    assert.equal(p.gun, k); p.cd = 0;
    const far = WEAPONS[k].melee ? 50 : 110, e = g.spawnRobot("brute", 0, p.x, p.y - far); e.still = 99; let n = 0;
    while (e.hp === e.max && n++ < 40) { e.x = p.x; e.y = p.y - far; aim(g, p, e.x, e.y, 1); g.step(0.05); }
    assert.ok(e.hp < e.max, k + " does damage"); g.robots.delete(e.id);
  }
});

const hold = (g, p, o, t = 0.2) => { p.l = o.l; p.x = p.inp.x = o.x + 20; p.y = p.inp.y = o.y; aim(g, p, o.x, o.y, 2); run(g, t); aim(g, p, o.x, o.y, 0); };

test("better guns are scattered near the shelter and inside the town, about one each", () => {
  for (const map of MAP_IDS) for (const [n, want] of [[1, 4], [6, 6], [16, 16]]) for (let seed = 0; seed < 12; seed++) {
    const g = new World(seed, map), at = `${map} ${n} ${seed}`; for (let k = 0; k < n; k++) g.addPlayer("p" + k, "P", "medic");
    g.begin(); assert.equal(g.strays.length, want, at); assert.ok(g.strays.every((o) => o.k !== "pistol"), "everybody has a pistol already");
    const open = reachable(g), home = (o) => g.places.find(([, x, y, w, h]) => o.i % W > x && o.i % W < x + w - 1 && o.i / W >= y + 1 && o.i / W < y + h - 1);
    const town = g.strays.slice(0, want / 2), near = g.strays.slice(want / 2);
    assert.ok(town.every((o) => o.l === 0 && home(o) && open.has(o.i) && LOOT.town.includes(o.k)), at + " in buildings you can walk into"); assert.equal(new Set(town.map(home)).size, town.length, at + " one to a building");
    for (const l of [0, 1]) assert.equal(near.filter((o) => o.l === l).length, l ? Math.floor(want / 4) : Math.ceil(want / 4), at);
    for (const o of near) { const d = Math.hypot(o.x - mid(MID), o.y - mid(MID)) / T; assert.ok(d > 6 && d < 16); assert.equal(g.terr[o.l][o.i], o.l, "open ground up top, plain dirt below"); assert.ok(LOOT.near.includes(o.k)); }
    assert.equal(new Set(g.strays.map((o) => o.l * 1e6 + o.i)).size, want, at + " one to a tile");
  }
});

test("a second gun goes in your hand and the first on your back, even before the first wave", () => {
  const g = new World(4), p = g.addPlayer("a", "Ann", "builder"); g.begin();
  const up = g.strays.filter((o) => o.l === 0), low = g.strays.find((o) => o.l === 1);
  hold(g, p, up[0]); assert.equal(p.gun, up[0].k, "it goes in your hand"); assert.deepEqual([...p.own], ["pistol", up[0].k], "and the pistol on your back"); assert.equal(g.strays.length, 3, "nothing is left behind");
  g.wave = 0; const q = g.addPlayer("b", "Bo", "medic");
  hold(g, q, low, 0.3); assert.equal(q.gun, "pistol", "still under the dirt"); hold(g, q, low, 1.5); assert.equal(q.gun, low.k);
});

test("everybody starts with a loaded pistol, bots and latecomers too", () => {
  const g = new World(4), p = g.addPlayer("a", "Ann", "builder"), bot = g.addPlayer("b", "Bo", "medic", true); g.begin(); g.animals.clear(); g.wave = 3;
  for (const q of [p, bot, g.addPlayer("c", "Cy", "cook")]) { assert.equal(q.gun, "pistol"); assert.deepEqual([...q.own], ["pistol"]); assert.equal(g.clip(q), WEAPONS.pistol.mag); }
  put(g, p, 0, MID, MID - 12); const hit = (far) => { const e = g.spawnRobot("brute", 0, p.x, p.y - far); e.still = 99; p.cd = 0; aim(g, p, e.x, e.y, 1); g.step(0.05); aim(g, p, e.x, e.y, 0); const n = e.max - e.hp; g.robots.delete(e.id); return n; };
  assert.ok(hit(110) > 0); assert.equal(g.clip(p), WEAPONS.pistol.mag - 1);
  // Out of ammo altogether, only fists are left, and they reach what is close.
  p.mag.pistol = 0; p.load = 0; g.ammo = 0; assert.ok(hit(40) > 0); assert.equal(hit(110), 0);
});

test("a helper bot with no ammo left goes in by hand, and shoots again once there is some", () => {
  const [g] = solo(), b = g.addPlayer("z", "Dot", "gunner", true); put(g, b, 0, MID + 6, MID); g.phase = "wave"; g.queue = [{ k: "scuttler", at: 1e9 }]; g.scrap = 0; g.ammo = 0; b.mag.pistol = 0; b.nade = 0; b.rest = 1e9; // no ammo drum either
  const e = g.spawnRobot("brute", 0, b.x + T * 4, b.y); e.still = 1e9; e.stun = 1e9; e.hp = e.max = 1e5; run(g, 4); const by = e.max - e.hp; assert.ok(by > 0, "it lands punches"); assert.equal(g.clip(b), 0);
  g.ammo = 12; run(g, 2); assert.ok(g.ammo < 12, "it reloaded"); assert.ok(e.max - e.hp > by);
});

test("bandages and grenades are made at the hatch or a workshop", () => {
  const [g, p] = solo(); g.scrap = 500; p.nade = p.band = 0;
  put(g, p, 0, MID, MID - 12); g.command(p, ["g", "nade"]); g.command(p, ["g", "band"]); assert.equal(p.nade + p.band, 0, "too far away");
  put(g, p, 0, MID, MID - 3); g.command(p, ["g", "nade"]); g.command(p, ["g", "band"]); assert.equal(p.nade, 1); assert.equal(p.band, 1); assert.equal(g.scrap, 500 - GEAR.nade.cost - GEAR.band.cost);
  const s = g.addStruct("shop", 1, MID + 10, MID, true); for (let x = 8; x < 12; x++) g.terr[1][MID * W + MID + x] = 0; put(g, p, 1, MID + 9, MID); assert.ok(s); g.command(p, ["g", "nade"]); assert.equal(p.nade, 2);
  p.nade = GEAR.nade.max; g.command(p, ["g", "nade"]); assert.equal(p.nade, GEAR.nade.max);
});

test("found guns go to whoever dug them up, spares and bot finds are left for the crew", () => {
  const [g, p] = solo(), b = g.addPlayer("z", "Dot", "digger", true); g.rand = () => 0; p.own = new Set(["pistol"]); p.gun = "pistol";
  g.find(p, 8); assert.equal(p.gun, "rifle"); assert.equal(g.strays.length, 0); g.find(p, 8); assert.equal(g.strays.length, 1, "hands full, so it stays on the ground");
  g.find(b, 5); assert.equal(g.strays.length, 2); assert.equal(b.own.size, 1);
  g.find(p, 1); g.rand = () => 0.99; g.find(p, 8); assert.equal(g.strays.length, 2); assert.ok(FINDS[8].odds < 0.99);
});

test("a supply drop always has guns, one for every four people, heavier in later waves", () => {
  for (const [n, want] of [[1, 1], [4, 1], [5, 2], [16, 4]]) for (let seed = 0; seed < 10; seed++) {
    const g = new World(seed); let p; for (let k = 0; k < n; k++) p = g.addPlayer("p" + k, "P", "medic"); g.wave = 3; g.find(p, 9, (MID - 12) * W + MID);
    const got = [...g.strays.map((o) => o.k), p.gun]; assert.equal(got.length, want); assert.equal(new Set(got).size, want, "all different"); assert.ok(!got.includes("pistol"));
    assert.equal(new Set(g.strays.map((o) => o.i)).size, want - 1, "side by side, not in a pile"); assert.ok(g.strays.every((o) => !g.terr[0][o.i]), "none inside something solid");
  }
  const heavy = (wave) => { const g = new World(1), p = g.addPlayer("a", "A", "medic"); let c = 0; for (let k = 0; k < 400; k++) { p.own = new Set(["pistol"]); g.wave = wave; g.find(p, 9); if (GUN_POOLS.heavy.includes(p.gun)) c++; } return c / 400; };
  const early = heavy(1), late = heavy(9); assert.ok(early > 0.05 && early < 0.28, "" + early); assert.ok(late > 0.5 && late < 0.75, "" + late);
});

test("guns left lying about never pile up without end, and old pistols go first", () => {
  const [g] = solo(); g.dropGun("rifle", 0, 5); g.dropGun("pistol", 0, 6); for (let k = 0; k < LOOT.max; k++) g.dropGun("smg", 0, 200 + k);
  assert.equal(g.strays.length, LOOT.max); assert.ok(!g.strays.some((o) => o.k === "pistol"));
});

test("a gun at your feet swaps before you chop the tree beside it, unless you point at the tree", () => {
  for (const block of ["tree", "wall"]) for (const [up, ax, ay, want] of [[20, 4, -49, "swap"], [28, 4, -49, "swap"], [20, 0, 0, "swap"], [0, 0, 0, "swap"], [20, -T, 0, block], [0, -T, 0, block]]) {
    const [g, p] = solo(); g.wave = 1; const cx = MID + 1, cy = MID - 9, i = cy * W + cx;
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) g.terr[0][i + y * W + x] = 0;
    if (block === "tree") g.terr[0][i - 1] = 6; else wall(g, 0, cx - 1, cy);
    g.arm(p, "pistol"); g.strays = []; g.dropGun("smg", 0, i); const o = g.strays[0];
    p.l = 0; p.x = o.x; p.y = o.y - up; p.fresh = true; p.inp.ax = o.x + ax; p.inp.ay = o.y + ay;
    const w = g.findWork(p); assert.equal(w.swap ? "swap" : w.s ? "wall" : "tree", want, `${block}, ${up} above the gun, aiming ${ax},${ay}`);
  }
});

test("you carry two guns, and a third swaps with the one in your hand", () => {
  const [g, p] = solo(); g.wave = 1; g.scrap = 500; put(g, p, 0, MID, MID - 9); const i = (MID - 9) * W + MID + 1; g.terr[0][i] = 0;
  g.arm(p, "pistol"); g.dropGun("smg", 0, i); const o = g.strays[0]; p.x = p.inp.x = o.x - 20; p.y = p.inp.y = o.y;
  run(g, 0.1); aim(g, p, o.x, o.y, 2); run(g, 2); assert.deepEqual([...p.own].sort(), ["rifle", "smg"]); assert.equal(p.gun, "smg"); assert.deepEqual(g.strays.map((s) => s.k), ["pistol"], "holding E swaps only once");
  aim(g, p, o.x, o.y, 0); run(g, 0.1); g.command(p, ["w", "rifle"]); aim(g, p, o.x, o.y, 2); run(g, 0.2); assert.deepEqual([...p.own].sort(), ["pistol", "smg"], "swaps whichever is in your hand"); assert.deepEqual(g.strays.map((s) => s.k), ["rifle"]);
  g.rand = () => 0; g.find(p, 9); assert.equal(p.own.size, 2); assert.equal(g.strays.length, 2, "a found gun is left for the crew");
  const n = g.strays.length; g.loot({ k: "boss", l: 0, x: 0, y: 0 }); assert.equal(p.own.size, 2); assert.equal(g.strays.length, n + 1, "boss loot lands at your feet");
});

test("helper bots leave guns for people first, then pick up what is left near the shelter", () => {
  const g = new World(4), p = g.addPlayer("a", "Ann", "builder"), bots = []; for (let k = 0; k < 5; k++) bots.push(g.addPlayer("b" + k, "B" + k, ROLE_IDS[k], true));
  g.begin(); const had = [...g.strays], town = had.slice(0, 3); run(g, 110); assert.ok(had.every((o) => g.strays.includes(o)), "the first choice is yours"); assert.equal(p.gun, "pistol");
  g.phase = "rest"; g.wave = 1; g.timer = 300; g.robots.clear(); g.queue = []; g.main.hp = g.main.max; for (const b of bots) { b.down = 0; b.hp = b.max; } run(g, 90);
  assert.ok(bots.some((b) => b.own.size === 2), "now they help themselves"); assert.ok(town.every((o) => g.strays.includes(o)), "but the town stays yours");
  // Something just dropped waits for a person a little longer.
  const b = bots[0]; b.own = new Set(["pistol"]); g.dropGun("sniper", 0, (MID - 9) * W + MID); const o = g.strays.at(-1); assert.ok(!g.canLoot(b, o)); g.t += LOOT.wait + 1; assert.ok(g.canLoot(b, o)); assert.ok(g.canLoot({ ...p, own: new Set(["pistol"]) }, o));
});

test("grenades hurt groups and bandages heal you or a friend", () => {
  const [g, p] = solo(); put(g, p, 0, MID, MID - 6); p.inp.fire = false;
  const es = [0, 1, 2].map((k) => { const e = g.spawnRobot("scuttler", 0, p.x + 140 + k * 14, p.y); e.still = 99; return e; });
  aim(g, p, p.x + 150, p.y); g.command(p, ["n"]); assert.equal(p.nade, 1); run(g, 1); assert.ok(es.every((e) => e.hp <= 0));
  const q = g.addPlayer("b", "Bo", "gunner"); put(g, q, 0, MID + 1, MID - 6); p.hp = 20; q.hp = 20;
  aim(g, p, p.x, p.y - 200); g.command(p, ["h"]); run(g, 3); assert.ok(p.hp >= 70 && q.hp < 60, "heals yourself");
  aim(g, p, q.x, q.y); g.command(p, ["h"]); run(g, 3); assert.ok(q.hp >= 70, "heals who you point at"); assert.equal(p.band, 0);
});

test("every boss attacks, can be beaten and pays the crew", () => {
  for (const k of BOSSES) {
    const [g, p] = solo(); put(g, p, 0, MID, MID - 4); g.phase = "wave"; g.queue = [{ k: "scuttler", at: 1e9 }];
    const e = g.spawnRobot(k, 0, mid(MID), mid(MID - 12)); let hurt = false, seen = 0;
    for (let i = 0; i < 20 * 60 && g.phase !== "over"; i++) { const d = g.delta(); if (d.F?.some((f) => ["bul", "lob", "warn", "burst", "hit", "ow"].includes(f[0]))) seen++; g.step(0.05); assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y)); if (g.main.hp < g.main.max || p.hp < 100) hurt = true; }
    assert.ok(hurt && seen > 5, k + " is dangerous");
    const own = p.own.size, max = p.max; for (let i = 0; i < 80 && e.hp > 0; i++) g.hurtRobot(e, 1e4);
    assert.ok(![...g.robots.values()].some((o) => o === e || o.of === e), k + " leaves nothing behind"); assert.equal(p.own.size, own + 1); assert.equal(p.max, max + 10);
    assert.ok(BOTS[k].name);
  }
});

test("everybody sees the look you picked, and nonsense gets a valid one", () => {
  const r = new Room("TEST", 1, () => 0), hi = (n, look) => { const c = conn(); r.open(c); r.message(c, JSON.stringify(["hi", "token-000" + n, "P" + n, "medic", look])); return c; };
  const mine = [5, 1, 3, 7, 5, 0], a = hi(1, mine), b = hi(2, [99, -1, "x"]), c = hi(3);
  const seen = (from, who) => from.last("room").crew.find((x) => x.id === who.last("room").you).look;
  assert.deepEqual(seen(b, a), mine); for (const x of [b, c]) assert.ok(cleanLook(seen(a, x)));
  r.message(a, '["start"]'); r.close(a); const a2 = hi(1, [0, 0, 0, 0, 0, 0]); assert.deepEqual(seen(b, a2), [0, 0, 0, 0, 0, 0], "coming back with a new look updates it");
  r.message(b, '["look",[1,2,3,4,5,1]]'); assert.deepEqual(seen(a2, b), [1, 2, 3, 4, 5, 1], "you can change after joining");
  r.message(b, '["look",[99,0,0,0,0,0]]'); r.message(b, '["look"]'); assert.deepEqual(seen(a2, b), [1, 2, 3, 4, 5, 1], "nonsense changes nothing");
  const full = new Room("FULL", 1, () => 0), all = Array.from({ length: 17 }, (_, n) => { const x = conn(); full.open(x); full.message(x, JSON.stringify(["hi", "token-10" + (100 + n), "P" + n, "medic", mine])); return x; }), last = all[16];
  assert.equal(last.last("room").you, null); full.message(last, '["look",[1,1,1,1,1,1]]'); full.message(last, '["role","digger"]'); full.message(all[0], JSON.stringify(["kick", all[5].last("room").you]));
  const got = last.last("room").crew.find((x) => x.id === last.last("room").you); assert.deepEqual([got.look, got.role], [[1, 1, 1, 1, 1, 1], "digger"], "changes made while waiting for a seat stick");
  assert.equal(cleanLook([0, 0, 0, 0, 0, 6]), null); assert.equal(cleanLook([0.5, 0, 0, 0, 0, 0]), null);
  assert.deepEqual(lookFor("Rusty"), lookFor("Rusty")); assert.ok(new Set(["Rusty", "Dot", "Gizmo", "Hank", "Olive"].map((n) => lookFor(n).join())).size === 5);
});

test("the lobby shows exactly the helper bots that will join", () => {
  const r = new Room("TEST", 1, () => 0), a = join(r, 1, "digger"); join(r, 2, "medic"); r.message(a, '["crew",9]');
  const said = a.last("room").helpers; assert.equal(said.length, 7);
  r.message(a, '["start"]'); assert.deepEqual([...r.world.players.values()].filter((p) => p.bot).map((p) => ({ name: p.name, role: p.role })), said);
  assert.equal(a.last("room").helpers, undefined);
  const s = new Room("TEST", 1, () => 0), b = join(s, 1); s.message(b, '["crew",0]'); assert.deepEqual(b.last("room").helpers, []);
});

test("changing job in the lobby only swaps the helper bot whose job you took", () => {
  const r = new Room("TEST", 1, () => 0), a = join(r, 1, "builder"), bots = () => a.last("room").helpers, moved = (x, y) => y.filter((h) => x.find((o) => o.name === h.name)?.role !== h.role);
  let was = bots(); assert.equal(was.length, 5);
  for (const role of ["gunner", "farmer", "medic", "armorer", "builder", "digger", "sparky"]) {
    r.message(a, JSON.stringify(["role", role])); const now = bots();
    assert.deepEqual(now.map((h) => h.name), was.map((h) => h.name)); assert.ok(moved(was, now).length <= 1, role);
    assert.ok(!now.some((h) => h.role === role), "no bot doubles up on " + role); assert.equal(new Set(now.map((h) => h.role)).size, 5); was = now;
  }
  // Somebody joining takes one bot's place and leaves the others alone.
  const b = join(r, 2, "gunner"), now = bots(); assert.equal(now.length, 4); assert.ok(moved(was, now).length <= 1);
  // A person can use a bot's name. That bot gets another.
  r.message(b, JSON.stringify(["name", now[0].name])); assert.equal(bots().length, 4); assert.ok(!bots().some((h) => h.name === now[0].name));
});

test("typed chat reaches everyone, cleaned up and rate limited", () => {
  let now = 0; const r = new Room("TEST", 1, () => now), a = join(r, 1), b = join(r, 2);
  const say = (c, text) => r.message(c, JSON.stringify(["say", text]));
  say(a, "too early"); assert.ok(!b.last("chat"), "nothing before the game starts");
  r.message(a, '["start"]');
  say(a, "  hi\n\u202Ethere  <b>\u{1F600} "); assert.equal(b.last("chat").text, "hi there <b>\u{1F600}"); assert.equal(b.last("chat").id, a.last("room").you);
  let heard = 0; const send = b.send; b.send = (s) => { if (JSON.parse(s).k === "chat") heard++; send.call(b, s); };
  for (const bad of ["", "   ", 7, null, ["x"], {}]) say(a, bad);
  assert.equal(heard, 0);
  for (let n = 0; n < 20; n++) say(a, "spam"); assert.equal(heard, 4, "five in a burst, one already used");
  now += 1000; say(a, "ok"); assert.equal(heard, 5);
  assert.equal([...cleanChat("\u{1F600}".repeat(500))].length, 120);
});

test("pings reach the whole crew on the sender's level, and only sane ones get through", () => {
  let now = 0; const r = new Room("TEST", 1, () => now), a = join(r, 1), b = join(r, 2);
  const ping = (...m) => r.message(a, JSON.stringify(["ping", ...m]));
  ping("look", 10, 10); assert.ok(!b.last("ping"), "nothing before the game starts");
  r.message(a, '["start"]'); const p = r.world.players.get(a.last("room").you); p.l = 1;
  let heard = 0; const send = b.send; b.send = (s) => { if (JSON.parse(s).k === "ping") heard++; send.call(b, s); };
  for (const bad of [["nope", 1, 1], ["constructor", 1, 1], [null, 1, 1], [["look"], 1, 1], ["look", -1, 1], ["look", 1, 1e9], ["look", "1", 1], ["look", null, 1], ["look"]]) ping(...bad);
  assert.equal(heard, 0);
  ping("robots", 100.4, 200.6); const m = b.last("ping"); assert.deepEqual([m.kind, m.l, m.x, m.y, m.id], ["robots", 1, 100, 201, p.id]);
  for (let n = 0; n < 20; n++) ping("look", 5, 5); assert.equal(heard, 3, "three quick ones");
  now += 1000; ping("look", 5, 5); assert.equal(heard, 4);
});

test("the lobby shows who is still reading the overview", () => {
  const r = new Room("TEST", 1), a = join(r, 1), b = join(r, 2), id = b.last("room").you, reading = () => !!a.last("room").crew.find((c) => c.id === id).tour;
  assert.ok(!reading()); r.message(b, '["tour",1]'); assert.ok(reading()); r.message(b, '["tour",0]'); assert.ok(!reading());
});

test("first steps cover every job, and always say something", async () => {
  const { stepsFor, NAMES, help, CARDS } = await import("../src/client/guide.js"), g = new World(4, "field"), me = g.addPlayer("a", "Ann", "builder"); g.begin();
  for (const role of ROLE_IDS) for (const touch of [false, true]) {
    assert.deepEqual([...stepsFor(role)].sort(), Object.keys(NAMES).sort());
    for (const c of CARDS) assert.ok(c.text(touch, role).length > 40 && !/undefined|NaN/.test(c.text(touch, role)), c.title);
    for (const l of [0, 1]) for (const k of stepsFor(role)) { const V = { main: g.main, strays: g.strays || [], structs: g.structs, terr: g.terr }, h = help(k, V, { x: me.x, y: me.y, l, role }, touch, () => true); assert.ok(h.text && !/undefined|NaN/.test(h.text), `${role} ${k}`); if (h.at) assert.ok(Number.isFinite(h.at.x + h.at.y)); if (touch) assert.ok(!/Press|WASD/.test(h.text), h.text); }
  }
});

test("guns reload from the shared pool, the pistol included, and an empty gun is a club", async () => {
  const { WEAPONS: G, AMMO } = await import("../src/defs.js");
  const [g, p] = solo(); g.begin();
  const crew = g.crew; assert.equal(g.ammo, AMMO.start * crew);
  const pull = (secs) => { p.inp.fire = true; run(g, secs); p.inp.fire = false; };
  p.own = new Set(["rifle", "pistol"]); p.gun = "rifle"; p.inp.ax = p.x + 200; p.inp.ay = p.y;
  g.ammo = 100; pull(1.05); const used = 24 - g.clip(p); assert.ok(used >= 4 && used <= 6, "used " + used); assert.equal(g.ammo, 100, "only reloading takes ammo");
  g.command(p, ["l"]); run(g, 0.5); assert.equal(g.clip(p), 24 - used, "not loaded yet"); run(g, 1.2); assert.equal(g.clip(p), 24); assert.equal(g.ammo, 100 - used);
  g.command(p, ["l"]); assert.equal(p.load, 0, "a full gun does not reload");
  // Runs dry, reloads by itself, and takes only what is there.
  g.ammo = 10; p.mag.rifle = 1; pull(0.1); assert.ok(p.load > 0); run(g, 1.7); assert.equal(g.clip(p), 10); assert.equal(g.ammo, 0);
  // Switching guns stops a reload and costs nothing.
  g.ammo = 50; p.mag.rifle = 5; g.command(p, ["l"]); run(g, 0.3); g.command(p, ["w", "pistol"]); run(g, 2); assert.equal(g.ammo, 50); assert.equal(p.mag.rifle, 5);
  // The pistol takes from it too, one for each shot, and waits when it is empty.
  g.ammo = 50; p.mag.pistol = 1; pull(0.1); run(g, 1.3); assert.equal(g.clip(p), G.pistol.mag); assert.equal(g.ammo, 50 - G.pistol.mag);
  g.ammo = 5; p.mag.pistol = 0; run(g, 1.3); assert.equal(g.clip(p), 5); assert.equal(g.ammo, 0); p.mag.pistol = 0; run(g, 1.3); assert.equal(g.clip(p), 0); assert.ok(g.dry(p));
  // Nothing left anywhere: it still hits what is right in front of you, and nothing further off.
  p.gun = "rifle"; p.mag.rifle = 0; run(g, 0.1); assert.equal(p.load, 0); assert.ok(g.dry(p));
  const hit = (d) => { const e = g.spawnRobot("brute", 0, p.x + d, p.y); e.still = 99; p.cd = 0; p.inp.ax = e.x; p.inp.ay = e.y; pull(0.05); g.robots.delete(e.id); return e.max - e.hp; };
  assert.ok(hit(30) > 0); assert.equal(hit(150), 0);
  g.ammo = 24; run(g, 1.7); assert.equal(g.clip(p), 24, "loads itself once somebody makes ammo");
  // Big guns cost more a shot, and a pool too small for one shot loads nothing.
  p.own = new Set(["rocket"]); p.gun = "rocket"; p.mag.rocket = 0; g.ammo = 9; run(g, 0.1); assert.equal(p.load, 0); g.ammo = 25; run(g, 2.2); assert.equal(g.ammo, 15); assert.equal(g.clip(p), 1);
});

test("the ammo press runs by itself, slowly, and leaves some scrap", async () => {
  const { AMMO } = await import("../src/defs.js");
  const [g] = solo(); const s = g.addStruct("press", 1, MID + 4, MID); s.done = 1; s.hp = s.max;
  g.scrap = 100; g.ammo = 0; run(g, AMMO.auto - 1); assert.equal(g.ammo, 0); run(g, 1.5); assert.equal(g.ammo, AMMO.make); assert.equal(g.scrap, 100 - AMMO.scrap);
  run(g, AMMO.auto * 6); assert.equal(g.ammo, AMMO.make * 2, "stops once the crew has enough");
  g.ammo = 0; g.scrap = AMMO.floor; run(g, AMMO.auto * 2); assert.equal(g.scrap, AMMO.floor); assert.equal(g.ammo, 0);
  s.done = 0.5; g.scrap = 100; run(g, AMMO.auto * 2); assert.equal(g.ammo, 0, "not while it is a blueprint");
});

test("working the ammo press is faster and goes up to a higher limit", async () => {
  const { AMMO } = await import("../src/defs.js");
  const [g, p] = solo(); p.l = 1; const s = g.addStruct("press", 1, MID + 4, MID); s.done = 1; s.hp = s.max;
  p.x = p.inp.x = s.x - T; p.y = p.inp.y = s.y; p.inp.ax = s.x; p.inp.ay = s.y; p.inp.work = true;
  g.scrap = AMMO.scrap * 2; g.ammo = 0; run(g, AMMO.time * 3 / g.toolSpeed(p) + 1); assert.equal(g.scrap, 0); assert.equal(g.ammo, AMMO.make * 2, "stops when the scrap runs out");
  g.scrap = 100; g.ammo = g.ammoMax; assert.notEqual(g.findWork(p)?.s, s, "the store is full");
});

test("the armorer speeds up reloads nearby, finds more ammo and runs the press faster", async () => {
  const { AMMO, ARMORER, TERR, WEAPONS: G, priceOf } = await import("../src/defs.js");
  const [g, p] = solo("builder"), q = g.addPlayer("b", "Bo", "armorer"); put(g, p, 0, MID, MID - 6); g.ammo = 1000;
  const load = () => { p.load = 0; p.mag.rifle = 1; g.command(p, ["l"]); let n = 0; while (p.load > 0 && n < 200) { g.step(0.05); n++; } return n * 0.05; };
  put(g, q, 0, MID + 12, MID - 6); const slow = load(); assert.ok(Math.abs(slow - G.rifle.load) < 0.11, "alone " + slow);
  put(g, q, 0, MID + 2, MID - 6); const fast = load(); assert.ok(Math.abs(fast - G.rifle.load / 1.3) < 0.11, "together " + fast);
  put(g, q, 1, MID + 2, MID - 6); assert.equal(g.quick(p), false, "not through the ground"); put(g, q, 0, MID + 2, MID - 6); q.down = 9; assert.equal(g.quick(p), false, "not while down"); q.down = 0;
  // Grenades are cheaper, bandages are not.
  assert.equal(priceOf("nade", "armorer"), 9); assert.equal(priceOf("band", "armorer"), priceOf("band", "medic"));
  // Half as much ammo again out of a locker.
  const open = (who) => { const i = (MID - 9) * W + MID; g.terr[0][i] = 14; put(g, who, 0, MID, MID - 10); g.ammo = 0; aim(g, who, mid(MID), mid(MID - 9), 2); run(g, 3); who.inp.work = false; assert.equal(g.terr[0][i], 0); return g.ammo; };
  g.rand = () => 0.99; assert.equal(open(p), TERR[14].ammo); assert.equal(open(q), Math.round(TERR[14].ammo * ARMORER.loot));
  // Twice as fast at the press.
  const s = g.addStruct("press", 1, MID + 4, MID); s.done = 1; s.hp = s.max; g.ammo = 0; g.scrap = 30;
  const press = (who) => { put(g, who, 1, MID + 3, MID); who.inp.ax = s.x; who.inp.ay = s.y; who.inp.work = true; s.grow = 0; run(g, 0.5); who.inp.work = false; put(g, who, 0, MID, MID - 6); return s.grow; };
  const a = press(p), b = press(q); assert.ok(Math.abs(b / a - 2) < 0.1, `${a} ${b}`);
});

test("the cook works a cookfire twice as fast, gets more food from meat, and helpers leave it to a person", () => {
  const cook = (role) => { const [g, p] = solo(role), s = wall(g, 1, MID, MID - 4, "stove"); g.meat = 1; put(g, p, 1, MID, MID - 3); const was = g.food; let n = 0; while (g.meat && n++ < 200) { aim(g, p, s.x, s.y, 2); g.step(0.05); } return [n, g.food - was]; };
  const [slow, less] = cook("farmer"), [fast, more] = cook("cook"); assert.ok(Math.abs(slow / fast - 2) < 0.15, `${slow} ${fast}`); assert.deepEqual([less, more], [4, 6]);
  // With a person as the Cook, helper bots only cook when the wave is close.
  const [g] = solo("cook"); g.addPlayer("b", "Bot", "farmer", true); wall(g, 1, MID, MID - 4, "stove"); g.begin(); g.meat = 3; g.timer = 100; g.scrap = 0; g.herd = 1e9;
  run(g, 40); assert.equal(g.meat, 3); run(g, 58); assert.ok(g.meat < 3);
});

test("helper bots fill the armorer and then the cook last", () => {
  const roles = (n) => { const r = new Room("TEST", 1, () => 0), a = join(r, 1, "builder"); r.message(a, JSON.stringify(["crew", n])); return a.last("room").helpers.map((h) => h.role); };
  assert.ok(!roles(6).includes("armorer")); assert.equal(roles(7).at(-1), "armorer"); assert.equal(new Set(["builder", ...roles(7)]).size, 7); assert.equal(roles(8).at(-1), "cook"); assert.equal(new Set(["builder", ...roles(8)]).size, ROLE_IDS.length);
});

test("tasks go to the job that suits them, people before bots, and nobody is left out", async () => {
  const { suggest, shortlist, topTask, SUITS, DUTY } = await import("../src/tasks.js"), P = (id, role, bot) => ({ id, role, bot }), keys = Object.keys(SUITS);
  for (const [k, roles] of Object.entries(SUITS)) for (const r of roles) assert.ok(ROLE_IDS.includes(r), k);
  assert.deepEqual(Object.keys(DUTY).sort(), [...ROLE_IDS].sort(), "every job has a duty to fall back on");
  const crew = ROLE_IDS.map((r, i) => P("b" + i, r, true)), by = (m, k) => crew.find((p) => p.id === m.get(k)[0]).role;
  const all = suggest(keys, crew); for (const k of keys) assert.equal(by(all, k), SUITS[k][0]);
  // The same answer whoever works it out.
  assert.deepEqual([...suggest(keys, [...crew].reverse())], [...all]);
  // A person beats a bot in the same job, and the next best job steps in when one is missing.
  assert.deepEqual(suggest(["weld"], [P("a", "builder", true), P("z", "builder", false)]).get("weld"), ["z"]);
  assert.deepEqual(suggest(["cook"], [P("a", "gunner", false), P("c", "sparky", false)]).get("cook"), ["c"]);
  // The builder keeps the welding whoever else is idle, and with nothing going on every job still has its own duty.
  for (const r of ROLE_IDS) {
    const m = suggest(["weld"], [...crew, P("me", r, false)]);
    assert.deepEqual(m.get("weld"), [r === "builder" ? "me" : "b0"], r);
    assert.ok(r === "builder" || m.get(DUTY[r]).includes("me"), r);
    assert.deepEqual([...suggest([], [P("me", r, false)])], [[DUTY[r], ["me"]]]);
  }
  for (const ks of [[], ["weld"], ["frames0", "gen", "beds", "hunt"], keys]) { const busy = new Set([...suggest(ks, [...crew, P("x", "digger", false), P("y", "digger", false)]).values()].flat()); assert.equal(busy.size, ROLE_IDS.length + 2); }
  assert.equal(new Set([...suggest(["frames0", "weld", "gen"], [P("x", "builder", false), P("y", "builder", false), P("w", "builder", false)]).values()].flat()).size, 3);
  assert.equal(suggest(["weld"], []).size, 0); assert.deepEqual(suggest(["mystery"], [P("a", "medic", false)]).get("mystery"), ["a"]);
  // What fits on screen puts trouble first, and shows something on each layer that has a task for you.
  const T4 = [{ l: 0 }, { l: 0, hot: 1 }, { l: 0, hot: 1 }, { l: 1 }], [t0, t1, t2, t3] = T4;
  assert.deepEqual(shortlist(T4, 5), [[t1, t2, t0], [t3]]); assert.deepEqual(shortlist(T4, 2), [[t1], [t3]]);
  const up = { l: 0 }, below = { l: 1 }, hot = { l: 0, hot: 1 };
  assert.equal(topTask([up, below, hot], 1), hot); assert.equal(topTask([up, below], 1), below); assert.equal(topTask([up], 1), up); assert.equal(topTask([], 0), undefined);
  assert.deepEqual(shortlist([t0], 2), [[t0], []]); assert.deepEqual(shortlist([], 5), [[], []]);
});

test("names can change in the lobby, and joining a running game starts with setting up", () => {
  const r = new Room("TEST", 1, () => 0), hi = (n, setup) => { const c = conn(); r.open(c); r.message(c, JSON.stringify(["hi", "token-000" + n, "", "medic", [0, 0, 0, 0, 0, 0], setup])); return c; };
  const a = hi(1, 1), names = () => a.last("room").crew.filter((c) => !c.bot).map((c) => c.name);
  assert.deepEqual(names(), ["Survivor 1"], "in the lobby you are seated right away");
  r.message(a, '["name","  Ana<b> "]'); assert.deepEqual(names(), ["Anab"]); r.message(a, '["name",""]'); assert.deepEqual(names(), ["Survivor 1"]); r.message(a, '["name","Ana"]');
  r.message(a, '["start"]'); const b = hi(2, 1), c = hi(3, 1);
  assert.equal(b.last("room").setup, true); assert.equal(b.last("room").you, null); assert.deepEqual(names(), ["Ana"]);
  r.message(b, '["name","Bo"]'); r.message(b, '["role","digger"]'); r.message(b, '["in"]');
  const you = b.last("room"), p = r.world.players.get(you.you); assert.equal(you.setup, undefined); assert.deepEqual([p.name, p.role], ["Bo", "digger"]); assert.ok(b.last("full")); assert.deepEqual(names(), ["Ana", "Bo"]);
  r.close(b); const b2 = hi(2, 1); assert.equal(b2.last("room").you, you.you, "coming back skips the setup");
  r.state = "over"; r.message(a, '["again"]'); assert.ok(c.last("room").you, "back in the lobby, whoever was setting up gets a seat"); assert.equal(c.last("room").setup, undefined);
});

test("the leaderboard goes out live, at most once a second, and only when a number changed", () => {
  const [g, p] = solo("digger"); g.addPlayer("b", "Bo", "medic");
  assert.deepEqual(g.delta().L, [["a", 0, 0, 0, 0, 0, 0], ["b", 0, 0, 0, 0, 0, 0]]);
  run(g, 1.2); assert.equal(g.delta().L, undefined, "nothing changed");
  p.stats.kills = 3; p.stats.dug = 12; p.stats.fixed = 7.6; run(g, 1.2);
  assert.deepEqual(g.delta().L[0], ["a", 3, 12, 0, 8, 0, 0]);
  p.stats.kills = 4; assert.equal(g.delta().L, undefined, "too soon after the last one"); run(g, 1.2); assert.equal(g.delta().L[0][1], 4);
  assert.equal(g.full().L[0][1], 4, "someone joining late gets the numbers too");
});

test("waves ramp up: more robots, tougher and faster, but never faster than you", () => {
  const size = (n, crew) => { let sum = 0; for (let seed = 1; seed < 9; seed++) { const g = new World(seed); for (let i = 0; i < crew; i++) g.addPlayer("p" + i, "P", "builder"); g.wave = n - 1; g.startWave(); sum += g.queue.reduce((a, q) => a + BOTS[q.k].cost, 0); } return sum / 8; };
  for (const crew of [1, 6]) { const s = [1, 2, 4, 7, 8, 11].map((n) => size(n, crew)); s.forEach((v, i) => assert.ok(!i || v > s[i - 1], `${crew} people: ${s}`)); } // total strength, skipping boss waves, which bring fewer others
  assert.equal(RAMP.count(1, 6), 1); assert.equal(RAMP.speed(1), 1); assert.equal(RAMP.health(1), 1);
  assert.ok(RAMP.count(8, 1) < RAMP.count(8, 6));
  for (const [k, d] of Object.entries(BOTS)) if (!d.boss) assert.ok(d.speed * RAMP.speed(50) * (k === "runner" ? 1.1 : 1) < PLAYER_SPEED, k);
  const time = (n) => { const g = new World(3); g.addPlayer("a", "A", "builder"); g.main.max = g.main.hp = 1e9; g.phase = "wave"; g.wave = n; const e = g.spawnRobot("scuttler", 0, mid(MID), mid(4)); e.hunt = e.raid = false; const y = e.y; for (let i = 0; i < 20; i++) g.step(0.05); return e.y - y; };
  assert.ok(time(8) > time(1) * 1.15, `${time(1)} then ${time(8)}`);
});

test("the waves after dawn build up again instead of jumping, and a swarm is only a bit bigger than the wave it replaces", () => {
  const count = (n, crew, event = null) => { let sum = 0; for (let seed = 1; seed < 9; seed++) { const g = new World(seed); for (let i = 0; i < crew; i++) g.addPlayer("p" + i, "P", "builder"); g.wave = n - 1; g.event = event; g.startWave(); sum += g.queue.length; } return sum / 8; };
  for (const crew of [2, 4, 6]) {
    const [w8, w11, w13, w14, w16] = [8, 11, 13, 14, 16].map((n) => count(n, crew));
    assert.ok(w11 < w8 * 1.15, `${crew} people: wave 8 has ${w8}, wave 11 ${w11}`);
    assert.ok(w11 < w13 && w13 < w14 && w14 < w16 && w13 < w11 * 1.6 && w14 < w13 * 1.6, `${crew} people: ${[w11, w13, w14, w16]}`);
    for (const n of [4, 7, 8]) { const usual = count(n, crew), swarm = count(n, crew, "swarm"); assert.ok(swarm > usual && swarm < usual * 1.45, `wave ${n}, ${crew} people: ${usual} or a swarm of ${swarm}`); }
  }
});

test("drones fly over walls without stopping, alone or in a crowd, and ground robots still can't", () => {
  for (const [k, count] of [["drone", 1], ["drone", 8], ["scuttler", 1]]) {
    const g = new World(5); g.addPlayer("a", "A", "builder"); put(g, g.players.get("a"), 1, MID, MID + 3); g.main.max = g.main.hp = 1e9; g.phase = "wave"; g.wave = 6;
    for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) if (Math.max(Math.abs(x), Math.abs(y)) >= 5) wall(g, 0, MID + x, MID + y, "steel");
    const walls = [...g.structs.values()].filter((s) => s.k === "steel"), hp = () => walls.reduce((a, s) => a + s.hp, 0), was = hp();
    const es = Array.from({ length: count }, (_, i) => g.spawnRobot(k, 0, mid(MID) + i * 4, mid(MID - 13))); run(g, 9);
    const inside = es.filter((e) => Math.hypot(e.x - mid(MID), e.y - mid(MID)) < T * 4.5).length;
    if (k === "drone") { assert.equal(inside, count, `${inside} of ${count} got over`); assert.equal(hp(), was, "the walls are left alone"); assert.ok(g.main.hp < 1e9, "they go for The Hatch"); }
    else assert.equal(inside, 0);
  }
});

test("food feeds the crew: short is hungry, enough is normal, double is well fed for one wave", () => {
  for (const [food, fed, max] of [[3, false, 100], [4, true, 100], [7, true, 100], [8, true, 125]]) {
    const [g, p] = solo(), q = g.addPlayer("b", "Bo", "gunner"); g.food = food; p.hp = 50; g.startWave();
    assert.equal(p.fed, fed, `${food} food`); assert.equal(p.max, max); assert.equal(q.hp, max); assert.equal(p.hp, 50 + max - 100, "adds health, does not heal to full");
    assert.equal(g.food, Math.max(0, food - 4), "being well fed eats no more"); assert.equal(g.delta().ml[3], max > 100 ? 1 : 0);
    const late = g.addPlayer("c", "Cy", "medic"); assert.equal(late.hp, max, "somebody joining halfway gets it too");
    const boss = g.spawnRobot("boss", 0, 0, 0); g.loot(boss); g.endWave();
    for (const x of [p, q, late]) { assert.equal(x.max, 110, "boss loot stays, the food bonus does not"); assert.ok(x.hp <= x.max && x.hp > 0); }
  }
});

test("bigger crews save up more food each wave to be well fed, and eat it", () => {
  const [g] = solo(); for (let i = 0; i < 5; i++) g.addPlayer("q" + i, "Q", "medic");
  for (const [wave, goal] of [[1, 48], [2, 72], [3, 96]]) {
    g.wave = wave - 1; g.food = goal - 1; g.startWave(); assert.ok(!g.wellFed, `${goal - 1} is one short`); assert.equal(g.food, goal - 13, "only a plain meal eaten"); g.endWave();
    g.wave = wave - 1; g.food = goal; g.startWave(); assert.ok(g.wellFed); assert.equal(g.food, 12, "one meal left for the next wave"); g.endWave();
  }
});

test("eating is gone, and everyone gets two bandages after a wave", () => {
  const [g, p] = solo(); p.hp = 20; g.command(p, ["q"]); assert.equal(p.hp, 20); assert.equal(g.food, 50);
  g.startWave(); p.band = 0; g.endWave(); assert.equal(p.band, 2); p.band = 5; g.startWave(); g.endWave(); assert.equal(p.band, 6, "six is still the most");
});

test("a mini boss every third wave, a Titan every fifth, and you always meet the small one first", () => {
  const show = (n) => { const { titan, minis } = bossesFor(n); return [titan && "TITAN " + titan, ...minis].filter(Boolean).join("+"); };
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 18, 20].map(show), ["", "", "", "watcher", "", "TITAN watcher", "boss", "", "", "worm", "TITAN boss", "queen", "TITAN worm+watcher", "boss+worm", "TITAN queen"]);
  for (let n = 1; n < 121; n++) {
    const { titan, minis } = bossesFor(n), all = [titan, ...minis].filter(Boolean); assert.equal(!!titan, n % 5 === 0); assert.equal(minis.length > 0, n % 3 === 0); assert.equal(new Set(all).size, all.length, `wave ${n} repeats a boss`);
    if (titan) assert.ok(Array.from({ length: n }, (_, k) => bossesFor(k).minis).flat().includes(titan), `wave ${n}: ${titan} is new`);
  }
  const g = new World(3); g.addPlayer("a", "A", "builder"); g.main.max = g.main.hp = 1e9; g.wave = 3; g.startWave(); g.endWave(); assert.equal(g.timer, 45 + TITAN.rest, "longer to get ready");
  g.startWave(); assert.equal(g.queue.filter((q) => q.big).length, 1); assert.ok(g.news.some((s) => /Titan Watcher is coming/.test(s))); run(g, 6);
  const e = [...g.robots.values()].find((x) => x.big); assert.equal(e.r, BOTS.watcher.r * 3); assert.equal(g.delta().E.find((x) => x[0] === e.id)[6], 1); g.endWave(); assert.equal(g.timer, 45);
});

test("every Titan fights in stages, is far tougher than its small one, and pays well", () => {
  for (const k of BOSSES) {
    const [g, p] = solo(); put(g, p, 0, MID, MID - 4); g.phase = "wave"; g.wave = 5; g.queue = [{ k: "scuttler", at: 1e9 }]; g.main.max = g.main.hp = 1e6;
    const small = g.spawnRobot(k, 0, 0, 0), hp = small.max; for (let i = 0; i < 80 && small.hp > 0; i++) g.hurtRobot(small, 1e4); p.max = p.hp = 100; p.band = 0;
    const e = g.spawnRobot(k, 0, mid(MID), mid(MID - 12), true); assert.ok(e.max >= hp * 2, k); let hurt = false;
    for (let i = 0; i < 20 * 40; i++) { g.step(0.05); assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y)); if (g.main.hp < 1e6 || p.hp < 100) hurt = true; } assert.ok(hurt, k + " is dangerous");
    for (const o of [...g.robots.values()]) if (o !== e && o.of !== e) g.robots.delete(o.id);
    for (const left of [3, 2, 1]) { const n = g.robots.size, was = g.scrap; e.hp = e.max * (left / 4 - 0.01); g.step(0.05); assert.ok(g.robots.size > n, `${k} calls for help at ${left}/4`); assert.ok(g.scrap > was); }
    const max = p.max, main = (g.main.hp = 5e5); for (let i = 0; i < 80 && e.hp > 0; i++) g.hurtRobot(e, 1e5);
    assert.equal(p.max, max + TITAN.health); assert.equal(p.band, 6); assert.ok(g.main.hp > main, "The Hatch gets patched up"); assert.ok(![...g.robots.values()].some((o) => o.big), k + " leaves nothing behind");
    assert.match(bossName(k, true), /^Titan /);
  }
});

const seeds = Array.from({ length: 25 }, (_, k) => k * 7919 + 1);
// Tiles you can walk to from beside The Hatch, up top.
const reachable = (g) => { const seen = new Set([(MID + 3) * W + MID]); for (const i of seen) for (const j of [i + 1, i - 1, i + W, i - W]) if (j >= 0 && j < W * W && Math.abs((j % W) - (i % W)) <= 1 && !g.terr[0][j]) seen.add(j); return seen; };

test("every map keeps the base field near The Hatch, and robots can reach it from all four sides", () => {
  for (const seed of seeds) {
    const base = new World(seed);
    for (const id of MAP_IDS) {
      const g = new World(seed, id); g.addPlayer("a", "A", "builder"); g.begin(); g.computeFlow(0);
      assert.equal(g.map, id);
      for (let y = MID - 7; y <= MID + 7; y++) for (let x = MID - 7; x <= MID + 7; x++) assert.equal(g.terr[0][y * W + x], base.terr[0][y * W + x], `${id} ${seed} changed the ground by The Hatch`);
      for (let d = 0; d < 4; d++) for (let k = 0; k < 20; k++) { const [x, y] = g.edgeSpot(d); assert.ok(g.flow[0][Math.floor(y / T) * W + Math.floor(x / T)] < Infinity, `${id} ${seed} side ${d} is cut off`); }
    }
  }
  assert.equal(new World(1, "constructor").map, "field");
});

test("every map has a town you can walk all the way into, that keeps off the roads, water and your building ground", () => {
  for (const seed of seeds) for (const id of MAP_IDS) {
    const g = new World(seed, id), open = reachable(g), kinds = new Set(g.places.map((p) => p[0])), at = `${id} ${seed}`;
    assert.ok(g.places.length >= 7, `${at} has only ${g.places.length} buildings`); assert.ok(["police", "clinic", "diner"].filter((k) => kinds.has(k)).length >= 2, at);
    if (id === "ruins") assert.equal(g.places.filter((p) => p[0] === "ruin").length, 4); if (id === "outpost") assert.ok(kinds.has("bunker"));
    for (const [k, x0, y0, w, h, walls] of g.places) {
      let n = 0; const old = k === "ruin" || k === "bunker"; if (old) assert.ok([...Array(w * h).keys()].filter((q) => [13, 14, 16].includes(g.terr[0][(y0 + Math.floor(q / w)) * W + x0 + (q % w)])).length >= 2, `${at} ${k} has something to find`);
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
        const i = y * W + x, t = g.terr[0][i]; assert.ok(Math.max(Math.abs(x - MID), Math.abs(y - MID)) > (old ? 7 : 10) && Math.abs(x - MID) > 1 && Math.abs(y - MID) > 1, `${at} ${k} is in the way`);
        if (t === (old ? 11 : 12)) n++; else if (!t && !g.grid[0][i]) assert.ok(open.has(i), `${at} ${k} has a corner nobody can reach`); else if (t && t !== 11) assert.ok([i + 1, i - 1, i + W, i - W].some((j) => open.has(j)), `${at} ${k} has something nobody can reach`);
      }
      assert.equal(n, walls);
    }
    for (let d = 8; d < MID - 1; d++) for (let s = -1; s <= 1; s++) for (const i of [(MID + d) * W + MID + s, (MID - d) * W + MID + s, (MID + s) * W + MID + d, (MID + s) * W + MID - d]) assert.ok(g.terr[0][i] < 11, `${at} the main roads are open`);
    assert.deepEqual([...new World(seed, id).terr[0]], [...g.terr[0]], "the same seed makes the same town");
  }
});

test("searching the town gives what each thing holds, and only once", () => {
  for (const [code, what] of [[13, "food"], [14, "ammo"], [15, "band"], [16, "scrap"]]) {
    const g = new World(2), p = g.addPlayer("a", "A", "gunner"); g.begin(); g.phase = "build"; g.timer = 1e4; const cx = MID + 9, cy = MID + 9; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) g.terr[0][(cy + y) * W + cx + x] = 0; g.setTerr(0, cy * W + cx, code); put(g, p, 0, cx - 1, cy); p.band = 0; p.inp.aim = 0;
    const had = { food: g.food, ammo: g.ammo, scrap: g.scrap, band: 0 }, now = () => ({ food: g.food, ammo: g.ammo, scrap: g.scrap, band: p.band })[what]; p.inp.work = true; for (let n = 0; n < 80 && g.terr[0][cy * W + cx]; n++) g.step(0.05);
    assert.equal(g.terr[0][cy * W + cx], 0); assert.ok(now() >= had[what] + (TERR[code][what] || 1), what);
  }
});

test("the river can only be crossed at its three bridges, and nothing lands on them", () => {
  for (const seed of seeds) {
    const g = new World(seed, "river"), open = reachable(g).size;
    const water = g.terr[0].filter((t) => t === 10).length; assert.ok(water > 100); assert.equal(g.bridges.length, 27);
    for (const i of g.bridges) assert.equal(g.terr[0][i], 0);
    for (const i of g.bridges) g.terr[0][i] = 10;
    assert.ok(reachable(g).size < open - 300, "without bridges one side is cut off");
  }
  const g = new World(3, "river"), p = g.addPlayer("a", "A", "builder"); g.scrap = 999;
  const i = g.terr[0].indexOf(10, W * 3); let near = null; for (const j of reachable(g)) if (Math.hypot((j % W) - (i % W), Math.floor(j / W) - Math.floor(i / W)) < 5) { near = j; break; }
  if (near) { put(g, p, 0, near % W, Math.floor(near / W)); assert.equal(g.canPlace(p, "wall", i % W, Math.floor(i / W)), "Can't build on water"); }
  for (let n = 0; n < 60; n++) { g.phase = "wave"; g.wave = 1; g.endWave(); } for (const b of g.bridges) assert.equal(g.terr[0][b], 0, "drops and wrecks keep off the bridges");
});

test("ruins can be walked into and knocked down, and the second hatch works from the start", () => {
  for (const seed of seeds) {
    const g = new World(seed, "ruins"), open = reachable(g), walls = [...g.terr[0].keys()].filter((i) => g.terr[0][i] === 11); assert.ok(walls.length > 40); assert.ok(TERR[11].time);
    let inside = 0; for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) for (let d = 12; d < 16; d++) for (let e = 12; e < 16; e++) if (open.has((MID + sy * e) * W + MID + sx * d)) { inside++; d = 99; break; } assert.equal(inside, 4, "every ruin has a way in");
    const o = new World(seed, "outpost"), p = o.addPlayer("a", "A", "digger"), s = [...o.structs.values()].find((q) => q.k === "ladder"); assert.ok(s && s.done === 1 && reachable(o).has(s.cy * W + s.cx));
    put(o, p, 0, s.cx, s.cy); o.command(p, ["f"]); o.step(0.05); assert.equal(p.l, 1); assert.ok(!o.terr[1][Math.floor(p.y / T) * W + Math.floor(p.x / T)], "you come out in the open");
  }
});

test("surviving wave 10 wins, the game waits, and the host can go endless or start over", () => {
  const talk = () => { const got = []; return { got, send: (s) => got.push(JSON.parse(s)), close() {}, last(k) { return got.filter((m) => m.k === k).at(-1); } }; };
  let now = 0; const r = new Room("ABCD", 5, () => (now += 1000)), a = talk(), b = talk();
  for (const c of [a, b]) r.open(c); r.message(a, JSON.stringify(["hi", "token-aaaa", "Ann", "builder"])); r.message(b, JSON.stringify(["hi", "token-bbbb", "Bob", "medic"]));
  r.message(b, '["map","river"]'); assert.equal(r.map, "any", "only the host picks"); r.message(a, '["map","__proto__"]'); r.message(a, '["map",["river"]]'); assert.equal(r.map, "any"); r.message(a, '["map","river"]'); assert.equal(b.last("room").map, "river");
  r.message(a, '["start"]'); const g = r.world; assert.equal(g.map, "river"); assert.equal(a.last("full").mp, "river");
  const clear = (n) => { g.phase = "wave"; g.wave = n; g.timer = 1; g.queue = []; g.robots.clear(); r.tick(0.05); r.tick(0.05); };
  clear(9); assert.equal(g.phase, "rest"); assert.equal(r.state, "play");
  g.wave = 10; g.phase = "wave"; g.robots.clear(); const titan = g.spawnRobot("boss", 0, 100, 100, true); g.endWave(); assert.equal(g.phase, "rest", "not while the Titan stands"); g.robots.delete(titan?.id); g.robots.clear();
  clear(10); assert.equal(r.state, "won"); const m = a.last("over"); assert.deepEqual([m.won, m.ended, m.held, m.people, m.map], [true, false, 10, 2, "river"]);
  const t = g.timer; for (let k = 0; k < 50; k++) { r.tick(0.05); g.step(0.05); } assert.equal(g.timer, t, "the clock waits");
  const c = talk(); r.open(c); r.message(c, JSON.stringify(["hi", "token-cccc", "Cat", "cook"])); assert.ok(c.last("full").over.won, "someone who joins now sees the win"); assert.equal(g.players.size, 6);
  r.message(b, '["more"]'); assert.equal(r.state, "won", "the host decides"); r.message(a, '["more"]'); assert.equal(r.state, "play"); assert.equal(g.phase, "rest"); assert.equal(a.last("full").over, undefined);
  clear(11); assert.equal(g.phase, "rest", "you only win once"); g.finish(); r.tick(0.05); r.tick(0.05); const e = a.last("over"); assert.deepEqual([e.won, e.ended, e.held], [true, true, 10]);
  assert.equal(e.rows.find((q) => q.name === "Cat").from, 10); r.message(a, '["again"]'); assert.equal(r.state, "lobby"); assert.equal(r.map, "river", "the pick stays for the next game");
});

test("records keep the best for each crew size, once per game, and survive nonsense", async () => {
  const { save, load, sizeOf } = await import("../src/client/records.js"); const box = {}, store = { get: (k) => box[k] ?? null, set: (k, v) => (box[k] = v) };
  assert.deepEqual([1, 2, 3, 4, 5, 8, 9, 16].map(sizeOf), [1, 2, 3, 3, 4, 4, 5, 5]);
  const m = (held, o = {}) => ({ held, kills: 50, people: 2, map: "field", won: held >= 10, ...o });
  let r = save(store, m(6), "g1", 0); assert.ok(r.isNew); assert.equal(r.was, null);
  r = save(store, m(4), "g2", 0); assert.ok(!r.isNew); assert.equal(r.best.held, 6);
  r = save(store, m(10), "g3", 0); assert.ok(r.isNew); assert.equal(r.was, 6); r = save(store, m(10), "g3", 0); assert.ok(r.isNew, "still new after a reload"); assert.equal(r.wins, 1);
  r = save(store, m(13), "g3", 0); assert.equal(r.was, 6, "endless is the same game"); assert.equal(r.wins, 1);
  r = save(store, m(20), "g4", 7); assert.ok(r.late); assert.equal(load(store).best[2].held, 13); assert.equal(load(store).best[1], undefined);
  for (const bad of ["{", "null", "[]", '{"best":{"2":{"held":"x"}},"wins":-1}']) { box["hatch-records"] = bad; assert.deepEqual(load(store), { best: {}, wins: 0, lastWin: null }); }
});

// A quiet world with one person in it, and robots that only do what a test asks.
const quiet = (role, seed = 5) => { const g = new World(seed), p = g.addPlayer("a", "A", role); g.phase = "wave"; g.wave = 1; g.queue = [{ k: "scuttler", at: 1e9 }]; return [g, p]; };
// Q takes the item out and a click uses it. With nowhere given, things are thrown where they aim and the rest go down at their feet.
const cast = (g, p, x = ["digger", "farmer", "sparky"].includes(p.role) ? p.inp.ax : p.x, y = ["digger", "farmer", "sparky"].includes(p.role) ? p.inp.ay : p.y) => { g.fx = []; g.command(p, ["q", 1]); if (p.kit) g.command(p, ["u", x, y]); return g.fx.some((f) => f[0] === "skill"); };

test("every job has an ability that waits its turn, and none works while you are down", () => {
  for (const role of Object.keys(ROLES)) {
    const [g, p] = quiet(role), s = SKILLS[role]; assert.ok(s.name && s.text && s.cd >= 30, role);
    put(g, p, 0, MID + 3, MID); const wall = g.addStruct("wall", 0, MID + 4, MID, true); wall.hp = 10; g.addStruct("turret", 0, MID + 4, MID + 1, true);
    p.down = 5; assert.ok(!cast(g, p), "not while down"); p.down = 0;
    assert.ok(cast(g, p), role); assert.equal(p.rest, s.cd); assert.ok(!cast(g, p), "not twice");
    run(g, 1); assert.ok(p.rest < s.cd && p.rest > s.cd - 2); const row = JSON.parse(JSON.stringify(g.delta())).P[0]; assert.equal(row[17], Math.ceil(p.rest));
    p.rest = 0; p.away = true; assert.ok(!cast(g, p)); p.away = false; g.phase = "won"; assert.ok(!cast(g, p));
  }
  const [g, p] = quiet("builder"); assert.ok(!cast(g, p)); assert.equal(p.rest, 0, "nothing to mend costs nothing"); assert.equal(g.fx[0][0], "no");
  const [h, q] = quiet("sparky"); assert.ok(!cast(h, q)); assert.equal(q.rest, 0);
  q.role = "medic"; cast(h, q); q.role = "gunner"; assert.ok(!cast(h, q), "switching jobs does not skip the wait");
});

test("patch-up mends what is close, only a little of The Hatch, and never wrecks", () => {
  const [g, p] = quiet("builder"); put(g, p, 0, MID + 3, MID);
  const near = g.addStruct("wall", 0, MID + 4, MID, true), far = g.addStruct("wall", 0, MID + 12, MID, true), frame = g.addStruct("wall", 0, MID + 4, MID + 1, true);
  near.hp = 1; far.hp = 1; g.hurtStruct(frame, 1e9, 0); g.main.hp = g.main.max * 0.5; assert.ok(cast(g, p)); run(g, 2.5); assert.ok(near.hp < near.max * 0.2, "a bit at a time"); put(g, p, 0, MID + 14, MID + 8); run(g, 9); assert.equal(g.zones.length, 0);
  assert.ok(near.hp > near.max * 0.4 && near.hp < near.max * 0.5); assert.equal(far.hp, 1); assert.equal(frame.done, 0); assert.ok(Math.abs(g.main.hp / g.main.max - 0.55) < 0.001);
});

test("rapid fire doubles the shots and uses no ammo, then stops", () => {
  const shots = (use) => { const [g, p] = quiet("gunner"); g.arm(p, "rifle"); p.gun = "rifle"; p.mag.rifle = 10; g.ammo = 0; put(g, p, 0, MID + 5, MID); p.inp.fire = true; p.inp.ax = p.x + 100; p.inp.ay = p.y; if (use) cast(g, p); let n = 0; for (let k = 0; k < 40; k++) { g.fx = []; g.step(0.05); n += g.fx.filter((f) => f[0] === "s").length; } return [n, p, g]; };
  const [slow] = shots(false), [fast, p, g] = shots(true); assert.ok(fast >= slow * 1.8, `${slow} and ${fast}`); assert.equal(p.mag.rifle, WEAPONS.rifle.mag); assert.equal(g.ammo, 0);
  run(g, 6); assert.ok(p.mag.rifle < WEAPONS.rifle.mag, "ammo counts again afterwards");
});

test("a cave-in hurts and stuns robots, fills the tunnel, and never buries people or homes", () => {
  for (let seed = 1; seed <= 12; seed++) {
    const [g, p] = quiet("digger", seed), y = MID, x0 = MID + 5; for (let x = x0; x < MID + 18; x++) for (let d = -1; d <= 1; d++) g.setTerr(1, (y + d) * W + x, 0);
    put(g, p, 1, MID + 8, y); const o = g.addPlayer("b", "B", "medic"); put(g, o, 1, MID + 12, y); const rack = g.addStruct("ladder", 2, MID + 14, y, true);
    p.inp.ax = (MID + 13.5) * T; p.inp.ay = (y + 0.5) * T; const e = g.spawnRobot("brute", 1, (MID + 13) * T, (y + 0.5) * T), hp = e.hp; e.cd = 99; cast(g, p); run(g, 0.4); assert.equal(e.hp, hp, "there is a moment's warning"); run(g, 0.5);
    assert.ok(e.hp < hp && e.stun > g.t); assert.equal(o.hp, 100, "friends are safe"); assert.ok(!g.terr[1][at(o.x, o.y)] && !g.terr[1][at(p.x, p.y)]);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) assert.ok(!g.terr[1][(y + a) * W + MID + 14 + b], "the way out of an escape hatch stays open"); assert.ok(g.structs.has(rack.id));
    const spot = [e.x, e.y]; run(g, 1); assert.deepEqual([e.x, e.y].map(Math.round), spot.map(Math.round), "stunned robots stay put");
  }
  const [g, p] = quiet("digger"); for (let x = MID; x < MID + 18; x++) for (let d = -1; d <= 1; d++) g.setTerr(1, MID * W + d * W + x, 0); put(g, p, 1, MID + 7, MID); p.inp.ax = (MID + 11.5) * T; p.inp.ay = (MID + 0.5) * T; cast(g, p); run(g, 1); assert.equal(g.terr[1][MID * W + MID + 11], 1, "the tunnel is full of dirt again");
  p.rest = 0; put(g, p, 1, MID + 2, MID); p.inp.ax = (MID + 4) * T; cast(g, p); run(g, 1); for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (Math.max(Math.abs(x), Math.abs(y)) > 1) assert.ok(!g.terr[1][(MID + y) * W + MID + x], "the shelter never fills in");
});

test("brambles slow and cut robots on foot, but bosses walk through", () => {
  const walk = (thorns, k, big) => { const [g, p] = quiet("farmer"); g.terr[0].fill(0); g.computeFlow(0); put(g, p, 0, MID + 9, MID); p.inp.ax = (MID + 13.5) * T; p.inp.ay = (MID + 0.5) * T; const e = g.spawnRobot(k, 0, (MID + 14) * T, (MID + 0.5) * T, big); e.hunt = e.raid = false; if (thorns) assert.ok(cast(g, p)); run(g, 0.4); const x = e.x, hp = e.hp; run(g, 1); return [Math.hypot(e.x - x, e.y - (MID + 0.5) * T), hp - e.hp]; };
  const [free] = walk(false, "brute"), [held, cut] = walk(true, "brute"); assert.ok(held < free * 0.55, `${held} of ${free}`); assert.ok(cut > 15 && cut < 25);
  const [a] = walk(false, "boss"), [b, sting] = walk(true, "boss"); assert.ok(Math.abs(a - b) < 1 && sting > 15); assert.equal(walk(true, "drone")[1], 0, "fliers are above it");
});

test("overcharge drives a gun with no power, past a jammer, then it goes dark again", () => {
  const [g, p] = quiet("sparky"), s = g.addStruct("turret", 0, MID + 5, MID, true); put(g, p, 1, MID + 2, MID); const e = g.spawnRobot("jammer", 0, s.x + 60, s.y); e.hp = e.max = 1e6; e.stun = 1e9;
  run(g, 1); assert.ok(s.off); assert.equal(e.hp, 1e6); assert.ok(cast(g, p), "it reaches up from below"); run(g, 2); assert.ok(!s.off && e.hp < 1e6); assert.ok(g.packStruct(s)[9] & 32); run(g, 9); assert.ok(s.off); assert.ok(!(g.packStruct(s)[9] & 32)); const hp = e.hp; run(g, 1); assert.equal(e.hp, hp);
});

test("a med bag heals whoever comes by until it runs out", () => {
  const [g, p] = quiet("medic"), q = g.addPlayer("b", "B", "gunner"), r = g.addPlayer("c", "C", "gunner"); put(g, p, 0, MID + 5, MID); put(g, q, 0, MID + 6, MID); put(g, r, 0, MID + 6, MID); p.fed = q.fed = r.fed = false; q.hp = 20; r.hp = 0; r.down = 20;
  assert.ok(cast(g, p)); assert.equal(p.rest, SKILLS.medic.cd); put(g, p, 0, MID + 14, MID); run(g, 3); assert.ok(q.hp > 45, "it heals after the medic walks off"); run(g, 1.5); assert.equal(r.down, 0); assert.equal(p.stats.revived, 1);
  const z = g.zones[0], full = SKILL.heal.supply(3); assert.equal(z.full, full); run(g, 12); const left = z.left; run(g, 5); assert.equal(z.left, left, "healthy people use none of it"); assert.deepEqual(JSON.parse(JSON.stringify(g.delta())).Z[0][6], Math.ceil((left / full) * 100));
  let healed = 0; for (let k = 0; k < 20 && g.zones.length; k++) { q.hp = 40; run(g, 1); healed += q.hp - 40; } assert.ok(healed <= left + 0.01 && healed > left - 1, `${healed} of ${left}`); assert.equal(g.zones.length, 0, "an empty bag is gone"); assert.equal(g.delta().Z, undefined);
  const [h, m] = quiet("medic"); put(h, m, 0, MID + 5, MID); cast(h, m); run(h, SKILL.heal.time - 1); assert.equal(h.zones.length, 1); run(h, 1.2); assert.equal(h.zones.length, 0, "or it times out");
});

test("a medic can treat one friend by hand, for a shorter wait", () => {
  const [g, p] = quiet("medic"), q = g.addPlayer("b", "B", "gunner"), far = g.addPlayer("c", "C", "gunner"); put(g, p, 0, MID + 5, MID); put(g, q, 0, MID + 6, MID); put(g, far, 0, MID + 12, MID); q.max = 150; q.hp = 20; far.hp = 20;
  cast(g, p, q.x + 5, q.y); assert.equal(q.hp, 20 + SKILL.heal.give); assert.equal(p.rest, SKILL.kit.cd); assert.equal(g.zones.length, 0); assert.ok(SKILL.kit.cd < SKILLS.medic.cd);
  p.rest = 0; q.hp = 0; q.down = 20; cast(g, p, q.x, q.y); assert.equal(q.down, 0); assert.equal(q.hp, SKILL.heal.stand); assert.equal(p.stats.revived, 1);
  p.rest = 0; q.hp = q.max; cast(g, p, q.x, q.y); assert.equal(g.zones.length, 1, "nothing wrong with them, so it goes on the ground"); assert.equal(p.rest, SKILLS.medic.cd);
  p.rest = 0; cast(g, p, far.x, far.y); assert.equal(far.hp, 20, "out of reach"); assert.ok(Math.hypot(g.zones[1].x - p.x, g.zones[1].y - p.y) <= SKILL.kit.drop + 0.01);
});

test("an ammo crate only adds damage, and only close to it", () => {
  const [g, p] = quiet("armorer"), q = g.addPlayer("b", "B", "gunner"), far = g.addPlayer("c", "C", "gunner"); for (const z of [q, far]) { g.arm(z, "rifle"); z.mag.rifle = 5; } g.ammo = 0; put(g, p, 0, MID + 5, MID); put(g, q, 0, MID + 6, MID); put(g, far, 0, MID + 20, MID);
  const was = g.power(q), up = (z) => Math.round((g.power(z) / was) * 100) / 100; cast(g, p); run(g, 0.1); assert.equal(up(q), SKILL.hot.dmg); assert.equal(up(far), 1); assert.equal(q.mag.rifle, 5, "no ammo in it"); assert.equal(g.ammo, 0);
  run(g, 10); assert.equal(up(q), SKILL.hot.dmg, "it keeps going"); put(g, q, 0, MID + 14, MID); run(g, 0.5); assert.equal(up(q), 1, "but not once you leave"); put(g, q, 0, MID + 6, MID); run(g, SKILL.hot.stay); assert.equal(g.zones.length, 0); assert.equal(up(q), 1);
  p.rest = 0; cast(g, p, q.x, q.y); assert.equal(p.rest, SKILL.kit.cd); assert.equal(g.zones.length, 0); put(g, q, 0, MID + 14, MID); run(g, SKILL.hot.gift - 1); assert.equal(up(q), SKILL.hot.dmg, "a friend takes it along"); assert.equal(q.mag.rifle, 5); run(g, 1.2); assert.equal(up(q), 1);
});

test("a medic standing by heals far slower than their bag", () => {
  const [g, p] = quiet("medic"), q = g.addPlayer("b", "B", "gunner"); put(g, p, 0, MID + 5, MID); put(g, q, 0, MID + 6, MID); q.fed = false; q.hp = 20; run(g, 5); assert.ok(Math.abs(q.hp - 20 - SKILL.heal.aura * 5) < 0.2, String(q.hp)); assert.ok(SKILL.heal.aura * 4 < SKILL.heal.hps);
});

test("both hands are full while holding an item, and putting it away is free", () => {
  const [g, p] = quiet("medic"); g.arm(p, "rifle"); p.mag.rifle = 5; g.ammo = 100; put(g, p, 0, MID + 5, MID); const flag = () => JSON.parse(JSON.stringify(g.delta())).P[0][6] & 256;
  g.command(p, ["q", 1]); assert.ok(p.kit && flag()); g.command(p, ["q", 1]); assert.ok(p.kit, "asking twice still holds it");
  aim(g, p, p.x + 100, p.y, 1); run(g, 1); assert.equal(p.mag.rifle, 5, "no shooting"); aim(g, p, p.x + 100, p.y); g.command(p, ["q", 0]); assert.ok(!p.kit && !flag()); assert.equal(p.rest, 0);
  for (const m of [["w", "rifle"], ["n"], ["h"], ["l"], ["b", "wall", 2, 2, 0]]) { g.command(p, ["q", 1]); g.command(p, m); assert.ok(!p.kit, m[0]); }
  g.command(p, ["q", 1]); aim(g, p, p.x + 20, p.y, 2); run(g, 0.1); assert.ok(!p.kit, "working puts it away"); aim(g, p, p.x + 20, p.y);
  g.command(p, ["u", p.x, p.y]); assert.equal(g.zones.length, 0, "nothing in hand, nothing to use"); g.command(p, ["q", 1]); for (const m of [["u"], ["u", NaN, 1], ["u", "a", {}]]) g.command(p, m); assert.equal(g.zones.length, 0); assert.ok(p.kit);
  p.role = "gunner"; run(g, 0.1); assert.ok(!p.kit, "a new job drops the old item"); p.role = "medic"; g.command(p, ["q", 1]); g.hurtPlayer(p, 1e4); run(g, 0.1); assert.ok(p.down && !p.kit);
});

test("an item never ends up inside a wall or the dirt", () => {
  const [g, p] = quiet("medic"); put(g, p, 1, MID + 3, MID); for (const q of [[SIZE, p.y], [p.x, -SIZE], [p.x + 80, p.y + 80]]) { p.rest = 0; cast(g, p, ...q); const z = g.zones.at(-1); assert.ok(!g.terr[1][at(z.x, z.y)], "dirt"); }
  put(g, p, 0, MID + 5, MID); g.setTerr(0, MID * W + MID + 7, 0); wall(g, 0, MID + 7, MID); p.rest = 0; cast(g, p, mid(MID + 7), mid(MID)); const z = g.zones.at(-1); assert.notEqual(at(z.x, z.y), MID * W + MID + 7);
});

test("a stew pot gives one bowl to each person who comes by", () => {
  const [g, p] = quiet("cook"), q = g.addPlayer("b", "B", "gunner"), far = g.addPlayer("c", "C", "gunner"), low = g.addPlayer("d", "D", "gunner"); put(g, p, 0, MID + 5, MID); put(g, q, 0, MID + 6, MID); put(g, far, 0, MID + 16, MID); put(g, low, 1, MID + 2, MID); for (const z of [p, q, far, low]) z.fed = false;
  q.hp = far.hp = low.hp = 30; assert.ok(cast(g, p)); assert.equal(p.rest, SKILLS.cook.cd); run(g, 0.1); const hit = (z) => { const was = z.hp; g.hurtPlayer(z, 10); const lost = was - z.hp; z.hp = was; z.hurtAt = 0; return Math.round(lost); }; assert.equal(hit(q), 5); assert.equal(hit(far), 10, "too far away"); assert.equal(hit(low), 10, "not a layer away");
  run(g, SKILL.stew.time + 0.2); assert.ok(q.hp > 60 && q.hp < 80, String(q.hp)); assert.equal(hit(q), 10, "one bowl each"); put(g, far, 0, MID + 6, MID); run(g, 0.1); assert.equal(hit(far), 5, "but still one for whoever comes later"); run(g, SKILL.stew.stay); assert.equal(g.zones.length, 0);
  p.rest = 0; assert.ok(cast(g, p, q.x, q.y)); assert.equal(g.zones.length, 0); assert.equal(p.rest, SKILL.kit.cd); assert.equal(hit(q), 5, "or by hand");
});

test("a builder can mend one thing by hand, and never wastes the toolbox", () => {
  const [g, p] = quiet("builder"); put(g, p, 0, MID + 5, MID); const wall = g.addStruct("wall", 0, MID + 7, MID, true), far = g.addStruct("wall", 0, MID + 14, MID, true); assert.ok(!cast(g, p, wall.x, wall.y)); assert.ok(p.kit && !p.rest, "nothing to mend, so it stays in their hands");
  wall.hp = far.hp = 1; assert.ok(cast(g, p, wall.x, wall.y)); assert.ok(Math.abs(wall.hp - 1 - wall.max * SKILL.patch.one) < 0.01); assert.equal(p.rest, SKILL.kit.cd); assert.equal(g.zones.length, 0); p.rest = 0; wall.hp = wall.max; assert.ok(!cast(g, p, far.x, far.y)); assert.equal(far.hp, 1, "out of reach");
});

test("a gunner loads a friend they click, or else themselves", () => {
  const [g, p] = quiet("gunner"), q = g.addPlayer("b", "B", "medic"); for (const z of [p, q]) { g.arm(z, "rifle"); z.mag.rifle = 3; } put(g, p, 0, MID + 5, MID); put(g, q, 0, MID + 7, MID);
  assert.ok(cast(g, p, q.x, q.y)); assert.ok(q.buff.rapid > g.t && !(p.buff.rapid > g.t)); assert.equal(q.mag.rifle, WEAPONS.rifle.mag); assert.equal(p.mag.rifle, 3); assert.equal(p.rest, SKILLS.gunner.cd); p.rest = 0; assert.ok(cast(g, p, p.x - 200, p.y)); assert.ok(p.buff.rapid > g.t);
});

test("everybody's hands are full while they hold their item, and helpers put theirs to use", () => {
  for (const role of Object.keys(ROLES)) { const [g, p] = quiet(role); g.arm(p, "rifle"); p.mag.rifle = 5; put(g, p, 0, MID + 5, MID); g.command(p, ["q", 1]); assert.ok(p.kit, role); aim(g, p, p.x + 100, p.y, 1); run(g, 0.5); assert.equal(p.mag.rifle, 5, role); g.command(p, ["q", 0]); assert.ok(!p.kit && !p.rest, role); }
  for (const role of ["digger", "farmer", "gunner"]) { const [g, p] = quiet(role); p.bot = true; g.arm(p, "rifle"); put(g, p, 0, MID + 6, MID); for (let k = 0; k < 6; k++) { const e = g.spawnRobot("brute", 0, p.x + 120 + k * 4, p.y); e.hp = e.max = 1e5; e.stun = 1e9; } for (let k = 0; k < 40 && !p.rest; k++) { run(g, 0.25); p.hp = p.max; } assert.ok(p.rest > 0, role); }
});

test("helper bots use every ability in real games", () => {
  const used = new Set(); for (let seed = 1; seed <= 10 && used.size < 8; seed++) { const g = new World(seed * 31); Object.keys(ROLES).forEach((r, i) => g.addPlayer("b" + i, "Bot", r, true)); g.begin(); let w = 0, hurt = 1e9; while (g.phase !== "over" && g.wave < 9 && g.t < 1500) { if (g.wave !== w) { w = g.wave; hurt = g.t + 8; } if (g.t > hurt) { hurt = 1e9; for (const q of g.players.values()) if (!q.down) q.hp = Math.min(q.hp, q.max * 0.4); } /* a bad moment every wave, so healers have something to do */ g.step(0.05); for (const f of g.fx) if (f[0] === "skill") used.add(f[5]); g.fx = []; } } assert.deepEqual([...used].sort(), Object.keys(ROLES).sort());
});

test("F works right at the edge of a hatch, where rounding the position can land you just outside", () => {
  const g = new World(1, "outpost"), p = g.addPlayer("a", "A", "builder"), r = (v) => Math.round(v * 10) / 10, s = [...g.structs.values()].find((q) => q.k === "ladder");
  for (const [x, y, reach] of [[mid(MID), mid(MID), T * 2.9], [s.x, s.y, T * 1.3]]) for (let a = 0; a < 6.28; a += 0.01) {
    p.l = 0; p.x = p.inp.x = r(x + Math.cos(a) * (reach - 0.01)); p.y = p.inp.y = r(y + Math.sin(a) * (reach - 0.01)); g.command(p, ["f"]); assert.equal(p.l, 1, `angle ${a}`);
  }
});

test("walls, towers, turrets and coils have three tiers, each dearer and better than the last", () => {
  for (const chain of [["wall", "steel", "blast"], ["turret", "turret2", "turret3"], ["tesla", "tesla2", "tesla3"], ["tower", "tower2", "tower3"]]) for (let n = 1; n < 3; n++) {
    const [a, b] = [BUILD[chain[n - 1]], BUILD[chain[n]]], dps = (d) => (d.gun ? d.gun.dmg / d.gun.every : 0);
    assert.equal(b.from, chain[n - 1]); assert.ok(b.cost > a.cost && b.hp > a.hp && b.time > a.time); if (a.gun) assert.ok(dps(b) > dps(a) && b.gun.far > a.gun.far && b.gun.near > a.gun.near); if (a.zap) for (const n of ["dmg", "hits", "reach", "jump"]) assert.ok(b.zap[n] > a.zap[n], n); if (a.post) assert.ok(b.post.reach > a.post.reach && b.post.dmg > a.post.dmg && b.post.hurt < a.post.hurt);
  }
  // Held E walks one all the way up, one tier a press, and stops at the top.
  for (const [first, second, third] of [["wall", "steel", "blast"], ["turret", "turret2", "turret3"], ["tesla", "tesla2", "tesla3"], ["tower", "tower2", "tower3"]]) {
    const [g, p] = solo(); put(g, p, 0, MID, MID - 4); const s = wall(g, 0, MID, MID - 5, first), hold = (on) => aim(g, p, s.x, s.y, on);
    const press = () => { hold(0); run(g, 0.1); hold(2); run(g, 12); };
    press(); assert.equal(s.k, second); assert.equal(g.scrap, 500 - BUILD[second].cost); press(); assert.equal(s.k, third); assert.equal(s.hp, BUILD[third].hp);
    const left = 500 - BUILD[second].cost - BUILD[third].cost; press(); assert.equal(s.k, third); assert.equal(g.scrap, left, "nothing above the top");
    g.command(p, ["b", first, MID, MID - 5]); assert.equal(g.scrap, left);
    // Tiers cannot be skipped, and taking it down pays half of all of it, less than rebuilding ever costs.
    g.command(p, ["x", MID, MID - 5]); assert.equal(g.scrap, left + Math.floor((BUILD[first].cost + BUILD[second].cost + BUILD[third].cost) / 2));
    wall(g, 0, MID, MID - 5, first); const was = g.scrap; g.command(p, ["b", third, MID, MID - 5]); assert.equal(g.scrap, was, "no skipping");
  }
});

test("a turret on a wall upgrades by itself, keeps shooting meanwhile, and leaves the wall alone", () => {
  const [g, p] = solo(); put(g, p, 0, MID, MID - 4); wall(g, 1, MID - 3, MID - 3, "gen"); const i = (MID - 5) * W + MID, w = wall(g, 0, MID, MID - 5);
  const s = g.addStruct("turret", 0, MID, MID - 5, true, null, 3, true); g.command(p, ["b", "turret2", MID, MID - 5]);
  assert.ok(s.up && !w.up); g.command(p, ["b", "steel", MID, MID - 5]); assert.ok(w.up);
  g.phase = "wave"; g.timer = 0; const e = g.spawnRobot("brute", 0, s.x, s.y - T * 4); e.stun = 1e9; run(g, 1); assert.ok(e.hp < e.max, "still shoots"); e.hp = 0; g.robots.clear();
  g.command(p, ["i", p.x, p.y, s.x, s.y, 2]); run(g, 6); assert.equal(s.k, "turret2"); assert.equal(w.k, "steel"); assert.equal(g.structs.get(g.over[0][i]), s);
  // Cancelling an upgrade gives that part back whole.
  g.scrap = 500; g.command(p, ["b", "turret3", MID, MID - 5]); g.command(p, ["x", MID, MID - 5]); assert.equal(g.scrap, 500 + Math.floor((45 + 70) / 2)); assert.equal(g.over[0][i], 0); assert.equal(w.k, "steel");
});

test("in a wave, holding E only buys an upgrade you point at", () => {
  const [g, p] = solo(); put(g, p, 0, MID, MID - 4); const s = wall(g, 0, MID, MID - 5, "turret"); g.phase = "wave"; g.timer = 0; g.queue = []; g.spawnRobot("brute", 0, 100, 100).stun = 1e9;
  aim(g, p, s.x + T * 4, s.y, 2); run(g, 1); assert.equal(s.up, 0); aim(g, p, s.x, s.y, 0); run(g, 0.1); aim(g, p, s.x, s.y, 2); run(g, 1); assert.ok(s.up);
});

test("a coil hits as many robots as its tier says, and no further than it reaches", () => {
  for (const k of ["tesla", "tesla2", "tesla3"]) {
    const z = BUILD[k].zap, zapped = (gap) => { const [g] = solo(); g.phase = "wave"; g.timer = 0; wall(g, 1, MID - 3, MID - 3, "gen"); const s = g.addStruct(k, 0, MID + 5, MID, true), foes = Array.from({ length: 8 }, (_, i) => { const e = g.spawnRobot("brute", 0, s.x, s.y); e.hp = e.max = 1e6; e.at = [s.x + gap * T + e.r + (i % 4) * 12, s.y + (i > 3 ? 12 : 0)]; return e; });
      for (let i = 0; i < 30; i++) { for (const e of foes) [e.x, e.y] = e.at; g.step(0.05); if (foes.some((e) => e.hp < e.max)) break; } return foes.filter((e) => e.hp < e.max).length; };
    assert.equal(zapped(z.reach - 0.3), z.hits, k); assert.equal(zapped(z.reach + 0.3), 0, `${k} out of reach`);
  }
});

test("each tower tier shoots further, hits harder and covers you better, and keeps what is on its roof", () => {
  const stand = (k) => { const [g, p] = solo(); g.phase = "wave"; g.timer = 0; const s = k && g.addStruct(k, 0, MID, MID - 6, true); put(g, p, 0, MID, MID - 6); return [g, p, s]; };
  for (const k of [null, "tower", "tower2", "tower3"]) {
    const post = k ? BUILD[k].post : { reach: 1, dmg: 1, hurt: 1 }, [g, p] = stand(k); assert.equal(!!g.towerOf(p), !!k);
    const was = p.hp; g.hurtPlayer(p, 20); assert.ok(Math.abs(was - p.hp - 20 * post.hurt) < 1e-6, `${k} cover`);
    const hit = (tiles) => { const [h, q] = stand(k), e = h.spawnRobot("brute", 0, q.x + tiles * T, q.y); e.hp = e.max = 1e5; e.stun = 1e9; const x = e.x; q.own.set?.("rifle", 1); aim(h, q, x, e.y, 1); for (let i = 0; i < 40 && e.hp === e.max; i++) { e.x = x; h.step(0.05); } return e.max - e.hp; };
    const near = hit(3); assert.ok(near > 0, `${k} shoots`); (stand.near ||= {})[k] = near; if (k) assert.ok(Math.abs(near / stand.near[null] - post.dmg) < 0.05, `${k} damage ${near / stand.near[null]}`);
  }
  const [g, p, s] = stand("tower"), gun = g.addStruct("turret", 0, MID, MID - 6, true, null, 0, true); g.phase = "build"; g.timer = 99; g.scrap = 500;
  g.command(p, ["b", "tower2", MID, MID - 6]); assert.ok(s.up && g.towerOf(p) === s, "still a post while it goes up"); g.command(p, ["i", p.x, p.y, s.x, s.y, 2]); run(g, 6); assert.equal(s.k, "tower2"); assert.equal(g.structs.get(g.over[0][(MID - 6) * W + MID]), gun); assert.ok(g.towerOf(p));
});

test("every gun has its own reload, with no jumps, and ends as it began", async () => {
  const { WEAPONS: G } = await import("../src/defs.js"), { drill } = await import("../src/client/reload.js"), { MODELS } = await import("../src/client/models.js");
  for (const [k, w] of Object.entries(G)) if (w.mag) for (const n of new Set([1, w.mag])) {
    const d = drill(k, n), where = ([a, b, m]) => (a[0] === b[0] ? a[1].map((v, i) => v + (b[1][i] - v) * m) : null); let was;
    assert.ok(d.beats.length >= 2 && d.beats.every(([t]) => t > 0 && t < 1), k); assert.ok(MODELS[k + "body"], k);
    for (let i = 0; i <= 400; i++) {
      const q = d.at(i / 400), hands = [q.left, q.right].map((h) => h && where(h));
      assert.ok([...q.gun, q.left[2], ...q.left[0][1], ...q.left[1][1]].every(Number.isFinite), `${k} ${i}`);
      for (const [name] of q.parts) assert.ok(MODELS[name], name);
      if (was) { q.gun.forEach((v, j) => assert.ok(Math.abs(v - was.gun[j]) < 0.4, `${k} gun jumps at ${i / 400}`)); hands.forEach((h, s) => { if (h && was.hands[s]) assert.ok(Math.hypot(...h.map((v, j) => v - was.hands[s][j])) < 1.2, `${k} hand jumps at ${i / 400}`); }); }
      was = { gun: q.gun, hands };
    }
    assert.ok(d.at(0).gun.every((v) => !v) && d.at(1).gun.every((v) => Math.abs(v) < 1e-9), `${k} ends level`);
  }
  assert.equal(drill("shotgun", 4).beats.filter((b) => b[1] === "shellin").length, 4, "one shell for each one missing");
});

test("the reload on screen keeps time with the server, for you and for everybody watching", async () => {
  const { WEAPONS: G, ARMORER } = await import("../src/defs.js"), { follow, expect } = await import("../src/client/reload.js");
  for (const quick of [false, true]) {
    const p = { gun: "rifle", mag: 0, load: 0, at: 0 }, rate = (quick ? ARMORER.load : 1) / G.rifle.load; let last = 0, worst = 0;
    for (let t = 0; t < 1 / rate; t += 1 / 60) { if (t * 1000 - p.at >= 100) { p.at = t * 1000; p.load = Math.max(0.01, Math.round(t * rate * 100) / 100); } follow(p, t * 1000, 1 / 60, quick, 99); if (p.rl) { assert.ok(p.rl.at >= last, "never backwards"); last = p.rl.at; worst = Math.max(worst, Math.abs(last - t * rate)); } }
    assert.ok(worst < 0.12 && last > 0.9, `${worst} ${last}`); p.load = 0; for (let i = 0; i < 20; i++) follow(p, 2000 + i * 16, 1 / 60, quick, 99); assert.equal(p.rl, null);
  }
  // Yours starts at once, and stops again if the server never agrees.
  const p = { gun: "pistol", mag: 3, load: 0, at: 0 }; expect(p, 99); const t = p.asked; assert.ok(t); follow(p, t + 16, 0.016, false, 99); assert.ok(p.rl); follow(p, t + 600, 0.016, false, 99); assert.equal(p.rl, null);
  const full = { gun: "rifle", mag: 24, load: 0 }; expect(full, 99); assert.ok(!full.asked); const none = { gun: "rifle", mag: 2, load: 0 }; expect(none, 0); assert.ok(!none.asked);
  // Changing guns or going down ends it.
  const c = { gun: "rifle", mag: 0, load: 0.4, at: 0 }; follow(c, 0, 0.016, false, 99); assert.ok(c.rl.at >= 0.4); c.gun = "smg"; c.load = 0; follow(c, 16, 0.016, false, 99); assert.equal(c.rl, null);
});

test("each gun's muzzle is the open end of its barrel, and every hand is on the gun", async () => {
  const { GRIP, TIP, POSE, muzzleOf } = await import("../src/client/grips.js"), { model } = await import("../src/client/models.js"), { WEAPONS: G } = await import("../src/defs.js");
  for (const k of Object.keys(G)) if (G[k].mag) {
    const pts = Object.values(model(k === "pistol" ? k : k + "body")).flatMap((g) => { const p = g.attributes.position; return Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)]); });
    const end = Math.max(...pts.map((q) => q[0])), rim = pts.filter((q) => q[0] > end - 0.6).map((q) => q[1]), mid = (Math.max(...rim) + Math.min(...rim)) / 2;
    assert.ok(Math.abs(end - TIP[k][0]) < 1.5 && Math.abs(mid - TIP[k][1]) < 0.4, `${k}: barrel ends at ${end}, ${mid}`);
    const all = Object.values(model(k)).flatMap((g) => { g.computeBoundingBox(); return [g.boundingBox]; });
    for (const h of GRIP[k].slice(1)) assert.ok(all.some((b) => h.every((v, i) => v > b.min.getComponent(i) - 2.4 && v < b.max.getComponent(i) + 2.4)), `${k}: a hand is off the gun`);
    // Facing along x it is straight ahead and to the right. Turned a quarter, it turns with you. Jumping lifts it.
    const [x, y, h] = muzzleOf({}, k, 0, 0, 0), t = muzzleOf({ lift: 9 }, k, 0, 0, Math.PI / 2); assert.ok(Math.abs(x - (GRIP[k][0][0] + TIP[k][0]) * POSE.size) < 0.01 && y > 0); assert.ok(Math.abs(t[0] + y) < 0.01 && Math.abs(t[1] - x) < 0.01 && Math.abs(t[2] - h - 9) < 0.01);
  }
});

test("looking ahead always shows a gun's whole range and never loses the player", async () => {
  const { sight, leash } = await import("../src/client/sight.js"), { WEAPONS: G, BUILD: B, T: tile } = await import("../src/defs.js");
  const posts = [1, ...Object.values(B).filter((b) => b.post).map((b) => b.post.reach)];
  for (const [w, h] of [[1280, 720], [1920, 1080], [1024, 768], [2560, 1080]]) for (const [k, g] of Object.entries(G)) for (const reach of posts) {
    const near = Math.max(w / (30 * tile), h / (17.5 * tile)), { slide, zoom } = sight(g, reach, h, near);
    if (!g.look) { assert.deepEqual([slide, zoom], [0, 1], k); continue; }
    assert.ok(zoom <= g.look[1] && zoom >= 0.65, `${k} zoom ${zoom}`);
    const [, up] = leash(0, -slide, w, h, near * zoom), [, down] = leash(0, slide, w, h, near * zoom), H = h / near / zoom / 2;
    if (zoom > 0.65) assert.ok(-up + H * 1.36 >= g.range * reach * tile * 0.99 && down + H * 1.02 >= g.range * reach * tile * 0.99, `${k} at ${w}x${h} x${reach}: sees ${(-up + H * 1.36) / tile} up, ${(down + H * 1.02) / tile} down of ${g.range * reach}`);
  }
});

// Somebody with this gun up top or below, and robots standing still at these spots, in tiles from them. Fires until `shots` have gone.
const range = (gun, spots, shots = 1, l = 0, dig = true) => {
  const [g, p] = quiet("medic"); if (dig) g.terr[l].fill(0); g.arm(p, gun); g.ammo = 500; put(g, p, l, MID + 9, MID);
  const foes = spots.map(([x, y, k = "brute"]) => { const e = g.spawnRobot(k, l, p.x + x * T, p.y + y * T); e.x = p.x + x * T; e.y = p.y + y * T; e.hp = e.max = 1e6; e.stun = 1e9; e.face = Math.PI; return e; });
  const had = p.mag[gun] ?? WEAPONS[gun].mag; for (let i = 0; i < 200 && had - g.clip(p) < shots; i++) { aim(g, p, p.x + 5 * T, p.y, 1); g.step(0.05); }
  aim(g, p, p.x + 5 * T, p.y, 0); return { g, p, foes, lost: () => foes.map((e) => Math.round(1e6 - e.hp)) };
};

test("every better gun can be found, and has a sound, a model and a place in your hands", () => {
  assert.deepEqual([...BETTER].sort(), Object.keys(WEAPONS).filter((k) => !["pistol", "fists"].includes(k)).sort());
  for (const k of BETTER) assert.ok(LOOT.near.includes(k) || LOOT.town.includes(k), k);
});

test("a revolver shot goes through two robots and no more", () => {
  const { lost } = range("revolver", [[2, 0], [4, 0], [6, 0]]); assert.deepEqual(lost(), [44, 44, 0]);
});

test("nails slow robots on both layers for a moment, but not bosses", () => {
  for (const l of [0, 1]) { const { g, foes: [e] } = range("nailer", [[3, 0]], 1, l); assert.ok(e.chill > g.t, "layer " + l); run(g, 1.5); assert.ok(e.chill <= g.t, "it wears off"); }
  const { g, foes: [boss], lost } = range("nailer", [[3, 0, "boss"]]); assert.ok(lost()[0] > 0 && !(boss.chill > g.t));
  const { g: h, foes: [e] } = range("rifle", [[3, 0]]); assert.ok(!(e.chill > h.t), "other guns don't");
});

test("a machine gun slows you down in your hands, but not on your back", () => {
  const [g, p] = quiet("medic"), free = g.speedOf(p); g.arm(p, "lmg"); assert.ok(Math.abs(g.speedOf(p) / free - WEAPONS.lmg.walk) < 1e-9);
  p.kit = true; assert.equal(g.speedOf(p), free, "both guns are on your back"); p.kit = false; g.command(p, ["w", "pistol"]); assert.equal(g.speedOf(p), free);
});

test("a launcher drops small blasts where you aim, one grenade at a time", () => {
  const { g, p, lost } = range("launcher", [[5, 0], [5, 1], [5, 5]]); assert.deepEqual(lost(), [0, 0, 0], "still in the air"); run(g, 1);
  assert.deepEqual(lost(), [60, 60, 0]); assert.equal(g.clip(p), 5); assert.ok(WEAPONS.launcher.blast < WEAPONS.rocket.blast);
});

test("a Tesla gun's bolt jumps to robots nearby, ignores shields and stops at dirt", () => {
  const near = [[3, 0], [5, 0.5], [6.5, 2], [6.5, 4], [6.5, 6]], { lost } = range("arc", near); assert.deepEqual(lost(), [13, 13, 13, 13, 0], "four at most");
  assert.deepEqual(range("arc", [[3, 0], [3, 4]]).lost(), [13, 0], "too far to jump");
  assert.deepEqual(range("arc", [[3, 0, "shield"]]).lost(), [13]); assert.ok(range("rifle", [[3, 0, "shield"]]).lost()[0] < 16, "which stops a bullet");
  const [g, p] = quiet("medic"); g.terr[1].fill(0); g.arm(p, "arc"); put(g, p, 1, MID + 9, MID); const at = (x, y) => { const e = g.spawnRobot("brute", 1, 0, 0); e.x = p.x + x * T; e.y = p.y + y * T; e.hp = e.max = 1e6; e.stun = 1e9; return e; };
  const a = at(3, 0), b = at(3, 2); g.terr[1][(MID + 1) * W + MID + 12] = 1; aim(g, p, a.x, a.y, 1); g.step(0.05); assert.ok(a.hp < 1e6 && b.hp === 1e6, "dirt between them");
  const miss = quiet("medic"); miss[0].arm(miss[1], "arc"); put(miss[0], miss[1], 0, MID + 9, MID); aim(miss[0], miss[1], miss[1].x + 90, miss[1].y, 1); miss[0].step(0.05); assert.equal(miss[0].clip(miss[1]), WEAPONS.arc.mag - 1, "firing at nothing is fine");
});

test("every job says what it is best at up top and down below", () => {
  for (const r of ROLE_IDS) for (const k of ["up", "down"]) assert.ok(ROLES[r][k]?.length > 10 && ROLES[r][k].length < 60, `${r} ${k}`);
});

test("a gunner's hits slow robots in the tunnels, but not up top, and never bosses", () => {
  const walk = (role, l, k = "brute") => {
    const [g, p] = quiet(role); g.terr[l].fill(0); g.computeFlow(l); put(g, p, l, MID + 9, MID); const e = g.spawnRobot(k, l, (MID + 14) * T, (MID + 0.5) * T); e.hp = e.max = 1e6; e.hunt = e.raid = false; run(g, 0.2);
    g.hurtRobot(e, 1, p, p.x, p.y); const flag = e.chill > g.t, x = e.x, y = e.y; run(g, 1); const far = Math.hypot(e.x - x, e.y - y); run(g, 1); return { flag, far, after: e.chill > g.t };
  };
  const free = walk("medic", 1), held = walk("gunner", 1); assert.ok(!free.flag && held.flag && !held.after, "it wears off"); assert.ok(free.far > 10 && Math.abs(held.far / free.far - GUNNER.slow) < 0.08, `${held.far} of ${free.far}`);
  assert.ok(!walk("gunner", 0).flag); assert.ok(!walk("gunner", 1, "boss").flag);
});

test("a farmer gets double the food out of anything they open", () => {
  for (const [role, times] of [["farmer", 2], ["cook", 1]]) for (const code of [13, 9, 5]) {
    const [g, p] = solo(role); put(g, p, 0, MID + 5, MID); const i = MID * W + MID + 6; g.terr[0][i] = code; g.dug[0][i] = 0.999; const was = g.food; aim(g, p, mid(MID + 6), mid(MID), 2); g.step(0.05);
    assert.equal(g.terr[0][i], 0); assert.equal(g.food - was, TERR[code].food * times, `${role} ${code}`);
  }
});

test("the cook gets the extra meat from an animal, and the gunner no longer does", () => {
  const cut = (role) => { const [g, p] = solo(role); g.animals.clear(); put(g, p, 0, MID + 6, MID); const a = { id: 9999, k: "deer", x: p.x + 14, y: p.y, hp: 0, dead: 60, cut: 0, scared: 0, face: 0, vx: 0, vy: 0 }; g.animals.set(a.id, a); let n = 0; while (!p.meat && n++ < 200) { aim(g, p, a.x, a.y, 2); g.step(0.05); } return [p.meat, n]; };
  const [cook, fast] = cut("cook"), [gunner, slow] = cut("gunner"); assert.deepEqual([cook, gunner], [4, 3]); assert.ok(fast < slow);
});

test("a med bay heals twice as fast with a medic there who is on their feet", () => {
  const heal = (role, change = () => {}) => { const [g, p] = solo("builder"), q = g.addPlayer("b", "B", role); wall(g, 1, MID, MID + 4, "medbay"); wall(g, 1, MID + 4, MID + 4, "gen"); put(g, p, 1, MID, MID + 3); put(g, q, 1, MID + 1, MID + 3); p.fed = q.fed = false; p.hp = 20; change(g, q); run(g, 1); return p.hp - 20; };
  const plain = heal("builder"), aided = heal("medic"); assert.ok(Math.abs(plain - 14) < 1.5, String(plain)); assert.ok(Math.abs(aided - 28 - SKILL.heal.aura) < 2, String(aided));
  assert.ok(heal("medic", (g, q) => { q.hp = 0; q.down = 20; }) < 16, "not while down"); assert.ok(heal("medic", (g, q) => put(g, q, 0, MID + 1, MID + 3)) < 16, "not from up top");
});

test("searching the town is offered to people before a better suited helper bot", async () => {
  const { suggest } = await import("../src/tasks.js"), P = (id, role, bot) => ({ id, role, bot });
  assert.deepEqual(suggest(["town"], [P("a", "farmer", true), P("z", "medic", false)]).get("town"), ["z"]);
  assert.deepEqual(suggest(["town"], [P("a", "gunner", false), P("z", "farmer", false)]).get("town"), ["z"]);
  assert.deepEqual(suggest(["town", "harvest"], [P("z", "farmer", false), P("a", "farmer", true)]).get("town"), ["z"], "an idle bot does not take it either");
});

test("a helper cook goes hunting when there is no gunner to do it", () => {
  const g = new World(9); ["cook", "farmer"].forEach((r, i) => g.addPlayer("b" + i, r, r, true)); g.begin(); g.scrap = 400; let cooked = 0, last = 0;
  for (let i = 0; i < 170 * 20; i++) { g.step(0.05); if (g.meat < last) cooked += last - g.meat; last = g.meat; } assert.ok(cooked > 0);
});

test("a helper cook hunts beside a gunner while the crew meal is short, and hands it all over", () => {
  const g = new World(9); ["gunner", "cook", "farmer", "builder", "digger", "sparky"].forEach((r, i) => g.addPlayer("b" + i, r, r, true)); g.begin(); const c = g.players.get("b1"); let most = 0, before = 0;
  while (g.phase !== "wave" && g.t < 400) { g.step(0.05); most = Math.max(most, c.meat); if (g.phase !== "wave") before = c.meat; } assert.ok(most > 0, "the cook got meat"); assert.equal(before, 0, "none left in the pack");
});

test("every finished game leaves one note, with what broke The Hatch and nothing about who played", () => {
  const r = new Room("QXZV", 5, () => 0), notes = []; r.note = (n) => notes.push(n); r.target = 3;
  const a = join(r, 1, "medic"); r.message(a, '["name","Zebulon"]'); r.message(a, '["start"]');
  const g = r.world; g.startWave(); g.queue = [{ k: "scuttler", at: 1e9 }]; g.main.hp = 1; g.players.forEach((p) => (p.l = 1));
  const e = g.spawnRobot("scuttler", 0, g.main.x, g.main.y - 2 * T); e.hp = e.max = 1e9;
  for (let k = 0; k < 400 && r.state === "play"; k++) r.tick(0.05);
  for (let k = 0; k < 10; k++) r.tick(0.05);
  assert.equal(r.state, "over"); assert.equal(notes.length, 1);
  const n = notes[0]; assert.equal(n.how, "fell"); assert.equal(n.killer, "scuttler"); assert.equal(n.wave, 1); assert.equal(n.people, 1); assert.equal(n.helpers, 2); assert.deepEqual(n.jobs, { medic: 1 });
  assert.doesNotMatch(JSON.stringify(n), /Zebulon|QXZV|token/);
  r.close(a); assert.equal(notes.length, 1, "leaving the end screen is not leaving a game");
});

test("shells and bullets that hit The Hatch are put down to whoever fired them", () => {
  const g = new World(5); g.addPlayer("a", "A", "builder"); g.startWave(); g.players.get("a").l = 1;
  g.foe = "titan boss"; g.lob(0, 0, 0, g.main.x, g.main.y, 0.1, 60, 50); g.foe = "queen"; g.lob(0, 0, 0, g.main.x, g.main.y, 0.1, 60, 20); g.foe = null;
  run(g, 0.3); assert.ok(g.foes["titan boss"] > g.foes.queen && g.foes.queen > 0);
  g.startWave(); assert.deepEqual(g.foes, {}, "each wave starts a new count");
});

test("a win and the end after it are both noted, and dropping out is noted once a wave", () => {
  const r = new Room("TEST", 5, () => 0), notes = []; r.note = (n) => notes.push(n);
  let a = join(r, 1); r.message(a, '["start"]'); const g = r.world;
  r.close(a); a = join(r, 1); r.close(a); assert.deepEqual(notes.map((n) => n.how), ["left"]); assert.equal(notes[0].phase, "build");
  a = join(r, 1); g.phase = "won"; g.won = true; r.tick(0.05); r.message(a, '["more"]'); g.finish(); r.tick(0.05);
  assert.deepEqual(notes.map((n) => [n.how, n.dawn]), [["left", false], ["won", true], ["fell", true]]); assert.equal(new Set(notes.map((n) => n.run)).size, 1);
});

test("error reports are cut to known fields, and the browser to a name and number", () => {
  const phone = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1";
  const n = oopsNote(JSON.stringify({ kind: "error", message: "x".repeat(900), stack: "s".repeat(9000), wave: 3, map: "river", screen: "<b>", name: "Ann", touch: 1 }), phone);
  assert.equal(n.device, "Safari 19 on iPhone"); assert.equal(n.message.length, 300); assert.equal(n.stack.length, 1500); assert.equal(n.wave, 3); assert.equal(n.map, "river"); assert.equal(n.screen, undefined); assert.equal(n.touch, false); assert.ok(!("name" in n));
  for (const bad of ["", "nope", "null", "[]", '{"kind":"other"}']) assert.equal(oopsNote(bad, phone), null);
  assert.equal(device("Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36"), "Chrome 143 on Android"); assert.equal(device(""), "other on other");
});

// Gives the crew an upgrade the way a vote does.
const take = (g, id) => { g.vote = { cards: [id], by: new Map([["a", 0]]), left: 1, dirty: true }; g.closeVote(); };

test("every vote offers a new way to play while any are left, and nothing comes up too often", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const g = new World(seed); g.addPlayer("a", "Ann", "builder");
    const plans = UPGRADES.filter((u) => u.once).map((u) => u.id), seen = {};
    for (let k = 0; k < 40; k++) {
      g.endWave();
      const cards = g.vote?.cards || [];
      if (plans.some((id) => !g.taken[id])) assert.ok(cards.some((id) => plans.includes(id)), `vote ${k} has one`);
      assert.equal(new Set(cards).size, cards.length);
      for (const id of cards) assert.ok(!g.taken[id] || !plans.includes(id), `${id} only once`);
      if (!cards.length) break;
      g.command(g.players.get("a"), ["v", k % cards.length]);
      const id = cards[k % cards.length]; g.closeVote(); seen[id] = (seen[id] || 0) + 1;
      assert.deepEqual(g.taken, seen);
      g.phase = "rest"; g.won = true;
    }
    for (const u of UPGRADES) assert.equal(seen[u.id], u.once ? 1 : 3, u.id);
  }
});

test("helper bots leave the vote to people, and still vote when there are none", () => {
  for (const real of [true, false]) {
    const g = new World(3); g.addPlayer("a", "Ann", "builder", !real); for (let i = 0; i < 5; i++) g.addPlayer("b" + i, "Bot", ROLE_IDS[i], true);
    g.begin(); g.wave = 1; g.endWave(); g.vote.left = 99; run(g, 15);
    if (real) { assert.equal(g.vote.by.size, 0); g.command(g.players.get("a"), ["v", 2]); const id = g.vote.cards[2]; g.closeVote(); assert.equal(g.taken[id], 1); }
    else assert.ok(g.vote.by.size > 3);
  }
});

test("Live wire: only good walls near a working coil shock, as hard as that coil", () => {
  const [g] = solo(); g.phase = "wave"; g.wave = 1; g.queue = [{ k: "runner", at: 1e9 }];
  for (let x = 4; x < 14; x++) g.setTerr(0, MID * W + MID + x, 0);
  const coil = g.addStruct("tesla", 0, MID + 5, MID, true), near = wall(g, 0, MID + 8, MID, "steel"), far = wall(g, 0, MID + 12, MID, "steel"), weak = wall(g, 0, MID + 7, MID);
  const hit = (s) => { const e = g.spawnRobot("brute", 0, s.x + 20, s.y); e.hp = e.max = 1e4; e.cd = 0; g.t += 1; g.attack(e, s.cy * W + s.cx); g.robots.delete(e.id); return 1e4 - e.hp; };
  coil.off = false;
  assert.equal(hit(near), 0, "not before it is chosen");
  take(g, "live");
  assert.equal(hit(near), BUILD.tesla.zap.dmg);
  assert.equal(hit(far), 0); assert.equal(hit(weak), 0);
  { const crowd = [0, 1, 2, 3, 4, 5].map((k) => { const e = g.spawnRobot("brute", 0, near.x + 20 + k * 20, near.y); e.hp = e.max = 1e4; return e; }); hit(near); assert.equal(crowd.filter((e) => e.hp < 1e4).length, BUILD.tesla.zap.hits - 1, "and those behind it, as many as the coil reaches"); for (const e of crowd) g.robots.delete(e.id); }
  coil.off = true; assert.equal(hit(near), 0, "no power"); coil.off = false;
  const jam = g.spawnRobot("jammer", 0, coil.x, coil.y); g.jam = [jam]; assert.equal(hit(near), 0, "jammed");
  g.robots.delete(jam.id); assert.equal(hit(near), BUILD.tesla.zap.dmg);
});

test("Tunnel rats: harder hits below only, and part of each wave digs in without adding robots", () => {
  const [g, p] = solo(); const base = g.power(p);
  take(g, "rats"); assert.equal(g.power(p), base); p.l = 1; assert.equal(g.power(p), base * PLAN.rats.dmg);
  const wave = (rats) => { const w = new World(9); for (let i = 0; i < 6; i++) w.addPlayer("b" + i, "Bot", ROLE_IDS[i], true); w.computeFlow(0); w.computeFlow(1); w.wave = 6; if (rats) w.taken.rats = 1; w.planWave(); w.event = null; w.startWave(); return w; };
  const a = wave(false), b = wave(true), below = b.queue.filter((q) => q.below);
  assert.equal(a.queue.length, b.queue.length); assert.equal(a.queue.filter((q) => q.below).length, 0);
  assert.ok(below.length > 2 && below.length <= PLAN.rats.most && below.every((q) => PLAN.rats.kinds.includes(q.k)));
  assert.ok(b.burrow(below[0])); assert.ok([...b.robots.values()].some((e) => e.l === 1));
  b.removeStruct(b.hole); assert.equal(b.burrow(below[1]), false, "sealed, so they walk");
});

test("Scrap rounds: ammo first, then spare scrap, and only those shots hit harder", () => {
  const [g, p] = solo(); g.queue = []; g.timer = 1e4;
  const load = () => { p.mag.rifle = 0; p.load = 0; g.reload(p); while (p.load > 0) g.updateLoad(p, 0.05); return p.mag.rifle; };
  const mag = WEAPONS.rifle.mag;
  g.ammo = 0; assert.ok(g.dry(Object.assign(p, { mag: { rifle: 0 } })));
  take(g, "slugs"); assert.ok(!g.dry(p));
  assert.equal(load(), mag); assert.equal(g.ammo, 0); assert.equal(g.scrap, 500 - Math.ceil(mag / PLAN.slugs.per)); assert.ok(p.slugs.has("rifle"));
  g.scrap = PLAN.slugs.floor + 2; assert.equal(load(), Math.min(mag, 2 * PLAN.slugs.per)); assert.equal(g.scrap, PLAN.slugs.floor);
  p.mag.rifle = 0; assert.ok(g.dry(p), "the last scrap is left alone");
  g.ammo = 100; g.scrap = 500; assert.equal(load(), mag); assert.equal(g.ammo, 100 - mag); assert.equal(g.scrap, 500); assert.ok(!p.slugs.has("rifle"));
  const shot = (slug) => { slug ? p.slugs.add("rifle") : p.slugs.delete("rifle"); const e = g.spawnRobot("brute", 0, p.x + 60, p.y); e.hp = e.max = 1e4; p.inp.ax = e.x; p.inp.ay = e.y; g.shoot(p); g.robots.delete(e.id); return 1e4 - e.hp; };
  const spread = WEAPONS.rifle.spread; WEAPONS.rifle.spread = 0;
  try { const plain = shot(false); assert.ok(plain > 0); assert.ok(Math.abs(shot(true) - plain * PLAN.slugs.dmg) < 0.01); } finally { WEAPONS.rifle.spread = spread; }
});

test("Last stand: turrets fire faster the lower The Hatch is", () => {
  const shots = (left, on) => {
    const [g, p] = solo(); g.terr[0].fill(0); g.addStruct("gen", 1, MID - 3, MID - 3, true); p.l = 1; p.x = p.inp.x = mid(MID); p.y = p.inp.y = mid(MID + 1);
    const s = g.addStruct("turret", 0, MID + 5, MID, true, null, 0); if (on) take(g, "stand");
    g.main.hp = g.main.max * left; let n = 0;
    const e = g.spawnRobot("brute", 0, s.x + 60, s.y); e.hp = e.max = 1e7; e.stun = 1e9; g.updateStructs(0.05); g.fx = [];
    for (let i = 0; i < 400; i++) { g.t += 0.05; g.updateStructs(0.05); n += g.fx.filter((f) => f[0] === "t").length; g.fx = []; }
    return n;
  };
  const plain = shots(0.1, false);
  assert.equal(shots(1, true), plain, "nothing extra at full health");
  assert.ok(shots(0.1, true) > plain * 1.5, `${shots(0.1, true)} against ${plain}`);
});

test("Pop-up mines come back, and pay nothing while they do", () => {
  const go = (on) => { const [g] = solo(); g.timer = 1e4; g.terr[0].fill(0); if (on) take(g, "mines"); const s = g.addStruct("mine", 0, MID + 6, MID, true), e = g.spawnRobot("brute", 0, s.x, s.y); e.hp = e.max = 1e6; e.stun = 1e9; g.updateStructs(0.05); assert.ok(e.hp < 1e6); g.robots.clear(); return [g, s]; };
  { const [g, s] = go(false); assert.ok(!g.structs.has(s.id)); }
  const [g, s] = go(true); assert.ok(g.structs.has(s.id) && s.done < 1);
  run(g, PLAN.mines.back - 2); assert.ok(s.done < 1); run(g, 3); assert.equal(s.done, 1); assert.equal(s.hp, s.max);
  const e = g.spawnRobot("brute", 0, s.x, s.y); e.hp = e.max = 1e6; e.stun = 1e9; run(g, 0.1); assert.ok(e.hp < 1e6, "it works again"); g.robots.clear();
  const p = g.players.get("a"), was = g.scrap; p.x = p.inp.x = s.x + T; p.y = p.inp.y = s.y; g.command(p, ["x", s.cx, s.cy]); assert.ok(!g.structs.has(s.id)); assert.equal(g.scrap, was);
});

test("people who join late are told the upgrades, and everyone else when one is chosen", () => {
  const [g] = solo(); g.delta(); take(g, "live"); assert.deepEqual(g.delta().U, { live: 1 }); assert.equal(g.delta().U, undefined); assert.deepEqual(g.full().U, { live: 1 });
});
