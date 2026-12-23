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
await a.click("#enter"); await a.waitForSelector("#lobby:not([hidden])"); await a.fill("#name", "Jesse"); await a.click('#jobTiles [data-role=builder]');
await a.waitForSelector("#lobby:not([hidden])");
const code = await a.textContent("#bigCode");
step("host got code " + code);
const p = await open({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, "/" + code);
await p.waitForTimeout(800); await p.screenshot({ path: "shots/2-invite-phone.png" });
await p.tap("#enter"); await p.waitForSelector("#lobby:not([hidden])"); await p.fill("#name", "Phone Pal"); await p.tap("#jobTiles [data-role=digger]");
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
await p.tap("#craftBtn"); await p.waitForSelector("#craftList button"); await p.waitForTimeout(200); await p.screenshot({ path: "shots/6c-phone-rack.png" }); await p.tap("#craftShut"); step("phone craft menu opens and closes");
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
// Scavenge: walk to the nearest gun on the surface and hold E.
if ((await mine()).gun !== "fists") throw new Error("should start unarmed");
await a.screenshot({ path: "shots/4a-fists.png" });
// Pushing into a corner gets nowhere, so after a press that did not move us, try the other direction.
const walkTo = async (x, y, near, tries = 90) => { let was, stuck = false; for (let n = 0; n < tries; n++) { const m = await a.evaluate(() => { const h = window.__hatch(); return { x: h.x, y: h.y }; }), dx = x - m.x, dy = y - m.y; if (Math.hypot(dx, dy) < near) return; stuck = !!was && Math.hypot(m.x - was.x, m.y - was.y) < 0.5 && !stuck; was = m; const key = Math.abs(dx) > Math.abs(dy) !== stuck ? (dx > 0 ? "KeyD" : "KeyA") : dy > 0 ? "KeyS" : "KeyW"; await a.keyboard.down(key); await a.waitForTimeout(Math.min(90, Math.max(30, Math.abs(key === "KeyD" || key === "KeyA" ? dx : dy) * 5))); await a.keyboard.up(key); } throw new Error("could not walk there"); };
// Around whatever is in the way, tile by tile, turning only at corners.
const route = async (tx, ty, again = 4) => {
  const path = await a.evaluate(([tx, ty, T]) => {
    const { V, x, y } = window.__hatch(), W = 57, at = (x, y) => Math.floor(y / T) * W + Math.floor(x / T), free = (i) => i >= 0 && i < W * W && !V.terr[0][i] && !V.grid[0][i], start = at(x, y), want = at(tx, ty), from = new Map([[start, -1]]);
    for (const [i] of from) for (const j of [i + 1, i - 1, i + W, i - W]) if (!from.has(j) && free(j)) from.set(j, i);
    const goal = [want, want + W, want + 1, want - 1, want - W].find((i) => from.has(i)); // the spot itself may be taken
    const out = []; for (let i = goal; i !== undefined && i !== -1; i = from.get(i)) out.unshift(i);
    return out.filter((i, k) => !k || k === out.length - 1 || out[k + 1] - i !== i - out[k - 1]).map((i) => [((i % W) + 0.5) * T, (Math.floor(i / W) + 0.5) * T]);
  }, [tx, ty, T]);
  // Snagged on a corner, or somebody built in the way: plan again from here.
  try { for (const [x, y] of path) await walkTo(x, y, 9, 45); } catch (e) { if (!again) throw e; await route(tx, ty, again - 1); }
};
const gun = await a.evaluate(() => { const { V, x, y } = window.__hatch(); return V.strays.filter((o) => !o.l).sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y))[0]; });
await route(gun.x, gun.y - T); await a.waitForTimeout(300); await a.screenshot({ path: "shots/4a-gun.png" });
await a.keyboard.down("KeyE"); await a.waitForFunction((k) => window.__hatch().me.gun === k, gun.k); await a.keyboard.up("KeyE"); step("picked up a " + gun.k + " from the ground");
// The rack: walk home, build one and take a pistol from it.
const px = (n) => MID_PX + n * T;
await route(px(5), px(-1)); await a.waitForTimeout(500);
if (!(await a.evaluate(() => window.__hatch().V.rackUp()))) {
  await a.keyboard.press("b"); await a.click('#build [data-k="rack"]');
  const [sx, sy] = await a.evaluate(([x, y]) => { const { R } = window.__hatch(); let best = [0, 0], bd = 1e9; for (let sx = 300; sx < 1200; sx += 6) for (let sy = 120; sy < 680; sy += 6) { const [wx, wy] = R.toWorld(sx, sy), d = Math.hypot(wx - x, wy - y); if (d < bd) (bd = d), (best = [sx, sy]); } return best; }, [px(6), px(-2)]);
  await a.mouse.move(sx, sy); await a.waitForTimeout(200); await a.screenshot({ path: "shots/4a-rack-ghost.png" });
  await a.mouse.down(); await a.waitForTimeout(80); await a.mouse.up(); await a.keyboard.press("Escape");
  await a.keyboard.down("KeyE"); await a.waitForFunction(() => window.__hatch().V.rackUp()); await a.keyboard.up("KeyE"); step("built the weapon rack");
}
await a.waitForTimeout(300); await a.screenshot({ path: "shots/4a-rack.png" });
await a.keyboard.press("e"); await a.waitForSelector("#craft:not([hidden])"); await a.waitForTimeout(300); await a.screenshot({ path: "shots/4a-rack-menu.png" });
if (gun.k !== "pistol") { await a.click("#rackList button:nth-child(1)"); await a.waitForFunction(() => window.__hatch().me.gun === "pistol"); step("took a pistol from the rack"); } else await a.click("#craftShut");
const special = gun.k;
const stock = () => a.$$eval("#craftList button b", (ns) => ns.map((n) => n.textContent).join());
await a.keyboard.press("c"); await a.waitForSelector("#craft:not([hidden])"); await a.waitForTimeout(300); await a.screenshot({ path: "shots/4b-craft.png" });
if ((await stock()) !== "Bandage" || (await a.isVisible("#rackList"))) throw new Error("C should only offer bandages"); step("C only offers bandages");
await a.keyboard.press("e"); await a.waitForTimeout(300); if (!(await stock()).endsWith("Rocket tube,Grenade")) throw new Error("the rack should offer guns and grenades"); step("E at the rack offers guns and grenades");
const pickGun = special === "shotgun" ? ["Rifle", "rifle"] : ["Shotgun", "shotgun"];
await a.click(`#craftList button:has(b:text-is("${pickGun[0]}"))`, { timeout: 40000 }); // helpers may have spent the scrap
 await a.waitForFunction((k) => window.__hatch().me.gun === k, pickGun[1], { timeout: 4000 }); step("crafted a " + pickGun[1]); await a.keyboard.press("e"); await a.waitForSelector("#craft", { state: "hidden" });
await a.keyboard.press("e"); await a.waitForSelector("#craft:not([hidden])"); await a.keyboard.down("KeyA"); await a.waitForSelector("#craft", { state: "hidden" }); await a.keyboard.up("KeyA"); await a.keyboard.press("e"); await a.waitForTimeout(200);
if (await a.isVisible("#craft")) throw new Error("the rack opened from too far away"); step("walking away closes the rack, and E does nothing there");
await a.mouse.move(900, 200); await a.keyboard.press("Space"); if (!(await mine()).air) throw new Error("jump did nothing");
await a.keyboard.press("g"); await a.waitForTimeout(450); await a.screenshot({ path: "shots/4c-grenade.png" }); if ((await mine()).nade !== 1) throw new Error("grenade not thrown"); step("jumped and threw a grenade");
await a.waitForTimeout(420); await a.screenshot({ path: "shots/4d-boom.png" });
await a.keyboard.press("z"); await a.waitForTimeout(250); if ((await mine()).gun === pickGun[1]) throw new Error("weapon did not switch"); step("switched weapon");
await a.keyboard.press("1"); await a.waitForTimeout(200); if (!(await a.evaluate(() => { const { me } = window.__hatch(); return me.gun === me.own[0] && me.own.length === 2; }))) throw new Error("number key did not switch weapon, or not two guns"); await a.keyboard.press("2"); await a.waitForTimeout(200);
// The task list says who should do what. Both browsers agree, and each has something of their own.
{
  const list = (q) => q.$$eval("#jobs li", (ns) => ns.map((n) => [n.querySelector("span").textContent.replace(/^(Above|Below): /, "").toLowerCase(), n.querySelector("em")?.textContent]));
  await a.waitForTimeout(400); const [mine, theirs] = await Promise.all([list(a), list(p)]);
  for (const [l, me, other] of [[mine, "Jesse", theirs], [theirs, "Phone Pal", mine]]) {
    if (!l.some(([, w]) => w === "You")) throw new Error(`nothing suggested for ${me}: ${JSON.stringify(l)}`);
    for (const [t, w] of l) if (w === (me === "Jesse" ? "Phone Pal" : "Jesse") && other.some(([u, v]) => u === t && v !== "You")) throw new Error("the lists disagree about: " + t);
  }
  await a.screenshot({ path: "shots/4j-tasks.png" }); await p.screenshot({ path: "shots/4k-phone-tasks.png" }); step("tasks suggested: " + mine.map(([t, w]) => `${w}: ${t}`).join(" | "));
}
// Shoot, then reload with R.
{
  const clip = () => a.evaluate(() => { const { me, V } = window.__hatch(); return { mag: me.mag, load: me.load, gun: me.gun, ammo: V.ammo, shown: document.querySelector("#ammo b").textContent, held: document.querySelector('#guns [aria-pressed="true"] b').textContent }; });
  await a.waitForFunction(() => !window.__hatch().me.load); const full = await clip();
  await a.mouse.move(1000, 420); await a.mouse.down(); await a.waitForTimeout(900); await a.mouse.up(); await a.waitForTimeout(300); const shot = await clip();
  if (shot.mag >= full.mag) throw new Error("shooting did not use the magazine: " + JSON.stringify([full, shot]));
  await a.keyboard.press("r"); await a.waitForFunction(() => window.__hatch().me.load > 0.3); await a.screenshot({ path: "shots/4i-reload.png" });
  await a.waitForFunction(() => !window.__hatch().me.load); await a.waitForTimeout(150); const again = await clip();
  if (again.mag <= shot.mag || again.shown !== String(again.ammo) || again.held !== String(again.mag)) throw new Error("reload went wrong: " + JSON.stringify([shot, again]));
  step(`shot a ${full.gun} from ${full.mag} to ${shot.mag}, R reloaded it to ${again.mag}, pool ${again.ammo}`);
}
// The other player sees both guns, one in hand and one on the back.
const seen = () => p.evaluate(() => { const q = [...window.__hatch().V.players.values()].find((q) => q.name === "Jesse"); return [q.gun, ...q.own.filter((k) => k !== q.gun)].join(); });
const held = () => a.evaluate(() => { const { me } = window.__hatch(); return [me.gun, ...me.own.filter((k) => k !== me.gun)].join(); });
if ((await seen()) !== (await held())) throw new Error("the other player sees different guns"); step("the other player sees " + (await seen()));
for (const [n, x, y] of [["back", 720, 160], ["side", 1100, 420], ["front", 720, 700]]) { await a.mouse.move(x, y); await a.waitForTimeout(250); await a.screenshot({ path: `shots/4f-${n}.png` }); } await p.screenshot({ path: "shots/4f-phone.png" });
// A gun on the ground trades with the one in hand, and the old one stays there.
const other = await a.evaluate(() => { const { V, me } = window.__hatch(); return V.strays.find((o) => !o.l && !me.own.includes(o.k)); });
if (other) {
  await route(other.x, other.y - T); const was = (await mine()).gun; for (let n = 0; n < 4; n++) { const [ox, oy] = await a.evaluate(([x, y]) => { const { R } = window.__hatch(); return R.screen(x, y, 0); }, [other.x, other.y]); await a.mouse.move(ox, oy); await a.waitForTimeout(300); } /* the camera drifts after the cursor, so aim again */ await a.screenshot({ path: "shots/4g-swap.png" });
  await a.keyboard.press("e", { delay: 10 }); await a.waitForFunction((k) => window.__hatch().me.gun === k, other.k).catch(async (e) => { console.log(await a.evaluate(() => { const { me, V, x, y } = window.__hatch(); return JSON.stringify({ gun: me.gun, own: me.own, took: me.took, x, y, inp: me.inp, act: me.act, strays: V.strays }); })); throw e; }); await a.waitForTimeout(500);
  if (!(await a.evaluate(([k, i]) => window.__hatch().V.strays.some((o) => o.k === k && o.i === i), [was, other.i]))) throw new Error("the old gun is not on the ground"); step(`swapped a ${was} for the ${other.k} on the ground`); await a.waitForTimeout(200); await a.screenshot({ path: "shots/4h-swapped.png" });
  await route(px(5), px(-1));
} else step("no different gun left to swap");
await a.keyboard.press("b"); await a.keyboard.press("4"); await a.mouse.move(900, 330); await a.keyboard.press("r"); await a.waitForTimeout(200); await a.screenshot({ path: "shots/4e-turret.png" }); await a.keyboard.press("Escape");
await a.keyboard.press("t"); await a.waitForSelector("#shout:not([hidden])"); await a.keyboard.press("t"); await a.waitForSelector("#shout", { state: "hidden" }); step("T opens the shouts");
// Typed chat. The words are full of game keys, which must do nothing while typing.
const calmly = () => a.evaluate(() => { const h = window.__hatch(); return [Math.round(h.x), Math.round(h.y), h.me.gun, h.me.nade, document.querySelector("#build").hidden, document.querySelector("#craft").hidden].join(); });
const still = await calmly(), words = "brb, digging <b>west</b> 12 gz";
await a.keyboard.press("Enter"); await a.waitForSelector("#chatText:focus"); await a.keyboard.type(words, { delay: 15 }); await a.waitForTimeout(150);
if ((await calmly()) !== still) throw new Error("typing played the game: " + still + " -> " + (await calmly()));
await a.keyboard.press("Enter"); await a.waitForSelector("#chatForm", { state: "hidden" });
for (const q of [a, p]) await q.waitForFunction((w) => document.querySelector("#chatLog li:last-child")?.textContent === "Jesse " + w, words);
await a.screenshot({ path: "shots/6d-chat.png" }); await p.screenshot({ path: "shots/6e-phone-chat.png" });
await p.tap("#chatBtn"); await p.waitForSelector("#chatText:focus"); await p.keyboard.type("on my way"); await p.screenshot({ path: "shots/6f-phone-typing.png" }); await p.keyboard.press("Enter");
await a.waitForFunction(() => document.querySelector("#chatLog li:last-child").textContent === "Phone Pal on my way"); step("typed chat goes both ways");
await a.keyboard.press("Enter"); await a.keyboard.type("never mind"); await a.keyboard.press("Escape"); await a.waitForSelector("#chatForm", { state: "hidden" }); await a.waitForTimeout(200);
if ((await a.$$("#chatLog li")).length !== 2) throw new Error("Escape sent the message"); step("Esc cancels a message");
const isReady = () => a.evaluate(() => !!window.__hatch().me.ready);
if (await isReady()) throw new Error("a key readied up"); 
await a.click("#ready"); await a.waitForFunction(() => window.__hatch().me.ready);
await a.keyboard.press("Enter"); await a.keyboard.press("Escape"); await a.waitForTimeout(300); if (!(await isReady())) throw new Error("Enter pressed the ready button"); step("only a click readies up");
await p.tap("#ready");
await a.waitForFunction(() => /^Wave 1/.test(document.querySelector("#phase").textContent), null, { timeout: 15000 });
step("both readied up, wave 1 started"); await a.waitForTimeout(1200); await a.screenshot({ path: "shots/7-wave.png" });
await a.mouse.down(); await a.waitForTimeout(14000); await a.screenshot({ path: "shots/8-fight.png" }); await a.mouse.up();
await walkTo(MID_PX + 2.4 * T, MID_PX, 14); await a.keyboard.press("f"); await a.waitForFunction(() => window.__hatch().me.l === 1); await a.waitForTimeout(700); await a.screenshot({ path: "shots/9-underground.png" });
step(`frame time ${await a.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(); const f = () => (++n < 60 ? requestAnimationFrame(f) : r(((performance.now() - t) / 60).toFixed(1))); requestAnimationFrame(f); }))} ms, quality level ${await a.evaluate(() => window.__hatch().R.level)}`);
await a.reload(); await a.waitForTimeout(700);
await b.close();
console.log(errors.length ? "PAGE ERRORS\n" + [...new Set(errors)].join("\n") : "no page errors"); process.exit(errors.length ? 1 : 0);
