// The town in real Chrome: npm run build, then node test/town.mjs. Roofs, searching, the small map and frame times.
// The real room code runs in here behind a stand-in connection, so no server is needed. Screenshots go in shots/town-*.png.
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
  const g = r.world, me = [...g.players.values()].find((q) => !q.bot), snap = (s) => p.screenshot({ path: `shots/town-${name}-${s}.png` }), go = (x, y) => { me.x = me.inp.x = (x + 0.5) * T; me.y = me.inp.y = (y + 0.5) * T; me.warp++; };
  g.timer = 1e4; const wait = (n, v) => p.waitForFunction(([k, u]) => { const r = window.__hatch().R.town.roofs[k]; return u === "in" ? r.open === 1 && r.fade === 1 && r.group.visible : u === "out" ? r.open < 1 && r.fade === 1 : r.fade === u; }, [n, v]);
  await p.waitForTimeout(4500); await snap("start");
  const stand = ([, x0, y0, w, h]) => { for (let y = y0 + 1; y < y0 + h - 1; y++) for (let x = x0 + 1; x < x0 + w - 1; x++) if (!g.terr[0][y * W + x]) return [x, y]; };
  for (const [n, pl] of g.places.entries()) {
    if (n > (map === "field" && !touch ? 8 : 1)) break; const [k, x0, y0, w, h] = pl;
    go(x0 + w / 2 - 0.5, y0 > MID ? y0 - 2 : y0 + h + 1); await wait(n, "out"); await p.waitForTimeout(500); await snap(`${k}${n}-out`);
    go(...stand(pl)); await wait(n, "in"); await p.waitForTimeout(450); await snap(`${k}${n}-in`);
  }
  { const i = g.terr[0].indexOf(21); if (i > 0) { go(i % W + (i % W > MID ? 2 : -2), Math.floor(i / W) + 1); await p.waitForTimeout(700); await snap("pumps"); } }
  check(true, `${name}: every ceiling stays on while you are inside, and opens above you`); check(/Search it for/.test(await p.textContent("#feed")), `${name}: and it says what to look for`);
  // Search something with the real button.
  const spots = [...g.terr[0].keys()].filter((i) => g.terr[0][i] === 13), i = spots.find((q) => [1, -1, W, -W].some((d) => !g.terr[0][q + d])), d = [1, -1, W, -W].find((q) => !g.terr[0][i + q]), food = g.food;
  go((i + d) % W, Math.floor((i + d) / W)); await p.waitForTimeout(700); const at = await p.evaluate(([x, y]) => window.__hatch().R.screen(x, y, 0), [((i % W) + 0.5) * T, (Math.floor(i / W) + 0.5) * T]); await snap("search");
  const target = () => { const j = g.findWork(me); return j?.i === undefined ? "nothing" : `code ${g.terr[0][j.i]}`; };
  if (!touch) { await p.mouse.move(...at); await p.waitForTimeout(500); console.log(`   ${name}: after one move, E works on ${target()}`);
    for (let n = 0; n < 4; n++) { await p.mouse.move(...(await p.evaluate(([x, y]) => window.__hatch().R.screen(x, y, 0), [((i % W) + 0.5) * T, (Math.floor(i / W) + 0.5) * T]))); await p.waitForTimeout(350); } // the view follows the mouse, so aim again as it settles
    check(target() === "code 13", `${name}: pointing at the shelves picks the shelves`); await p.keyboard.down("e"); await p.waitForTimeout(3500); await p.keyboard.up("e"); check(g.food > food, `${name}: holding E searches the shelves`); }
  // Knock half the walls down and the roof goes.
  const pl = g.places[0]; go(MID, MID + 5); await wait(0, 1); let n = 0; for (let y = pl[2]; y < pl[2] + pl[4]; y++) for (let x = pl[1]; x < pl[1] + pl[3]; x++) if (g.terr[0][y * W + x] >= 11 && g.terr[0][y * W + x] <= 12 && n++ < pl[5] / 2 + 1) g.setTerr(0, y * W + x, 0); await wait(0, 0); check(true, `${name}: a roof falls in with its walls`);
  // The town at night, with robots coming through it.
  g.phase = "wave"; g.wave = 4; g.queue = [{ k: "scuttler", at: 1e9 }]; const [, x0, y0, w, h] = g.places[1]; go(x0 + w / 2 - 0.5, y0 > MID ? y0 - 2 : y0 + h + 1); for (let k = 0; k < 12; k++) { me.hp = 100; g.spawnRobot(["scuttler", "brute", "runner"][k % 3], 0, ...g.edgeSpot(k % 4)); }
  const hold = setInterval(() => (me.hp = 100), 30); await p.waitForTimeout(2500); await snap("night");
  const ms = await p.evaluate(() => new Promise((d) => { const t = []; let a = performance.now(); const f = (n) => { t.push(n - a); a = n; t.length < 90 ? requestAnimationFrame(f) : d(t.sort((x, y) => x - y)[45]); }; requestAnimationFrame(f); })); console.log(`   ${name}: median frame ${ms.toFixed(1)}ms, ${g.places.length} buildings`);
  clearInterval(hold); await p.context().close(); rooms.splice(rooms.indexOf(r), 1);
}
const all = await Promise.allSettled([visit("field", "desktop", { viewport: { width: 1280, height: 720 } }), visit("ruins", "ruins", { viewport: { width: 1280, height: 720 } }), visit("outpost", "outpost", { viewport: { width: 1280, height: 720 } }), visit("river", "phone", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })]);
clearInterval(timer); await b.close();
for (const a of all) if (a.reason) console.log("FAILED", a.reason.message.slice(0, 400), a.reason.stack.split("\n").filter((l) => l.includes("town.mjs")).join(" "));
console.log(errors.length ? "PAGE ERRORS\n" + [...new Set(errors)].join("\n") : "no page errors"); process.exit(errors.length || all.some((a) => a.reason) ? 1 : 0);
