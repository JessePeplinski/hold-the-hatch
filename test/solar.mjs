// Building a solar panel and living off it through a day and a night, in real Chrome: npm run build, then node test/solar.mjs
// The real room code runs in here behind a stand-in connection, so no server is needed.
import { launch } from "./chrome.mjs";
import { mkdir, readFile } from "node:fs/promises";
import { Room } from "../src/room.js";
import { MID, T, W } from "../src/defs.js";
await mkdir("shots", { recursive: true });
const b = await launch(), errors = [], rooms = [], types = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", woff2: "font/woff2", mp3: "audio/mpeg", jpg: "image/jpeg" };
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
  const r = new Room("TEST", 11); r.target = 1; rooms.push(r); const p = await open(r, o), touch = !!o.hasTouch, hit = (s) => (touch ? p.tap(s) : p.click(s)), snap = (what) => p.screenshot({ path: `shots/solar-${name}-${what}.png` });
  await hit("#enter"); await p.waitForSelector("#lobby:not([hidden])"); await p.selectOption("#mapPick", "field"); await p.click("#start"); await p.waitForSelector("#hud:not([hidden])"); await p.waitForTimeout(500);
  const g = r.world, me = [...g.players.values()].find((q) => !q.bot), power = () => p.textContent("#power b"), until = async (ok, what) => { for (let n = 0; n < 80 && !(await ok()); n++) await p.waitForTimeout(100); check(await ok(), `${name}: ${what}`); };
  g.scrap = 500; g.timer = 1e4; for (let y = -5; y <= 5; y++) for (let x = 5; x <= 17; x++) g.setTerr(0, (MID + y) * W + MID + x, 0);
  me.l = 0; me.x = me.inp.x = mid(MID + 11); me.y = me.inp.y = mid(MID + 1); me.warp++;
  const gun = g.addStruct("turret", 0, MID + 9, MID - 1, true, null, 1); g.addStruct("turret", 0, MID + 13, MID - 1, true, null, 1);
  await until(async () => (await power()) === "4/0" && gun.off, "with no power the turrets are dark");
  await (touch ? p.tap("#buildBtn") : p.keyboard.press("b")); await hit("#build [data-k=solar]"); await p.waitForTimeout(300);
  check(/Makes 4 power/.test(await p.textContent("#tip")) && /Surface only/.test(await p.textContent("#tip")), `${name}: the menu says what a panel does`); await snap("menu");
  const spot = { x: mid(MID + 11), y: mid(MID) }, find = () => p.evaluate(([x, y]) => window.__hatch().R.screen(x, y, 10), [spot.x, spot.y]);
  if (!touch) for (let n = 0; n < 3; n++) { await p.mouse.move(...(await find())); await p.waitForTimeout(300); }
  const at = await find(); await (touch ? p.touchscreen.tap(...at) : p.mouse.click(...at)); let s; await until(() => (s = [...g.structs.values()].find((q) => q.k === "solar")), "it goes down where you point"); check(g.scrap === 475, `${name}: for 25 scrap`);
  await hit("#build .shut"); if (!touch) await p.keyboard.down("e"); else { s.done = 1; s.hp = s.max; g.dirtyS.add(s); } // working by touch is the same for every build
  await until(() => s.done >= 1, "it gets built"); if (!touch) await p.keyboard.up("e");
  await until(async () => (await power()) === "4/4" && !gun.off, "by day it runs two turrets"); s.grow = 0.97; g.dirtyS.add(s); await until(() => s.grow === 1, "and its battery fills"); await p.waitForTimeout(500); if (!touch) { me.y = me.inp.y = mid(MID + 3); me.warp++; await p.waitForTimeout(1200); } await snap("day");
  g.phase = "wave"; g.wave = 1; g.timer = 0; g.queue = [{ k: "scuttler", at: 1e9 }]; await p.waitForTimeout(3500); check(!gun.off && s.grow < 1, `${name}: at night the battery runs them`); s.grow = 0.2; g.dirtyS.add(s); await p.waitForTimeout(600); await snap("night");
  s.grow = 0.01; g.dirtyS.add(s); await until(async () => gun.off && (await power()) === "4/0", "until it is flat"); check(/run flat/.test(await p.textContent("#feed")), `${name}: and the crew is told`); await p.waitForTimeout(400); await snap("flat");
  await p.context().close(); rooms.splice(rooms.indexOf(r), 1);
}
const phone = (w, h) => ({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
await Promise.all([play("desktop", { viewport: { width: 1280, height: 720 } }), play("portrait", phone(390, 844)), play("short", phone(667, 375))]);
clearInterval(timer); await b.close();
console.log(errors.length ? "PAGE ERRORS\n" + [...new Set(errors)].join("\n") : "no page errors"); process.exit(errors.length ? 1 : 0);
