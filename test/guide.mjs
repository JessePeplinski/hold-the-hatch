// The overview, first steps and pings, as a newcomer in real Chrome: npm run build, then node test/guide.mjs
// The real room code runs in here behind a stand-in connection, so no server is needed. Screenshots go in shots/guide-*.png.
import { launch } from "./chrome.mjs";
import { mkdir, readFile } from "node:fs/promises";
import { Room } from "../src/room.js";
import { MID, T, W } from "../src/defs.js";
await mkdir("shots", { recursive: true });
const b = await launch({ newcomer: true }), errors = [], rooms = [], types = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", woff2: "font/woff2", mp3: "audio/mpeg", jpg: "image/jpeg" };
const check = (ok, what) => { if (!ok) throw new Error(what); console.log("ok", what); };
const pages = [];
async function open(room, o) {
  const p = await (await b.newContext(o)).newPage(); p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.route("http://localhost:9/**", async (r) => { const path = new URL(r.request().url()).pathname.slice(1); if (path === "api/room") return r.fulfill({ json: { code: "TEST" } }); const f = path.includes(".") ? path : "index.html"; try { await r.fulfill({ body: await readFile("dist/" + f), contentType: types[f.split(".").pop()] || "application/octet-stream" }); } catch { await r.fulfill({ status: 404 }); } });
  await p.routeWebSocket(/api\/room/, (ws) => { const conn = { send: (s) => { try { ws.send(s); } catch {} }, close: () => ws.close() }; room.open(conn); ws.onMessage((m) => room.message(conn, m)); ws.onClose(() => room.close(conn)); });
  await p.goto("http://localhost:9/"); pages.push([p, o.viewport.width]); return p;
}
const timer = setInterval(() => { for (const r of rooms) r.tick(0.05); }, 50), mid = (c) => (c + 0.5) * T;
async function play(name, o) {
  const r = new Room("TEST", 11); r.target = 4; rooms.push(r); const p = await open(r, o), touch = !!o.hasTouch, hit = (s) => (touch ? p.tap(s) : p.click(s)), snap = (what) => p.screenshot({ path: `shots/guide-${name}-${what}.png` });
  const box = (s) => p.evaluate((q) => { const n = document.querySelector(q), b = n?.getBoundingClientRect(); return b && b.width ? { x: b.x, y: b.y, r: b.right, b: b.bottom, h: b.height, w: b.width } : null; }, s), hits = (a, b) => a && b && a.x < b.r - 1 && b.x < a.r - 1 && a.y < b.b - 1 && b.y < a.b - 1;
  const inside = async (s) => { const q = await box(s); return q && q.x >= 0 && q.y >= 0 && q.r <= o.viewport.width + 1 && q.b <= o.viewport.height + 1; }, shut = (s) => p.waitForFunction((q) => document.querySelector(q).hidden, s);
  // The overview.
  await hit("#enter"); await p.waitForSelector("#tour:not([hidden])"); check([...r.seats.values()][0].tour, `${name}: the overview opens, and the room knows`);
  for (let n = 0; n < 6; n++) {
    await p.waitForTimeout(n % 2 ? 250 : 900); if (n < 2 || n === 4) await snap("card" + (n + 1)); check((await inside(".tourCard")) && (await p.evaluate(() => { const c = document.querySelector(".tourCard"); const edge = c.getBoundingClientRect().right - parseFloat(getComputedStyle(c).paddingRight) + 1; return c.scrollHeight <= c.clientHeight + 1 && c.scrollWidth <= c.clientWidth && [...c.querySelectorAll("*")].every((n) => n.getBoundingClientRect().right <= edge); })), `${name}: card ${n + 1} fits`);
    if (n === 1) check(await p.evaluate(() => window.__hatch().R.cam.l === 1), `${name}: the second card shows underground`);
    await hit("#tourNext");
  }
  await shut("#tour"); check(!(await p.evaluate(() => document.querySelector("#lobby").inert)) && !(await p.evaluate(() => document.body.classList.contains("touring"))), `${name}: then the lobby is usable`);
  const row = await Promise.all(["#leave", "#tourBtn", "#start"].map(box)); check(row.every((q) => q.x >= 0 && q.r <= o.viewport.width) && !hits(row[0], row[1]) && !hits(row[1], row[2]), `${name}: the lobby buttons fit`); await snap("lobby");
  await hit("#tourBtn"); await p.waitForSelector("#tour:not([hidden])"); await hit("#tourSkip"); await shut("#tour"); check(true, `${name}: How to play brings it back, and Skip closes it`);
  // First steps.
  await p.selectOption("#mapPick", "field"); await p.click("#jobTiles [data-role=builder]"); await hit("#start"); await p.waitForSelector("#steps:not([hidden])"); await p.waitForTimeout(4200);
  const g = r.world, me = [...g.players.values()].find((q) => !q.bot), step = () => p.textContent("#stepList .now b"), next = (s) => p.waitForFunction((t) => document.querySelector("#stepList .now b")?.textContent === t, s), go = (l, x, y) => { me.l = l; me.x = me.inp.x = mid(MID + x); me.y = me.inp.y = mid(MID + y); me.warp++; };
  g.timer = 1e4; g.scrap = 400; for (const q of g.players.values()) if (q !== me) { q.bot = false; q.away = true; }
  check((await step()) === "Look around", `${name}: first steps start with moving`); await snap("steps");
  for (const s of touch ? ["#clock", "#stock", "#corner", ...(name === "small" ? [] : ["#moveStick"])] : ["#clock", "#stock"]) check(!hits(await box("#steps"), await box(s)), `${name}: the steps stay off ${s}`);
  const east = me.x > mid(MID); // away from The Hatch, so nothing is in the way
  // The smallest phone has no room to spare: the words reach the top of the stick, but touches still go to it.
  if (touch) { const c = await box("#moveStick"); check(await p.evaluate(([x, y]) => [12, 60, 100].every((d) => document.elementFromPoint(x, y + d)?.closest("#moveStick")), [c.x + 60, c.y]), `${name}: the stick still takes touches`); }
  if (touch) { const s = await box("#moveStick"), n = await p.evaluateHandle(() => document.querySelector("#moveStick")), ev = (t, x) => n.dispatchEvent(t, { pointerId: 5, pointerType: "touch", clientX: x, clientY: s.y + 60, bubbles: true }); await p.evaluate(() => { Element.prototype.setPointerCapture = () => {}; }); await ev("pointerdown", s.x + 60); await ev("pointermove", s.x + (east ? 110 : 10)); await next("Find a better gun"); await ev("pointerup", s.x + 60); }
  else { await p.keyboard.down(east ? "d" : "a"); await next("Find a better gun"); await p.keyboard.up(east ? "d" : "a"); }
  // A gun two tiles off, picked up with the real key or button.
  for (let x = 7; x < 12; x++) g.setTerr(0, MID * W + MID + x, 0); g.strays.length = 0; g.dropGun("rifle", 0, MID * W + MID + 9); go(0, 8, 0); await p.waitForTimeout(500); await snap("gun");
  check(/glowing gun/.test(await p.textContent("#steps")), `${name}: the steps point to a gun`);
  const press = (t) => (touch ? p.evaluate((k) => { Element.prototype.setPointerCapture = () => {}; document.querySelector("#tWork").dispatchEvent(new PointerEvent(k, { pointerId: 8, pointerType: "touch", bubbles: true })); }, t) : p.keyboard[t === "pointerdown" ? "down" : "up"]("e"));
  await press("pointerdown"); await next("Build something"); await press("pointerup"); check(me.gun === "rifle" && me.own.size === 2, `${name}: picking up a gun moves on to building`);
  await p.waitForTimeout(300); await snap("build"); go(0, 8, 0); g.setTerr(0, MID * W + MID + 10, 0); await p.waitForTimeout(500);
  if (touch) { await p.tap("#buildBtn"); await p.tap("#build [data-k=wall]"); } else { await p.keyboard.press("b"); await p.click("#build [data-k=wall]"); }
  const spot = (x, y) => p.evaluate(([a, c]) => window.__hatch().R.screen(a, c, 0), [x, y]);
  // Open ground in reach that no button covers, well clear of their edges.
  let put = null; for (const [x, y] of [[2, 0], [0, 2], [1, 2], [-1, 2], [2, 1], [0, -2], [1, -2], [2, -1], [0, 3], [1, 3]]) { const q = await spot(mid(MID + 8 + x), mid(MID + y)); if (await p.evaluate(([a, c]) => [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]].every(([i, j]) => document.elementFromPoint(a + i, c + j)?.id === "view"), q)) { put = [mid(MID + 8 + x), mid(MID + y)]; g.setTerr(0, (MID + y) * W + MID + 8 + x, 0); break; } }
  check(put, `${name}: there is open ground to build on`); await p.waitForTimeout(250);
  if (!touch) for (let n = 0; n < 3; n++) { await p.mouse.move(...(await spot(...put))); await p.waitForTimeout(300); }
  const at = await spot(...put); await (touch ? p.touchscreen.tap(...at) : p.mouse.click(...at)); await p.waitForFunction(() => /blueprint/.test(document.querySelector("#stepList .now").textContent)); check(true, `${name}: placing one says to finish it`);
  await hit("#build .shut"); me.stats.built++; await next("Go underground"); await snap("down"); go(1, 0, 3); await next("Dig up some scrap"); await p.waitForTimeout(500); await snap("dig"); me.stats.dug += 3; await next("Ping the map"); if (name === "short") check(!hits(await box("#steps"), await box("#moveStick")), `${name}: and the longer steps stay off the stick too`); check(true, `${name}: the steps move on as you do them`);
  go(0, 8, 0); await p.waitForTimeout(700);
  // Pings, seen by a friend.
  const seen = () => p.evaluate(() => [...window.__hatch().R.pings.values()].map((q) => [q.kind, q.l, q.x, q.y])), fresh = () => p.evaluate(() => window.__hatch().R.pings.clear()), until = () => p.waitForFunction(() => window.__hatch().R.pings.size > 0);
  const foe = g.spawnRobot("brute", 0, mid(MID + 11), mid(MID + 1)); Object.assign(foe, { hp: 4000, max: 4000 });
  // Somewhere near you that no button covers.
  let where = null; for (const [x, y] of [[3, 1], [3, -1], [1, 3], [-1, 3], [0, -3], [-2, 2], [1, 5], [-1, 6], [2, 6]]) { const q = await spot(mid(MID + 8 + x), mid(MID + y)); if (await p.evaluate(([a, c]) => document.elementFromPoint(a, c)?.id === "view", q)) { where = [mid(MID + 8 + x), mid(MID + y)]; break; } }
  check(where, `${name}: there is open ground to ping`); const hold = setInterval(() => { [foe.x, foe.y] = where; me.hp = 100; }, 20);
  await p.waitForTimeout(400); const aim = await spot(foe.x, foe.y);
  if (touch) { await p.tap("#talk"); await p.tap("#pingBtn"); await p.waitForSelector("#pingBar:not([hidden])"); check(await inside("#pingBar"), `${name}: the ping bar fits`); for (const s of ["#moveStick", "#tShoot"]) check(!hits(await box("#pingBar"), await box(s)), `${name}: and stays off ${s}`); check(await p.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.id === "view"), `${name}: and leaves the middle clear`); await snap("pingbar"); await p.touchscreen.tap(...aim); } else { for (let n = 0; n < 3; n++) { await p.mouse.move(...(await spot(foe.x, foe.y))); await p.waitForTimeout(250); } await p.keyboard.press("v"); }
  await until(); check((await seen())[0][0] === "robots", `${name}: pinging a robot says so by itself`); await shut("#steps"); check(await p.evaluate(() => localStorage.getItem("hatch-stepped") === "1"), `${name}: that finishes the first steps for good`); await p.waitForTimeout(300); await snap("ping");
  if (!touch) {
    await fresh(); await p.waitForTimeout(1100); const c = [640, 330]; await p.mouse.move(...c); await p.waitForTimeout(400); await p.keyboard.down("v"); await p.waitForFunction(() => !document.querySelector("#wheel").hidden); await p.mouse.move(c[0] + 80, c[1]); await p.waitForTimeout(120); await snap("wheel"); await p.keyboard.up("v"); await until(); check((await seen())[0][0] === "build", `${name}: holding V picks a label`);
    await fresh(); await p.waitForTimeout(1100); await p.mouse.move(700, 300); await p.mouse.click(700, 300, { button: "middle" }); await until(); check(true, `${name}: middle click pings`);
    await fresh(); await p.waitForTimeout(1100); await p.keyboard.down("v"); await p.keyboard.press("Escape"); await p.keyboard.up("v"); await p.waitForTimeout(400); check(!(await seen()).length, `${name}: Esc calls it off`);
  }
  await fresh(); await p.waitForTimeout(1100); const m = await box("#map"), px = m.x + m.w * 0.25, py = m.y + m.h * 0.75; await (touch ? p.touchscreen.tap(px, py) : p.mouse.click(px, py)); await until(); const [, , x, y] = (await seen())[0]; check(Math.abs(x / (W * T) - 0.25) < 0.04 && Math.abs(y / (W * T) - 0.75) < 0.04, `${name}: a click on the small map pings that spot`); await p.waitForTimeout(300); await snap("far");
  if (name === "desktop") {
    // Somebody else joins halfway, on the other level.
    const q = await open(r, o); await q.click("#joinOpen"); await q.fill("#code", "TEST"); await q.click("#joinCode"); await q.waitForSelector("#tour:not([hidden])"); await q.keyboard.press("Escape"); await q.waitForFunction(() => document.querySelector("#tour").hidden); await q.click("#jump"); await q.waitForSelector("#steps:not([hidden])"); check(true, "late: gets the overview, then first steps");
    go(1, 0, 3); await p.waitForTimeout(900); await fresh(); await p.keyboard.press("v"); await q.waitForFunction(() => window.__hatch().R.pings.size > 0); await q.waitForTimeout(300); check(/underground/.test(await q.textContent("#feed")), "late: hears about a ping on the other level"); await q.screenshot({ path: "shots/guide-late-ping.png" });
    await q.click("#stepsShut"); await q.waitForFunction(() => document.querySelector("#steps").hidden); await q.click("#menuBtn"); await q.click("#help"); await q.click("#stepsAgain"); await q.waitForSelector("#steps:not([hidden])"); check(true, "late: Hide and Show my first steps work"); await q.context().close();
  }
  clearInterval(hold); await p.context().close(); rooms.splice(rooms.indexOf(r), 1);
}
// Left alone, the cards turn by themselves, stop at the last one, and give way when the host starts.
async function idle() {
  const r = new Room("TEST", 5); rooms.push(r); const p = await open(r, { viewport: { width: 1000, height: 700 } }); await p.click("#enter"); await p.waitForSelector("#tour:not([hidden])");
  await p.waitForFunction(() => document.querySelector("#tourCount").textContent === "2 of 6", null, { timeout: 25000 }); check(true, "idle: cards turn by themselves"); r.start(); await p.waitForSelector("#hud:not([hidden])"); check((await p.evaluate(() => document.querySelector("#tour").hidden)) && !(await p.evaluate(() => localStorage.getItem("hatch-toured"))), "idle: the game starting closes it, and it will be offered again"); await p.context().close(); rooms.splice(rooms.indexOf(r), 1);
}
const phone = (w, h) => ({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
const all = await Promise.allSettled([play("desktop", { viewport: { width: 1280, height: 720 } }), play("portrait", phone(390, 844)), play("short", phone(667, 375)), play("small", phone(320, 568)), idle()]);
for (const [p, w] of pages) if (!p.isClosed()) { await p.screenshot({ path: `shots/guide-failed-${w}.png` }); console.log(w, await p.evaluate(() => { const h = window.__hatch(); return JSON.stringify({ x: h.x, y: h.y, l: h.l, pings: [...h.R.pings.values()], step: document.querySelector("#stepList .now")?.textContent, bar: !document.querySelector("#pingBar").hidden }); })); }
clearInterval(timer); await b.close();
for (const a of all) if (a.reason) console.log("FAILED", a.reason.message.slice(0, 300), a.reason.stack.split("\n").filter((l) => l.includes("guide.mjs")).join(" "));
console.log(errors.length ? "PAGE ERRORS\n" + [...new Set(errors)].join("\n") : "no page errors"); process.exit(errors.length || all.some((a) => a.reason) ? 1 : 0);
