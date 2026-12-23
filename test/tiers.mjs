// The three tiers of walls, guard towers, turrets and tesla coils, in real Chrome: npm run build, then node test/tiers.mjs
// The real room code runs in here behind a stand-in connection, so no server is needed.
import { chromium } from "playwright";
import { mkdir, readFile } from "node:fs/promises";
import { Room } from "../src/room.js";
import { BUILD, MID, T, W } from "../src/defs.js";
await mkdir("shots", { recursive: true });
const b = await chromium.launch({ channel: "chrome" }), errors = [], rooms = [], types = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", woff2: "font/woff2", mp3: "audio/mpeg", jpg: "image/jpeg" };
const check = (ok, what) => { if (!ok) throw new Error(what); console.log("ok", what); };
async function open(room, o) {
  const p = await (await b.newContext(o)).newPage(); p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.route("http://localhost:9/**", async (r) => { const path = new URL(r.request().url()).pathname.slice(1); if (path === "api/room") return r.fulfill({ json: { code: "TEST" } }); const f = path.includes(".") ? path : "index.html"; try { await r.fulfill({ body: await readFile("dist/" + f), contentType: types[f.split(".").pop()] || "application/octet-stream" }); } catch { await r.fulfill({ status: 404 }); } });
  await p.routeWebSocket(/api\/room/, (ws) => { const conn = { send: (s) => { try { ws.send(s); } catch {} }, close: () => ws.close() }; room.open(conn); ws.onMessage((m) => room.message(conn, m)); ws.onClose(() => room.close(conn)); });
  await p.goto("http://localhost:9/"); return p;
}
const timer = setInterval(() => { for (const r of rooms) r.tick(0.05); }, 50);
const mid = (c) => (c + 0.5) * T;
async function play(name, o) {
  const r = new Room("TEST", 11); r.target = 1; rooms.push(r); const p = await open(r, o), touch = !!o.hasTouch, hit = (s) => (touch ? p.tap(s) : p.click(s));
  await hit("#enter"); await p.waitForSelector("#lobby:not([hidden])"); await p.selectOption("#mapPick", "field"); await p.click("#start"); await p.waitForSelector("#hud:not([hidden])"); await p.waitForTimeout(500);
  const g = r.world, me = [...g.players.values()].find((q) => !q.bot); g.scrap = 1500; g.timer = 1e4;
  for (let y = -5; y <= 5; y++) for (let x = 5; x <= 17; x++) g.setTerr(0, (MID + y) * W + MID + x, 0);
  g.addStruct("gen", 1, MID - 3, MID - 3, true); g.addStruct("gen", 1, MID - 3, MID + 4, true); g.addStruct("gen", 1, MID + 4, MID - 3, true); g.addStruct("gen", 1, MID - 4, MID + 2, true); g.addStruct("gen", 1, MID + 3, MID + 3, true);
  // One of each tier in rows, and each turret again on top of each wall.
  ["wall", "steel", "blast"].forEach((k, i) => { for (const y of [-4, -3]) g.addStruct(k, 0, MID + 9 + i * 2, MID + y, true); g.addStruct(["turret", "turret2", "turret3"][i], 0, MID + 9 + i * 2, MID - 3, true, null, 1, true); g.addStruct(["turret", "turret2", "turret3"][i], 0, MID + 9 + i * 2, MID - 1, true, null, 1); g.addStruct(["tesla", "tesla2", "tesla3"][i], 0, MID + 9 + i * 2, MID, true); g.addStruct(["tower", "tower2", "tower3"][i], 0, MID + 14, MID - 4 + i * 3, true); });
  g.addStruct("turret2", 0, MID + 14, MID + 2, true, null, 1, true);
  const wall = g.addStruct("wall", 0, MID + 10, MID + 3, true), gun = g.addStruct("turret", 0, MID + 12, MID + 3, true, null, 1), coil = g.addStruct("tesla", 0, MID + 11, MID + 3, true);
  const post = g.addStruct("tower", 0, MID + 11, MID + 1, true);
  me.x = me.inp.x = mid(MID + 11); me.y = me.inp.y = mid(MID + 2); me.warp++; await p.waitForTimeout(1800);
  await p.screenshot({ path: `shots/tiers-${name}.png` });
  const spot = (s) => p.evaluate(([x, y]) => window.__hatch().R.screen(x, y, 10), [s.x, s.y]), hint = () => p.evaluate(() => window.__hatch().V && document.querySelector("#tip")?.textContent);
  const point = async (s) => { for (let n = 0; n < 3; n++) { await p.mouse.move(...(await spot(s))); await p.waitForTimeout(350); } }; // the view drifts towards the mouse
  if (!touch) {
    // Hold E: once for each tier.
    for (const [s, chain] of [[wall, ["steel", "blast"]], [gun, ["turret2", "turret3"]], [coil, ["tesla2", "tesla3"]], [post, ["tower2", "tower3"]]]) for (const k of chain) {
      await point(s); const had = g.scrap;
      if (k === "turret2") await p.screenshot({ path: `shots/tiers-${name}-hint.png` });
      await p.keyboard.down("e"); await p.waitForTimeout(900); if (k === "tesla3") await p.screenshot({ path: `shots/tiers-${name}-rising.png` });
      check(s.up || s.k === k, `${name}: holding E starts the ${BUILD[k].name}`); check(g.scrap === had - BUILD[k].cost, `${name}: for ${BUILD[k].cost} scrap`);
      for (let n = 0; n < 150 && s.k !== k; n++) await p.waitForTimeout(100); await p.keyboard.up("e"); check(s.k === k, `${name}: and it becomes one`); await p.waitForTimeout(200);
    }
  }
  // The build tool does the same to a finished one, and shows the price first.
  const other = g.addStruct("turret", 0, MID + 9, MID + 3, true, null, 1); await p.waitForTimeout(300);
  if (!touch) { await p.keyboard.press("b"); await p.waitForTimeout(200); }
  else await p.tap("#buildBtn");
  const button = await p.evaluate(() => { const n = [...document.querySelectorAll("#build button")].find((q) => /^\W*\d*\s*Turret/.test(q.textContent) || /Turret/.test(q.textContent)); n.id ||= "turretButton"; return n.id; });
  await hit("#" + button); await p.waitForTimeout(300); check(/Upgrades cost 70, then 120/.test(await hint()), `${name}: the turret tool says what its upgrades cost`); await p.screenshot({ path: `shots/tiers-${name}-tool.png` });
  if (!touch) { await point(other); await p.screenshot({ path: `shots/tiers-${name}-ghost.png` }); check(/Twin turret/.test(await hint()) && /70 scrap/.test(await hint()), `${name}: pointing it at a turret shows the next tier`); }
  const at = await spot(other), had = g.scrap; await (touch ? p.touchscreen.tap(...at) : p.mouse.click(...at)); await p.waitForTimeout(400); check(other.up && g.scrap === had - 70, `${name}: and using it there starts the upgrade`);
  if (!touch) { // each coil at work on a crowd
    g.addStruct("turret", 0, MID + 9, MID - 1, true); await p.keyboard.press("Escape"); g.phase = "wave"; g.wave = 3; g.queue = [{ k: "scuttler", at: 1e9 }]; for (let i = 0; i < 8; i++) { const e = g.spawnRobot("brute", 0, mid(MID + 15) + (i % 4) * 14, mid(MID) + (i > 3 ? 16 : 0)); e.hp = e.max = 1e5; e.stun = 1e9; } await p.mouse.move(700, 300);
    let seen = 0; for (let n = 0; n < 40 && !seen; n++) { await p.waitForTimeout(60); seen = await p.evaluate(() => window.__hatch().R.lines.filter((q) => q.path).length); } await p.screenshot({ path: `shots/tiers-${name}-zap.png` }); check(seen, `${name}: coils zap`);
  }
  await p.context().close(); rooms.splice(rooms.indexOf(r), 1);
}
const phone = (w, h) => ({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
await Promise.all([play("desktop", { viewport: { width: 1280, height: 720 } }), play("portrait", phone(390, 844)), play("short", phone(667, 375))]);
clearInterval(timer); await b.close();
console.log(errors.length ? "PAGE ERRORS\n" + [...new Set(errors)].join("\n") : "no page errors"); process.exit(errors.length ? 1 : 0);
