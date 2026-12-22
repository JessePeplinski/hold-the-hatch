import { test } from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/sim.js";
import { Room, cleanName } from "../src/room.js";
import { W, T, MID, BUILD, ROLE_IDS, WEAPONS, BOSSES, BOTS, RACK, FINDS } from "../src/defs.js";

const mid = (c) => (c + 0.5) * T;
const run = (g, s) => { for (let i = 0; i < s * 20; i++) g.step(0.05); };
const solo = (role = "builder") => { const g = new World(4); const p = g.addPlayer("a", "Ann", role); g.arm(p, "rifle"); g.scrap = 500; g.food = 50; return [g, p]; };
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
  assert.equal(g.scrap, 500 - BUILD.steel.cost / 2);
});

test("digging pays scrap and diggers are faster", () => {
  const time = (role) => { const [g, p] = solo(role); put(g, p, 1, MID, MID - 4); const i = (MID - 5) * W + MID; g.terr[1][i] = 4; g.command(p, ["i", p.x, p.y, mid(MID), mid(MID - 5), 2]); let n = 0; while (g.terr[1][i] && n < 200) { g.step(0.05); n++; } assert.ok(g.scrap > 500); return n; };
  assert.ok(time("digger") * 2 < time("medic"));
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

test("generators power turrets and too many turrets slow down", () => {
  const [g, p] = solo(); put(g, p, 1, MID, MID + 3);
  for (let k = 0; k < 6; k++) wall(g, 0, MID - 3 + k, MID - 5, "turret");
  g.step(0.05); assert.deepEqual([g.supply, g.demand], [6, 12]);
  wall(g, 1, MID + 4, MID + 4, "gen"); g.step(0.05); assert.equal(g.supply, 14);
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
  for (const k of ["gate", "tower", "tesla"]) { assert.equal(no(k, 0), null); assert.equal(no(k, 1), "Surface only"); }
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
  while (g.stew < 2) g.step(0.05); assert.deepEqual(g.delta().ml, [2, 3, 0]); run(g, 5); assert.equal(g.stew, 4);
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
  for (const roles of [["gunner", "farmer"], ["gunner", "sparky", "builder"]]) {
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
  const shoots = (rot) => { const [g] = solo(); g.phase = "wave"; g.timer = 0; const s = g.addStruct("turret", 0, MID + 6, MID, true, null, rot); wall(g, 1, MID - 3, MID - 3, "gen"); const e = g.spawnRobot("brute", 0, s.x + T * 9, s.y); for (let i = 0; i < 20; i++) { e.x = s.x + T * 9; e.y = s.y; g.step(0.05); } return e.hp < e.max; };
  assert.equal(shoots(0), true); assert.equal(shoots(2), false);
});

test("weapons are crafted at the hatch, and each one hurts", () => {
  const [g, p] = solo(); put(g, p, 0, MID, MID - 12); g.command(p, ["g", "shotgun"]); assert.ok(!p.own.has("shotgun"), "too far from the hatch");
  g.command(p, ["w", "rocket"]); assert.equal(p.gun, "rifle", "cannot hold what you do not own");
  put(g, p, 0, MID, MID - 3); g.scrap = 2000;
  g.command(p, ["g", "pistol"]); assert.ok(!p.own.has("pistol"), "pistols only come from the rack");
  for (const k of Object.keys(WEAPONS)) {
    if (WEAPONS[k].cost) g.command(p, ["g", k]); else g.arm(p, k);
    assert.equal(p.gun, k); p.cd = 0;
    const far = WEAPONS[k].melee ? 50 : 110, e = g.spawnRobot("brute", 0, p.x, p.y - far); e.still = 99; let n = 0;
    while (e.hp === e.max && n++ < 40) { e.x = p.x; e.y = p.y - far; aim(g, p, e.x, e.y, 1); g.step(0.05); }
    assert.ok(e.hp < e.max, k + " does damage"); g.robots.delete(e.id);
  }
});

test("you start with a wrench and arm yourself at the rack, one better gun each", () => {
  const g = new World(4), [p, q] = ["a", "b"].map((id) => g.addPlayer(id, id, "builder")); g.addPlayer("c", "c", "medic"); g.addPlayer("d", "d", "medic"); g.begin();
  assert.equal(p.gun, "wrench"); assert.equal(g.rack.length, 2, "one better gun for every three people, rounded up");
  const [k, other] = g.rack; put(g, p, 0, MID - 5, MID - 5); g.command(p, ["k", k]); assert.equal(p.gun, "wrench", "too far away");
  put(g, p, 1, RACK.cx + 1, RACK.cy); g.command(p, ["k", k]); assert.equal(p.gun, "wrench", "not from underground"); put(g, p, 0, RACK.cx + 1, RACK.cy); put(g, q, 0, RACK.cx, RACK.cy + 1);
  g.command(p, ["k", k]); assert.equal(p.gun, k); assert.deepEqual([...p.own].sort(), ["pistol", k].sort()); assert.ok(!g.rack.includes(k));
  g.command(p, ["k", other]); assert.ok(!p.own.has(other), "only one each"); g.command(q, ["k", k]); assert.equal(q.gun, "wrench", "it is gone");
  g.scrap = 100; put(g, q, 0, RACK.cx + 1, RACK.cy + 1); g.command(q, ["g", "band"]); assert.equal(q.band, 3, "you can craft from any side of the rack");
  g.command(q, ["k", "pistol"]); assert.equal(q.gun, "pistol", "pistols never run out"); g.command(q, ["k", "__proto__"]);
  g.phase = "wave"; g.endWave(); g.command(p, ["k", other]); assert.equal(p.gun, other, "another pick after a wave");
});

test("everyone starts on the surface beside the hatch, with the rack off the concrete", () => {
  const g = new World(4), c = mid(MID);
  for (const r of ROLE_IDS) { const p = g.addPlayer(r, r, r); assert.equal(p.l, 0); assert.ok(Math.hypot(p.x - c, p.y - c) < 3 * T); }
  assert.equal(RACK.l, 0); assert.ok(Math.max(Math.abs(RACK.cx - MID), Math.abs(RACK.cy - MID)) >= 6);
});

test("the rack blocks building and robots cannot chew through it", () => {
  const [g, p] = solo(); 
  const { cx, cy, l } = RACK, i = cy * W + cx; put(g, p, l, cx + 1, cy + 1); g.command(p, ["b", "wall", cx, cy]); assert.equal(g.grid[l][i], 0); g.step(0.5); assert.equal(g.flow[l][i], Infinity); assert.notEqual(g.terr[1][i], 10, "only one rack");
  const e = g.spawnRobot("driller", 0, mid(RACK.cx + 1), mid(RACK.cy)); run(g, 5); assert.equal(g.terr[0][RACK.cy * W + RACK.cx], 10); assert.ok(e);
});

test("found guns go to whoever dug them up, spares and bot finds go on the rack", () => {
  const [g, p] = solo(), b = g.addPlayer("z", "Dot", "digger", true); g.rand = () => 0;
  g.find(p, 9); assert.equal(g.rack.length, 1, "already owns a rifle, so it is shared");
  p.own.delete("rifle"); g.find(p, 8); assert.ok(p.own.has("rifle")); g.find(b, 5); assert.equal(g.rack.length, 2); assert.equal(b.own.size, 1);
  g.find(p, 1); g.rand = () => 0.99; g.find(p, 8); assert.equal(g.rack.length, 2); assert.ok(FINDS[8].odds < 0.99);
});

test("helper bots arm themselves but leave the better guns for people", () => {
  const g = new World(4); const p = g.addPlayer("a", "Ann", "builder"); for (let k = 0; k < 5; k++) g.addPlayer("b" + k, "B" + k, ROLE_IDS[k], true);
  g.begin(); const had = [...g.rack]; run(g, 20);
  for (const q of g.players.values()) if (q !== p) assert.ok(q.own.has("pistol"), q.role + " got a gun");
  for (const k of had) assert.ok(g.rack.includes(k)); assert.equal(p.gun, "wrench");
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
