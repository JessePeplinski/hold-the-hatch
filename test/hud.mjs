// The bottom of the screen, playing and building, on desktop and phones: npm run build, then node test/hud.mjs [name] [folder to serve]
// Given a folder it only takes pictures, to compare another build. Screenshots go in shots/hud-<name>-*.png.
// The real room code runs in here behind a stand-in connection, so no server is needed.
import { launch } from "./chrome.mjs";
import { mkdir, readFile } from "node:fs/promises";
import { Room } from "../src/room.js";
import { MID, T, W } from "../src/defs.js";
const label = process.argv[2] || "now", dist = process.argv[3] || "dist", only = !!process.argv[3];
await mkdir("shots", { recursive: true });
const b = await launch(), errors = [], rooms = [], types = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", woff2: "font/woff2", mp3: "audio/mpeg", jpg: "image/jpeg" };
const check = (ok, what) => { if (only) return; if (!ok) throw new Error(what); console.log("ok", what); };
async function open(room, o) {
  const p = await (await b.newContext(o)).newPage(); p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.route("http://localhost:9/**", async (r) => { const path = new URL(r.request().url()).pathname.slice(1); if (path === "api/room") return r.fulfill({ json: { code: "TEST" } }); const f = path.includes(".") ? path : "index.html"; try { await r.fulfill({ body: await readFile(dist + "/" + f), contentType: types[f.split(".").pop()] || "application/octet-stream" }); } catch { await r.fulfill({ status: 404 }); } });
  await p.routeWebSocket(/api\/room/, (ws) => { const conn = { send: (s) => { try { ws.send(s); } catch {} }, close: () => ws.close() }; room.open(conn); ws.onMessage((m) => room.message(conn, m)); ws.onClose(() => room.close(conn)); });
  await p.goto("http://localhost:9/"); return p;
}
const timer = setInterval(() => { for (const r of rooms) r.tick(0.05); }, 50);
const mid = (c) => (c + 0.5) * T;
async function play(name, o) {
  const r = new Room("TEST", 11); r.target = 4; rooms.push(r); const p = await open(r, o), touch = !!o.hasTouch, hit = (s) => (touch ? p.tap(s) : p.click(s)), snap = (what) => p.screenshot({ path: `shots/hud-${label}-${name}-${what}.png` });
  await hit("#enter"); await p.waitForSelector("#lobby:not([hidden])"); await p.selectOption("#mapPick", "field"); await p.click("#jobTiles [data-role=builder]"); await p.click("#start"); await p.waitForSelector("#hud:not([hidden])"); await p.waitForTimeout(500);
  const g = r.world, me = [...g.players.values()].find((q) => !q.bot); g.scrap = 400; g.timer = 1e4; for (const q of g.players.values()) if (q !== me) { q.bot = false; q.away = true; }
  for (let y = -5; y <= 5; y++) for (let x = 5; x <= 17; x++) g.setTerr(0, (MID + y) * W + MID + x, 0);
  g.addStruct("gen", 1, MID - 3, MID - 3, true); g.addStruct("gen", 1, MID + 3, MID + 3, true);
  for (let x = 8; x <= 13; x++) g.addStruct(["wall", "steel"][x % 2], 0, MID + x, MID + 3, true); const gun = g.addStruct("turret", 0, MID + 11, MID + 2, true, null, 1);
  g.arm(me, "shotgun"); g.arm(me, "lmg"); const go = (l, x, y) => { me.l = l; me.x = me.inp.x = mid(MID + x); me.y = me.inp.y = mid(MID + y); me.warp++; }; go(0, 11, 0);
  const box = (s) => p.evaluate((q) => { const n = document.querySelector(q), b = n?.getBoundingClientRect(); return b && b.width ? { x: b.x, y: b.y, r: b.right, b: b.bottom, h: b.height } : null; }, s), hits = (a, b) => a && b && a.x < b.r - 1 && b.x < a.r - 1 && a.y < b.b - 1 && b.y < a.b - 1;
  const clear = async (s) => { const t = await box("#tip"); for (const q of s) check(!hits(t, await box(q)), `${name}: the card stays off ${q}`); };
  await p.waitForTimeout(4200); await snap("play");
  check(!(await box("#gMeat")), `${name}: no raw meat slot with no meat`); check(!hits(await box("#craftBtn"), await box("#buildBtn")), `${name}: Craft and Build do not overlap`);
  for (const q of ["#gSkill", "#gNade", "#gBand"]) check(!hits(await box(q), await box("#craftBtn")) && !hits(await box(q), await box("#buildBtn")), `${name}: nothing covers ${q}`);
  me.meat = 2; await p.waitForSelector("#gMeat", { state: "visible" }); check(await box("#gMeat"), `${name}: it shows once you carry some`); check(!hits(await box("#craftBtn"), await box("#buildBtn")), `${name}: and Craft and Build still do not overlap`); me.meat = 0;
  await (touch ? p.tap("#buildBtn") : p.keyboard.press("b")); await p.waitForTimeout(300); check(!(await box("#gear")), `${name}: the build menu takes the place of the gear`);
  await hit("#build [data-k=turret]"); await p.waitForTimeout(300); await snap("first"); check(/Shoots robots by itself/.test(await p.textContent("#tip")), `${name}: the first pick explains itself`);
  // Buttons only show when they do something.
  const seen = async (s, on, what) => { await p.waitForSelector(s, { state: on ? "visible" : "hidden" }); check(true, `${name}: ${what}`); };
  check((await p.$$("#jobs li")).length === 1 && (await p.$$("#menuJobs li")).length >= 1, `${name}: one task in the corner, all of them in the menu`);
  await hit("#build .shut"); go(0, 9, -2); await seen("#craftBtn", false, "no Craft button out here");
  if (touch) {
    await seen("#tWork", false, "no Work button with nothing to work on"); g.setTerr(0, (MID - 2) * W + MID + 10, 7); await seen("#tWork", true, "it shows beside a rock"); g.setTerr(0, (MID - 2) * W + MID + 10, 0);
    me.nade = 2; await p.waitForFunction(() => document.querySelector("#tNade b").textContent === "2"); check(!(await box("#gNade")), `${name}: Throw counts grenades, so the gear has no slot for them`);
    me.nade = 0; await seen("#tNade", false, "no Throw button without grenades"); me.nade = 2; await seen("#tNade", true, "it comes back with one");
  }
  go(0, 0, 3); await seen("#craftBtn", true, "Craft shows at The Hatch"); await snap("hatch");
  check(await p.evaluate(() => { const q = document.querySelector("#craftBtn").getBoundingClientRect(); return q.left >= 0 && q.right <= innerWidth && q.bottom <= innerHeight; }), `${name}: and is on screen`);
  go(0, 11, 0); await p.waitForTimeout(400); await hit("#buildBtn"); await hit("#build [data-k=turret]"); await p.waitForTimeout(300);
  const things = touch ? ["#tWork", "#tTurn", "#tJump", "#tNade", "#build"] : ["#build"]; await clear(things);
  const full = (await box("#tip")).h, spot = (s) => p.evaluate(([x, y]) => window.__hatch().R.screen(x, y, 10), [s.x, s.y]), free = { x: mid(MID + 9), y: mid(MID + 1) };
  if (!touch) for (let n = 0; n < 3; n++) { await p.mouse.move(...(await spot(free))); await p.waitForTimeout(300); }
  const at = await spot(free), had = g.scrap; await (touch ? p.touchscreen.tap(...at) : p.mouse.click(...at)); await p.waitForTimeout(500); check(g.scrap < had, `${name}: it goes down where you point`);
  await snap("build"); const small = await box("#tip"); check(small.h < full && small.h <= (touch ? 74 : 50), `${name}: after that it is one short line (${Math.round(full)} to ${Math.round(small.h)} high)`); await clear(things);
  g.scrap = 20; await p.waitForTimeout(400); check(/You need 25 more scrap/.test(await p.textContent("#tip")), `${name}: it still warns you`); await clear(things); g.scrap = 400;
  if (!touch) { await p.hover("#build [data-k=wall]"); await p.waitForTimeout(200); check(/Blocks robots/.test(await p.textContent("#tip")), `${name}: pointing at a button explains it`); }
  go(1, 0, 3); await p.waitForTimeout(700); await snap("below"); if (!touch) check((await box("#build")).h < 110, `${name}: the longer list underground fits one row`);
  await hit("#build .shut"); await p.waitForTimeout(200); check(!(await box("#build")) && (await box("#gear")), `${name}: Done brings the gear back`);
  // Everything you don't need in a fight is behind Menu, and on a phone Talk holds pings, chat and shouts.
  const inside = async (s) => { const q = await box(s), v = o.viewport; return q && q.x >= 0 && q.y >= 0 && q.r <= v.width && q.b <= v.height; };
  check(!(await box("#hud [data-mute]")) && (await box("#invite2")), `${name}: no switches in the way, and the invite shows before wave 1`);
  await hit("#menuBtn"); await p.waitForTimeout(200); check(await inside("#menuBox") && await inside("#menuBox .go") && await inside("#menuJobs"), `${name}: the menu fits, with your tasks and the way back`); await snap("menu");
  check(/TEST/.test(await p.textContent("#invite3")) && /Robots will come from the/.test(await p.textContent("#menuNote")), `${name}: it has the invite and what is coming`);
  await hit("#scoreBtn"); check(await p.isVisible("#board") && !(await p.isVisible("#menuBox")), `${name}: and opens the leaderboard`); await hit("#boardShut");
  if (touch) { await p.tap("#talk"); await p.waitForTimeout(200); check(await inside("#shout"), `${name}: Talk fits`); await snap("talk"); await p.tap("#pingBtn"); check(await p.isVisible("#pingBar") && !(await p.isVisible("#shout")), `${name}: and leads to pings`); await p.tap("#pingShut"); } else check(!(await box("#talk")), `${name}: no Talk button, those are keys`);
  g.wave = 1; await p.waitForTimeout(400); check(!(await box("#invite2")), `${name}: the invite moves to the menu after that`);
  await p.context().close(); rooms.splice(rooms.indexOf(r), 1);
}
const phone = (w, h) => ({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
await Promise.all([play("desktop", { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 }), play("short", { ...phone(667, 375), deviceScaleFactor: 2 }), play("portrait", { ...phone(390, 844), deviceScaleFactor: 2 }), play("landscape", phone(844, 390))].map((q) => (only ? q.catch((e) => console.log("stopped at", e.message.slice(0, 120))) : q)));
clearInterval(timer); await b.close();
console.log(errors.length ? "PAGE ERRORS\n" + [...new Set(errors)].join("\n") : "no page errors"); process.exit(errors.length ? 1 : 0);
