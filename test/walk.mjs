// How people walk: steps a second, how far planted feet slide, and a strip of frames of each, for the person walking and a friend, in real Chrome: npm run build, then node test/walk.mjs
// The real room code runs in here behind a stand-in connection, so no server is needed. "look" only takes the pictures and prints the numbers.
import { launch } from "./chrome.mjs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { Room } from "../src/room.js";
import { MID, T, W } from "../src/defs.js";
await mkdir("shots", { recursive: true });
const look = process.argv.includes("look"), tag = look ? "-look" : "";
const b = await launch(), errors = [], types = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", woff2: "font/woff2", mp3: "audio/mpeg", jpg: "image/jpeg" };
const check = (ok, what) => { if (!ok && !look) throw new Error(what); console.log(ok ? "ok" : "BAD", what); };
const room = new Room("TEST", 11); room.target = 2;
async function open(path) {
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 })).newPage(); p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.route("http://localhost:9/**", async (r) => { const path = new URL(r.request().url()).pathname.slice(1); if (path === "api/room") return r.fulfill({ json: { code: "TEST" } }); const f = path.includes(".") ? path : "index.html"; try { await r.fulfill({ body: await readFile("dist/" + f), contentType: types[f.split(".").pop()] || "application/octet-stream" }); } catch { await r.fulfill({ status: 404 }); } });
  await p.routeWebSocket(/api\/room/, (ws) => { const conn = { send: (s) => { try { ws.send(s); } catch {} }, close: () => ws.close() }; room.open(conn); ws.onMessage((m) => room.message(conn, m)); ws.onClose(() => room.close(conn)); });
  await p.goto("http://localhost:9/" + path); return p;
}
const timer = setInterval(() => room.tick(0.05), 50), mid = (c) => (c + 0.5) * T;
const a = await open(""); await a.click("#enter"); await a.waitForSelector("#lobby:not([hidden])"); await a.selectOption("#mapPick", "field"); await a.click("#jobTiles [data-role=gunner]"); await a.click("#start");
await a.waitForSelector("#hud:not([hidden])"); await a.waitForTimeout(400);
const g = room.world, me = [...g.players.values()].find((q) => !q.bot);
const w = await open("TEST"); await w.click("#enter"); await w.waitForTimeout(500); await w.click("#jobTiles [data-role=builder]"); if (await w.isVisible("#jump")) await w.click("#jump"); await w.waitForSelector("#hud:not([hidden])"); await w.waitForTimeout(400);
const other = [...g.players.values()].find((q) => !q.bot && q !== me);
g.phase = "build"; g.timer = 1e4; for (let y = -6; y <= 6; y++) for (let x = 3; x <= 26; x++) g.setTerr(0, (MID + y) * W + MID + x, 0);
const put = (q, x, y) => { q.l = 0; q.x = q.inp.x = x; q.y = q.inp.y = y; q.warp++; };
await a.waitForTimeout(6000); // the banner goes first
// Notes where both of the walker's boots are drawn on every frame, and keeps a close-up of some of those frames.
for (const p of [a, w]) await p.evaluate((id) => {
  const { R } = window.__hatch(), put = R.put, player = R.player; let on = null; window.log = null;
  R.player = function (q, ...o) { on = q.id === id ? { t: performance.now(), x: q.rx, y: q.ry, floor: q.floor || 0, boots: [] } : null; const v = player.call(this, q, ...o); if (on && window.log) { window.log.push(on); const n = window.log.length; if (window.snap && n % 2 && window.snap.n < 16) window.snap.at = this.screen(q.rx, q.ry, 24); } on = null; return v; };
  R.put = function (name, m, ...o) { if (on && name === "boot") on.boots.push(m.toArray()); return put.call(this, name, m, ...o); };
  const world = [...document.querySelectorAll("canvas")].find((c) => c.getContext("webgl2")), S = 190;
  const loop = () => { requestAnimationFrame(loop); const s = window.snap; if (!s?.at) return; const r = world.width / innerWidth, z = 85 * r; s.c.getContext("2d").drawImage(world, s.at[0] * r - z / 2, s.at[1] * r - z / 2, z, z, (s.n % 8) * S, Math.floor(s.n / 8) * S, S, S); s.n++; s.at = null; };
  window.strip = () => { const c = document.createElement("canvas"); c.width = S * 8; c.height = S * 2; window.snap = { c, n: 0 }; }; requestAnimationFrame(loop);
}, me.id);
// A boot's heel and toe, on the ground: the lower one is what the weight is on.
const measure = (log) => {
  const slides = [], ends = [[-1.9, -1.9], [3.1, -1.9]], spot = (m, [x, y]) => [m[0] * x + m[4] * y + m[12], m[1] * x + m[5] * y + m[13], m[2] * x + m[6] * y + m[14]];
  const secs = (log.at(-1).t - log[0].t) / 1000, went = log.slice(1).reduce((n, f, i) => n + Math.hypot(f.x - log[i].x, f.y - log[i].y), 0), dx = log.at(-1).x - log[0].x, dy = log.at(-1).y - log[0].y, far = Math.hypot(dx, dy) || 1;
  let steps = 0, front = 0; // a step is one foot passing the other
  for (const f of log) { const [p, q] = f.boots, d = ((p[12] - q[12]) * dx + (p[14] - q[14]) * dy) / far; if (Math.abs(d) > 2 && Math.sign(d) !== front) { if (front) steps++; front = Math.sign(d); } }
  for (let i = 1; i < log.length; i++) for (const s of [0, 1]) {
    const was = ends.map((e) => spot(log[i - 1].boots[s], e)), now = ends.map((e) => spot(log[i].boots[s], e)), k = now[0][1] < now[1][1] ? 0 : 1, moved = Math.hypot(log[i].x - log[i - 1].x, log[i].y - log[i - 1].y);
    if (moved > 0.5 && now[k][1] - log[i].floor < 0.3 && was[k][1] - log[i - 1].floor < 0.3) slides.push(Math.hypot(now[k][0] - was[k][0], now[k][2] - was[k][2]) / moved);
  }
  slides.sort((p, q) => p - q); return { rate: steps / secs, speed: went / secs, slide: slides[Math.floor(slides.length / 2)] ?? 1, down: slides.length / (log.length - 1) / 2 };
};
const key = (k, on) => (on ? a.keyboard.down(k) : a.keyboard.up(k));
for (const [name, keys, gun, aim, right] of [["run", ["KeyD"], "rifle", [200, 0], 1], ["down", ["KeyD"], "rifle", [40, 200], 1], ["back", ["KeyA"], "rifle", [200, 0], 0], ["slow", ["KeyD"], "lmg", [200, 0], 1]]) {
  const x = mid(MID + (right ? 6 : 24)); put(me, x, mid(MID)); put(other, mid(MID + 15), mid(MID + 4)); me.own = new Set([gun]); me.gun = gun; await a.waitForTimeout(500);
  await a.mouse.move(640 + aim[0], 360 + aim[1]); await a.waitForTimeout(300);
  for (const k of keys) await key(k, true); await a.waitForTimeout(500);
  for (const p of [a, w]) await p.evaluate(() => { window.strip(); window.log = []; });
  await a.waitForTimeout(1700); const logs = await Promise.all([a, w].map((p) => p.evaluate(() => { const l = window.log; window.log = null; return [l, window.snap.c.toDataURL()]; })));
  for (const k of keys) await key(k, false);
  for (const [i, [log, png]] of logs.entries()) {
    const who = i ? "a friend" : "you", m = measure(log); await writeFile(`shots/walk-${name}-${i ? "friend" : "you"}${tag}.png`, Buffer.from(png.split(",")[1], "base64"));
    check(m.rate > 2.5 && m.rate < 5.6, `${name}, seen by ${who}: ${m.rate.toFixed(1)} steps a second at speed ${m.speed.toFixed(0)}`);
    check(m.slide < 0.3, `${name}, seen by ${who}: planted feet slide ${(m.slide * 100).toFixed(0)}% of the way, on the ground ${(m.down * 100).toFixed(0)}% of the time`);
  }
}
// Standing still, the feet stay put.
await a.waitForTimeout(700); await a.evaluate(() => (window.log = [])); await a.waitForTimeout(500);
const still = await a.evaluate(() => window.log.map((f) => f.boots.map((m) => [m[12], m[13], m[14]]).flat())); check(still.length > 5 && still[0].every((v, i) => Math.abs(v - still.at(-1)[i]) < 0.05), "feet are still when you are");
clearInterval(timer); await b.close();
console.log(errors.length ? "PAGE ERRORS\n" + [...new Set(errors)].join("\n") : "no page errors"); process.exit(errors.length ? 1 : 0);
