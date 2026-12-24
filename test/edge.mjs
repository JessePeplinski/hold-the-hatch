// The edges of the map in real Chrome: npm run build, then node test/edge.mjs. Every side, below ground and at night.
// The real room code runs in here behind a stand-in connection, so no server is needed. Screenshots go in shots/edge-*.png.
import { launch } from "./chrome.mjs";
import { mkdir, readFile } from "node:fs/promises";
import { Room } from "../src/room.js";
import { T, W, MID } from "../src/defs.js";
await mkdir("shots", { recursive: true });
const b = await launch(), errors = [], rooms = [], types = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", woff2: "font/woff2", mp3: "audio/mpeg", jpg: "image/jpeg" };
const check = (ok, what) => { if (!ok) throw new Error(what); console.log("ok", what); }, timer = setInterval(() => { for (const r of rooms) r.tick(0.05); }, 50);
async function visit(map, name, o) {
  const r = new Room("TEST", 11); r.target = 1; rooms.push(r); const p = await (await b.newContext(o)).newPage(), touch = !!o.hasTouch, hit = (s) => (touch ? p.tap(s) : p.click(s)); p.setDefaultTimeout(12000);
  p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.route("http://localhost:9/**", async (q) => { const path = new URL(q.request().url()).pathname.slice(1); if (path === "api/room") return q.fulfill({ json: { code: "TEST" } }); const f = path.includes(".") ? path : "index.html"; try { await q.fulfill({ body: await readFile("dist/" + f), contentType: types[f.split(".").pop()] || "application/octet-stream" }); } catch { await q.fulfill({ status: 404 }); } });
  await p.routeWebSocket(/api\/room/, (ws) => { const c = { send: (s) => { try { ws.send(s); } catch {} }, close: () => ws.close() }; r.open(c); ws.onMessage((m) => r.message(c, m)); ws.onClose(() => r.close(c)); });
  await p.goto("http://localhost:9/"); await hit("#enter"); await p.waitForSelector("#lobby:not([hidden])"); await p.selectOption("#mapPick", map); await hit("#start"); await p.waitForSelector("#hud:not([hidden])");
  const g = r.world, me = [...g.players.values()].find((q) => !q.bot), snap = (s) => p.screenshot({ path: `shots/edge-${name}-${s}.png` }), go = (x, y) => { me.x = me.inp.x = (x + 0.5) * T; me.y = me.inp.y = (y + 0.5) * T; me.warp++; };
  g.timer = 1e4; const wait = (n, v) => p.waitForFunction(([k, u]) => { const r = window.__hatch().R.town.roofs[k]; return u === "in" ? r.open === 1 && r.fade === 1 && r.group.visible : u === "out" ? r.open < 1 && r.fade === 1 : r.fade === u; }, [n, v]);
  await p.waitForTimeout(4500); await snap("start");
  const spots = map === "river" ? { north: [MID, 0], south: [MID, W - 1], west: [0, MID], east: [W - 1, MID] } : { north: [MID + 6, 0], corner: [0, 0], east: [W - 1, MID + 3], south: [MID, W - 1] };
  for (const [k, at] of Object.entries(spots)) { go(...at); await p.waitForTimeout(1300); await snap(k); }
  if (map === "river") { const a = [...Array(W * 4).keys()].map((n) => [[n % W, 0], [n % W, W - 1], [0, n % W], [W - 1, n % W]][Math.floor(n / W)]).filter(([x, y]) => g.terr[0][y * W + x] === 10)[0]; go(a[0] + (a[1] % (W - 1) ? 0 : 3), a[1] + (a[1] % (W - 1) ? 3 : 0)); await p.waitForTimeout(1300); await snap("river"); }
  go(W - 1, MID + 3); me.l = 1; me.warp++; await p.waitForTimeout(1500); await snap("below"); me.l = 0;
  g.phase = "wave"; g.wave = 4; g.queue = [{ k: "scuttler", at: 1e9 }]; go(W - 1, MID); const hold = setInterval(() => (me.hp = 100), 30); await p.waitForTimeout(2500); await snap("night");
  const ms = await p.evaluate(() => new Promise((d) => { const t = []; let a = performance.now(); const f = (n) => { t.push(n - a); a = n; t.length < 90 ? requestAnimationFrame(f) : d(t.sort((x, y) => x - y)[45]); }; requestAnimationFrame(f); })), box = await p.evaluate(([x, y]) => window.__hatch().R.screen(x, y, 0), [me.x, me.y]), { width, height } = p.viewportSize();
  check(ms < 25, `${name}: smooth at the edge, median frame ${ms.toFixed(1)}ms`); check(box[0] > width * 0.15 && box[0] < width * 0.8 && box[1] > height * 0.2 && box[1] < height * 0.75, `${name}: you stay clear of the panels at the edge`);
  clearInterval(hold); await p.context().close(); rooms.splice(rooms.indexOf(r), 1);
}
const all = await Promise.allSettled([visit("field", "desktop", { viewport: { width: 1280, height: 720 } }), visit("river", "river", { viewport: { width: 1280, height: 720 } }), visit("field", "phone", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })]);
clearInterval(timer); await b.close();
for (const a of all) if (a.reason) console.log("FAILED", a.reason.message.slice(0, 400), a.reason.stack.split("\n").filter((l) => l.includes("edge.mjs")).join(" "));
console.log(errors.length ? "PAGE ERRORS\n" + [...new Set(errors)].join("\n") : "no page errors"); process.exit(errors.length || all.some((a) => a.reason) ? 1 : 0);
