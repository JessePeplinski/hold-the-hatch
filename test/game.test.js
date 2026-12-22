import { test } from "node:test";
import assert from "node:assert/strict";
import { World } from "../src/sim.js";
import { Room, cleanName } from "../src/room.js";
import { W, T, MID, BUILD, ROLE_IDS } from "../src/defs.js";

const mid = (c) => (c + 0.5) * T;
const run = (g, s) => { for (let i = 0; i < s * 20; i++) g.step(0.05); };
const solo = (role = "builder") => { const g = new World(4); const p = g.addPlayer("a", "Ann", role); g.scrap = 500; g.food = 50; return [g, p]; };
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
  for (const m of [["b", "main", MID, MID - 5], ["b", "__proto__", 3, 3], ["b", "wall", 1.5, "x"], ["i", NaN, 1, 1, 1, 1], ["i", null], ["x", -1, 9e9], ["v", 0], ["v", "constructor"], []]) g.command(p, m);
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
  for (const l of [0, 1]) { assert.deepEqual([...v.terr[l]], [...g.terr[l]]); assert.deepEqual([...v.grid[l]], [...g.grid[l]]); }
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
