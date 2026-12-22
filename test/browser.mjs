// Drives real Chrome against a running server: node test/browser.mjs [url]
// Two browsers share a room, build, fight and take screenshots into shots/.
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { MID, T } from "../src/defs.js";
const MID_PX = (MID + 0.5) * T;
const url = process.argv[2] || "http://localhost:8787";
await mkdir("shots", { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const errors = [];
const open = async (o, path = "") => { const c = await b.newContext(o); const p = await c.newPage(); p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text())); p.setDefaultTimeout(8000); await p.goto(url + path); return p; };
const step = (s) => console.log("ok", s);
const a = await open({ viewport: { width: 1440, height: 810 } });
await a.waitForTimeout(1500);
await a.screenshot({ path: "shots/1-home.png" });
await a.fill("#name", "Jesse"); await a.click('#homeRoles [data-role=builder]'); await a.click("#enter");
await a.waitForSelector("#lobby:not([hidden])");
const code = await a.textContent("#bigCode");
step("host got code " + code);
const p = await open({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, "/" + code);
await p.waitForTimeout(800); await p.screenshot({ path: "shots/2-invite-phone.png" });
await p.fill("#name", "Phone Pal"); await p.tap("#homeRoles [data-role=digger]"); await p.tap("#enter"); await p.waitForSelector("#lobby:not([hidden])");
await a.waitForFunction(() => document.querySelectorAll("#crew li").length === 2);
step("second player joined by link");
await a.screenshot({ path: "shots/3-lobby.png" });
await a.click("#start"); await a.waitForSelector("#hud:not([hidden])"); await p.waitForSelector("#hud:not([hidden])");
await a.waitForTimeout(1500);
const scrap = () => a.$eval("#scrap b", (n) => +n.textContent);
const before = await scrap();
await a.keyboard.press("b"); await a.waitForSelector("#build:not([hidden])"); await a.keyboard.press("1");
await a.mouse.move(720, 190); await a.waitForTimeout(150); await a.screenshot({ path: "shots/4-build.png" });
await a.mouse.down(); await a.mouse.move(860, 190, { steps: 6 }); await a.waitForTimeout(400); await a.mouse.up();
await a.waitForTimeout(400); const after = await scrap();
if (after >= before) throw new Error(`placing cost nothing: ${before} -> ${after}`);
step(`placed walls, scrap ${before} -> ${after}`);
await a.keyboard.press("Escape"); await a.keyboard.down("KeyW"); await a.waitForTimeout(500); await a.keyboard.up("KeyW"); await a.keyboard.down("KeyE"); await a.waitForTimeout(2500); await a.keyboard.up("KeyE");
await a.screenshot({ path: "shots/5-surface.png" });
await p.screenshot({ path: "shots/6-phone.png" });
await p.tap("#buildBtn"); await p.waitForSelector("#build:not([hidden])"); await p.waitForTimeout(200); await p.screenshot({ path: "shots/6b-phone-build.png" }); await p.tap("#build .shut"); await p.waitForSelector("#gear", { state: "visible" }); step("phone build menu opens and closes");
await p.tap("#craftBtn"); await p.waitForSelector("#rackList button"); await p.waitForTimeout(200); await p.screenshot({ path: "shots/6c-phone-rack.png" }); await p.tap("#craftShut"); step("phone weapon menu opens and closes");
const box = await p.$eval("#moveStick", (n) => { const r = n.getBoundingClientRect(); return [r.x + 60, r.y + 60]; });
const cdp = await p.context().newCDPSession(p); const touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
const where = () => p.evaluate(() => { const h = window.__hatch(); return { x: h.x, y: h.y }; });
const w0 = await where();
await touch("touchStart", [box]); await touch("touchMove", [[box[0] + 40, box[1] - 6]]); await p.waitForTimeout(700); await touch("touchEnd", []);
const w1 = await where(); step(`phone stick moved player ${w0?.x | 0},${w0?.y | 0} -> ${w1?.x | 0},${w1?.y | 0}`);
// Craft a weapon, throw, jump: all through the real keys and buttons.
const mine = () => a.evaluate(() => { const m = window.__hatch().me; return { gun: m.gun, nade: m.nade, air: performance.now() - (m.jumpAt || 0) < 500 }; });
// Crafting only works beside The Hatch, and the walk above may have led away from it.
for (let n = 0; n < 12; n++) {
  const m = await a.evaluate(() => { const { me } = window.__hatch(); return { x: me.x, y: me.y }; });
  const dx = MID_PX - m.x, dy = MID_PX - m.y;
  if (Math.hypot(dx, dy) < 125) break;
  const key = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "KeyD" : "KeyA") : dy > 0 ? "KeyS" : "KeyW";
  await a.keyboard.down(key); await a.waitForTimeout(150); await a.keyboard.up(key);
}
// The rack: walk to it, open it with E and take the better gun.
if ((await mine()).gun !== "wrench") throw new Error("should start with a wrench");
await a.screenshot({ path: "shots/4a-wrench.png" });
const walkTo = async (x, y, near) => { for (let n = 0; n < 90; n++) { const m = await a.evaluate(() => { const h = window.__hatch(); return { x: h.x, y: h.y }; }), dx = x - m.x, dy = y - m.y; if (Math.hypot(dx, dy) < near) return; const key = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "KeyD" : "KeyA") : dy > 0 ? "KeyS" : "KeyW"; await a.keyboard.down(key); await a.waitForTimeout(90); await a.keyboard.up(key); } throw new Error("could not walk there"); };
// Round The Hatch, then east to the rack.
const px = (n) => MID_PX + n * T, s0 = await a.evaluate(() => { const h = window.__hatch(); return { x: h.x, y: h.y }; });
if (s0.x < px(1.6)) { const row = s0.y < MID_PX ? px(-3.1) : px(3.1); await walkTo(s0.x, row, 12); await walkTo(px(3.1), row, 12); }
await walkTo(px(3.1), px(-1.3), 12); await walkTo(px(4.6), px(-1.3), 12);
await a.waitForTimeout(300); await a.screenshot({ path: "shots/4a-rack.png" });
if (await a.$eval("#craft", (n) => n.hidden)) await a.keyboard.press("e"); await a.waitForSelector("#craft:not([hidden])"); await a.waitForTimeout(300); await a.screenshot({ path: "shots/4a-rack-menu.png" });
const special = await a.evaluate(() => window.__hatch().V.rack[0]); await a.click("#rackList button:nth-child(2)");
await a.waitForFunction((k) => window.__hatch().me.gun === k, special); if (!(await a.$eval("#craft", (n) => n.hidden))) throw new Error("rack menu stayed open"); step("took the " + special + " from the rack");
await a.keyboard.press("c"); await a.waitForSelector("#craft:not([hidden])"); await a.waitForTimeout(300); await a.screenshot({ path: "shots/4b-craft.png" });
const pickGun = special === "shotgun" ? ["Rifle", "rifle"] : ["Shotgun", "shotgun"];
await a.click(`#craftList button:has(b:text-is("${pickGun[0]}"))`); await a.waitForFunction((k) => window.__hatch().me.gun === k, pickGun[1], { timeout: 4000 }); step("crafted a " + pickGun[1]); await a.keyboard.press("c");
await a.mouse.move(900, 200); await a.keyboard.press("Space"); if (!(await mine()).air) throw new Error("jump did nothing");
await a.keyboard.press("g"); await a.waitForTimeout(450); await a.screenshot({ path: "shots/4c-grenade.png" }); if ((await mine()).nade !== 1) throw new Error("grenade not thrown"); step("jumped and threw a grenade");
await a.waitForTimeout(420); await a.screenshot({ path: "shots/4d-boom.png" });
await a.keyboard.press("z"); await a.waitForTimeout(250); if ((await mine()).gun === pickGun[1]) throw new Error("weapon did not switch"); step("switched weapon");
await a.keyboard.press("1"); await a.waitForTimeout(200); if ((await mine()).gun !== "pistol") throw new Error("number key did not switch weapon"); await a.keyboard.press("2"); await a.waitForTimeout(200);
await a.keyboard.press("b"); await a.keyboard.press("4"); await a.mouse.move(900, 330); await a.keyboard.press("r"); await a.waitForTimeout(200); await a.screenshot({ path: "shots/4e-turret.png" }); await a.keyboard.press("Escape");
await a.keyboard.press("Enter");
await p.tap("#ready");
await a.waitForFunction(() => /^Wave 1/.test(document.querySelector("#phase").textContent), null, { timeout: 15000 });
step("both readied up, wave 1 started"); await a.waitForTimeout(1200); await a.screenshot({ path: "shots/7-wave.png" });
await a.mouse.down(); await a.waitForTimeout(14000); await a.screenshot({ path: "shots/8-fight.png" }); await a.mouse.up();
await walkTo(MID_PX + 2.4 * T, MID_PX, 14); await a.keyboard.press("f"); await a.waitForFunction(() => window.__hatch().me.l === 1); await a.waitForTimeout(700); await a.screenshot({ path: "shots/9-underground.png" });
step(`frame time ${await a.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(); const f = () => (++n < 60 ? requestAnimationFrame(f) : r(((performance.now() - t) / 60).toFixed(1))); requestAnimationFrame(f); }))} ms, quality level ${await a.evaluate(() => window.__hatch().R.level)}`);
await a.reload(); await a.waitForTimeout(700);
await b.close();
console.log(errors.length ? "PAGE ERRORS\n" + [...new Set(errors)].join("\n") : "no page errors"); process.exit(errors.length ? 1 : 0);
