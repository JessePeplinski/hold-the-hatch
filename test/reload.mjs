// Every gun's reload, seen by the person doing it and by somebody watching, in real Chrome: npm run build, then node test/reload.mjs
// The real room code runs in here behind a stand-in connection, so no server is needed.
import { launch } from "./chrome.mjs";
import { mkdir, readFile } from "node:fs/promises";
import { Room } from "../src/room.js";
import { WEAPONS, MID, T, W } from "../src/defs.js";
import { drill } from "../src/client/reload.js";
await mkdir("shots", { recursive: true });
const b = await launch(), errors = [], types = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", woff2: "font/woff2", mp3: "audio/mpeg", jpg: "image/jpeg" };
const check = (ok, what) => { if (!ok) throw new Error(what); console.log("ok", what); };
const room = new Room("TEST", 11); room.target = 2;
async function open(path) {
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage(); p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.route("http://localhost:9/**", async (r) => { const path = new URL(r.request().url()).pathname.slice(1); if (path === "api/room") return r.fulfill({ json: { code: "TEST" } }); const f = path.includes(".") ? path : "index.html"; try { await r.fulfill({ body: await readFile("dist/" + f), contentType: types[f.split(".").pop()] || "application/octet-stream" }); } catch { await r.fulfill({ status: 404 }); } });
  await p.routeWebSocket(/api\/room/, (ws) => { const conn = { send: (s) => { try { ws.send(s); } catch {} }, close: () => ws.close() }; room.open(conn); ws.onMessage((m) => room.message(conn, m)); ws.onClose(() => room.close(conn)); });
  await p.goto("http://localhost:9/" + path); return p;
}
const timer = setInterval(() => room.tick(0.05), 50), mid = (c) => (c + 0.5) * T;
const a = await open(""); await a.click("#enter"); await a.waitForSelector("#lobby:not([hidden])"); await a.selectOption("#mapPick", "field"); await a.click("#jobTiles [data-role=gunner]"); await a.click("#start"); // not an Armorer, who would speed it up
 await a.waitForSelector("#hud:not([hidden])"); await a.waitForTimeout(400);
const g = room.world, me = [...g.players.values()].find((q) => !q.bot);
const w = await open("TEST"); await w.click("#enter"); await w.waitForTimeout(500); await w.click("#jobTiles [data-role=builder]"); if (await w.isVisible("#jump")) await w.click("#jump"); await w.waitForSelector("#hud:not([hidden])"); await w.waitForTimeout(400);
const other = [...g.players.values()].find((q) => !q.bot && q !== me);
g.phase = "build"; g.timer = 1e4; for (let y = -5; y <= 5; y++) for (let x = 5; x <= 17; x++) g.setTerr(0, (MID + y) * W + MID + x, 0);
const put = (q, x, y) => { q.l = 0; q.x = q.inp.x = x; q.y = q.inp.y = y; q.warp++; }; put(me, mid(MID + 11), mid(MID)); put(other, mid(MID + 11) - 130, mid(MID)); await a.waitForTimeout(6000); // the banner goes first
// Records what each browser draws, every frame.
for (const p of [a, w]) await p.evaluate((id) => {
  const h = window.__hatch(); window.log = []; window.beats = []; window.fell = 0; const on = h.R.onBeat; h.R.onBeat = (q, s) => { if (q.id === id) window.beats.push(s); on(q, s); };
  const tick = () => { const q = window.__hatch().V.players.get(id); if (q?.rl) window.log.push([performance.now(), q.rl.at, q.load]); window.fell = Math.max(window.fell, h.R.chunks.filter((c) => c.k).length); requestAnimationFrame(tick); }; tick();
}, me.id);
const only = process.argv.slice(2).filter((k) => WEAPONS[k]), left = process.argv.includes("left"); // node test/reload.mjs rifle pistol left
const turn = only.length ? only : Object.keys(WEAPONS).filter((k) => WEAPONS[k].mag);
for (const k of turn) {
  const G = WEAPONS[k]; me.own = new Set([k]); me.gun = k; me.load = 0; me.mag[k] = G.mag; g.ammo = 200;
  await a.waitForFunction((k) => window.__hatch().me.gun === k && !window.__hatch().me.rl, k);
  const at = await a.evaluate(([x, y]) => window.__hatch().R.screen(x, y), left ? [me.x - 130, me.y + 90] : [me.x + 150, me.y + 50]); await a.mouse.move(...at); await a.waitForTimeout(500);
  for (const p of [a, w]) await p.evaluate(() => { const { R } = window.__hatch(); R.chunks = R.chunks.filter((c) => !c.k); window.log = []; window.beats = []; window.fell = 0; });
  me.mag[k] = 0; const n = G.use ? Math.min(G.mag, Math.floor(200 / G.use)) : G.mag;
  await Promise.all([a, w].map(async (p, i) => { for (const [j, t] of [0.2, 0.36, 0.5, 0.66, 0.8].entries()) {
    await p.waitForFunction(([id, t]) => window.__hatch().V.players.get(id)?.rl?.at >= t, [me.id, t], { polling: "raf" });
    const [x, y] = await p.evaluate((id) => { const { R, V } = window.__hatch(), q = V.players.get(id); return R.screen(q.rx, q.ry, 18); }, me.id);
    await p.screenshot({ path: `shots/reload-${k}-${i ? "watcher" : "self"}${left ? "-left" : ""}-${j}.png`, clip: { x: Math.max(0, x - 80), y: Math.max(0, y - 75), width: 160, height: 140 } });
  } }));
  for (const p of [a, w]) await p.waitForFunction((id) => !window.__hatch().V.players.get(id).rl, me.id);
  const want = drill(k, n).beats.filter((q) => q[1]).map((q) => q[1]).join(), dropped = drill(k, n).beats.some((q) => q[2]);
  for (const [p, who] of [[a, "you"], [w, "a friend"]]) {
    const got = await p.evaluate(() => ({ log: window.log, beats: window.beats.join(), fell: window.fell })), took = (got.log.at(-1)[0] - got.log[0][0]) / 1000;
    check(got.beats === want, `${k}, seen by ${who}: ${got.beats}`); check(got.log.every((q, i) => !i || q[1] >= got.log[i - 1][1]), `${k}, seen by ${who}: never runs backwards`);
    check(Math.abs(took - G.load) < 0.35, `${k}, seen by ${who}: took ${took.toFixed(2)}s, the rules say ${G.load}s`); check(!!got.fell === dropped, `${k}, seen by ${who}: ${dropped ? "drops the old one" : "drops nothing"}`);
  }
  check(me.mag[k] === n, `${k}: ${n} loaded`);
}
// R starts yours before the server answers.
if (!only.length) {
  me.own = new Set(["rifle"]); me.gun = "rifle"; me.mag.rifle = 5; await a.waitForFunction(() => window.__hatch().me.gun === "rifle" && window.__hatch().me.mag === 5);
  const early = await a.evaluate(() => new Promise((done) => { dispatchEvent(new KeyboardEvent("keydown", { code: "KeyR", key: "r", bubbles: true })); let n = 0; const f = () => { const m = window.__hatch().me; if (m.rl) return done(m.load); if (++n > 60) return done("never"); requestAnimationFrame(f); }; requestAnimationFrame(f); }));
  check(early === 0, "pressing R moves your hands before the server answers");
}
clearInterval(timer); await b.close();
console.log(errors.length ? "PAGE ERRORS\n" + [...new Set(errors)].join("\n") : "no page errors"); process.exit(errors.length ? 1 : 0);
