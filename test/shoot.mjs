// The Shoot button on phones: npm run build, then node test/shoot.mjs. The real room code runs in here, so no server is needed.
// Real touches, held for as long as a thumb would. Screenshots go in shots/shoot-*.png.
import { launch } from "./chrome.mjs";
import { mkdir, readFile } from "node:fs/promises";
import { Room } from "../src/room.js";
import { MID, T, W } from "../src/defs.js";
await mkdir("shots", { recursive: true });
const b = await launch(), errors = [], bad = [], rooms = [], mid = (c) => (c + 0.5) * T, types = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", woff2: "font/woff2", mp3: "audio/mpeg", jpg: "image/jpeg" };
const timer = setInterval(() => { for (const r of rooms) r.tick(0.05); }, 50);
async function play(name, width, height) {
  const ok = (yes, what) => { if (yes) console.log("ok", `${name}: ${what}`); else bad.push(`${name}: ${what}`); };
  const r = new Room("TEST", 11); r.target = 1; rooms.push(r);
  const p = await (await b.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true })).newPage(); p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.route("http://localhost:9/**", async (q) => { const path = new URL(q.request().url()).pathname.slice(1); if (path === "api/room") return q.fulfill({ json: { code: "TEST" } }); const f = path.includes(".") ? path : "index.html"; try { await q.fulfill({ body: await readFile("dist/" + f), contentType: types[f.split(".").pop()] || "application/octet-stream" }); } catch { await q.fulfill({ status: 404 }); } });
  await p.routeWebSocket(/api\/room/, (ws) => { const conn = { send: (s) => { try { ws.send(s); } catch {} }, close: () => ws.close() }; r.open(conn); ws.onMessage((m) => r.message(conn, m)); ws.onClose(() => r.close(conn)); });
  await p.goto("http://localhost:9/"); await p.tap("#enter"); await p.waitForSelector("#lobby:not([hidden])"); await p.selectOption("#mapPick", "field"); await p.click("#start"); await p.waitForSelector("#hud:not([hidden])");
  const g = r.world, me = [...g.players.values()][0], cx = MID + 11, at = [mid(cx), mid(MID)];
  g.phase = "wave"; g.wave = 3; g.timer = 0; g.queue = [{ k: "scuttler", at: 1e9 }]; g.animals.clear(); g.arm(me, "rifle"); me.max = me.hp = 1e6;
  for (const l of [0, 1]) for (let y = -6; y <= 6; y++) for (let x = -5; x <= 9; x++) g.setTerr(l, (MID + y) * W + cx + x, l && y < -1 ? 1 : 0);
  const go = (l) => { me.l = l; me.x = me.inp.x = at[0]; me.y = me.inp.y = at[1]; me.warp++; }, foe = (dx, dy, l = 0, k = "scuttler") => { const e = g.spawnRobot(k, l, at[0] + dx * T, at[1] + dy * T); e.hp = e.max = 5000; e.stun = 1e9; e.hunt = e.raid = false; return e; }, hurt = (e) => e.hp < 5000, heal = () => { for (const e of g.robots.values()) e.hp = 5000; me.mag.rifle = 24; };
  go(0); await p.waitForTimeout(700);
  const cdp = await p.context().newCDPSession(p), mids = async (s) => { const q = await p.locator(s).boundingBox(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; }, finger = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map((q, id) => ({ ...q, id })) });
  const shoot = await mids("#tShoot"), stick = await mids("#moveStick"), hold = async (ms) => { await finger("touchStart", [shoot]); await p.waitForTimeout(ms); await finger("touchEnd", []); await p.waitForTimeout(150); };
  ok((await p.locator("#aimStick").count()) === 0 && (await p.locator("#touch .stick").count()) === 1, "one stick, to walk with");
  const clash = await p.evaluate(() => { const q = [...document.querySelectorAll("#touch > *, #gear")].filter((n) => n.offsetWidth).map((n) => [n.id, n.getBoundingClientRect(), n.matches("button")]), hit = []; q.forEach(([a, x, round], i) => q.slice(i + 1).forEach(([c, y, too]) => { const over = round && too ? Math.hypot(x.x + x.width / 2 - y.x - y.width / 2, x.y + x.height / 2 - y.y - y.height / 2) < (x.width + y.width) / 2 - 1 : x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1; if (over) hit.push(a + "+" + c); })); return hit; });
  ok(!clash.some((q) => q.includes("tShoot")), `Shoot overlaps no other button ${clash}`);
  const near = foe(-3, 1), far = foe(5, -2); await p.waitForTimeout(400); await hold(900);
  ok(hurt(near) && !hurt(far), "it hits the nearest robot, wherever you face"); const left = me.mag.rifle; await p.waitForTimeout(500); ok(me.mag.rifle === left, "and stops when you let go");
  heal(); await finger("touchStart", [stick]); await finger("touchMove", [{ x: stick.x + 40, y: stick.y }]); await finger("touchStart", [{ x: stick.x + 40, y: stick.y }, shoot]); await p.waitForTimeout(600); await p.screenshot({ path: `shots/shoot-${name}.png` }); const x = me.x; await finger("touchEnd", []); ok(x > at[0] + 30 && hurt(near), "you can walk away from it while shooting it"); await p.waitForTimeout(200);
  go(0); heal(); g.robots.delete(near.id); await p.waitForTimeout(500); await hold(700); ok(hurt(far), "then the next one");
  // Tapping one stays on it, though another is closer.
  const tapOn = async (e) => { const c = await p.evaluate((id) => { const h = window.__hatch(), q = h.V.robots.get(id); return h.R.screen(q.rx, q.ry, q.r); }, e.id); await p.touchscreen.tap(...c); await p.waitForTimeout(150); };
  go(0); far.x = at[0] + 2 * T; far.y = at[1] - 3 * T; const close = foe(-1.5, 1); await p.waitForTimeout(700); heal(); await tapOn(far); await p.screenshot({ path: `shots/shoot-${name}-lock.png` }); await hold(700); ok(hurt(far) && !hurt(close), "a tap stays on that robot, though another is closer");
  heal(); await tapOn(far); await hold(700); ok(hurt(close) && !hurt(far), "and a second tap lets go");
  heal(); await tapOn(far); g.robots.delete(far.id); await p.waitForTimeout(400); await hold(700); ok(hurt(close), "when it is gone, back to the nearest"); g.robots.delete(close.id);
  // Out of reach: no shots, but you turn to face it.
  const away = foe(-9, 0); g.arm(me, "shotgun"); me.gun = "shotgun"; me.mag.shotgun = 6; await p.waitForTimeout(500); { const was = me.mag.shotgun; await finger("touchStart", [shoot]); await p.waitForTimeout(700); const faces = await p.evaluate(() => Math.cos(window.__hatch().me.aim)); await p.screenshot({ path: `shots/shoot-${name}-far.png` }); await finger("touchEnd", []); ok(was > 0 && me.mag.shotgun === was && !hurt(away), `out of reach, it holds fire ${was} ${me.mag.shotgun}`); ok(faces < -0.9, "and you turn to face it"); ok(await p.evaluate(() => document.querySelector("#tShoot").classList.contains("far")), "and the button is dimmed"); }
  away.x = at[0] - 3 * T; await p.waitForTimeout(500); await hold(300); ok(me.mag.shotgun < 6 && hurt(away), "and once it is in reach, it fires");
  g.robots.delete(away.id); me.gun = "rifle"; await p.waitForTimeout(300);
  heal(); me.nade = 3; g.robots.delete(far.id); const third = foe(4, 3); await p.waitForTimeout(500); await p.tap("#tNade"); await p.waitForTimeout(1300); ok(hurt(third), "Throw lands a grenade on it");
  g.robots.delete(third.id); const deer = g.addAnimal("deer", at[0] - 90, at[1] - 20) ?? [...g.animals.values()].at(-1); await p.waitForTimeout(250); const hp = deer.hp; await hold(500); ok(deer.hp < hp || deer.dead, "with no robots about it goes for an animal"); g.animals.clear();
  // Underground: one is close but behind dirt, the other is in the tunnel.
  go(1); heal(); const hid = foe(0, -3, 1), seen = foe(5, 0, 1); await p.waitForTimeout(900); await hold(800); ok(hurt(seen) && !hurt(hid), "underground it skips a closer one behind dirt");
  await finger("touchStart", [shoot]); await p.waitForTimeout(200); await finger("touchCancel", []); await p.waitForTimeout(250); const mag = me.mag.rifle; await p.waitForTimeout(400); ok(me.mag.rifle === mag, "a cancelled touch stops it too");
  await p.context().close(); rooms.splice(rooms.indexOf(r), 1);
}
await Promise.all([["portrait", 390, 844], ["small", 320, 568], ["landscape", 844, 390], ["short", 667, 375]].map((q) => play(...q).catch((e) => bad.push(`${q[0]}: ${e.message.slice(0, 300)}`))));
clearInterval(timer); await b.close();
for (const e of [...bad, ...new Set(errors)]) console.log("BAD", e);
process.exit(bad.length || errors.length ? 1 : 0);
