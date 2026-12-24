// Right click works on what you point at, or looks ahead, in real Chrome: npm run build, then node test/sight.mjs
// The real room code runs in here behind a stand-in connection, so no server is needed.
import { launch } from "./chrome.mjs";
import { mkdir, readFile } from "node:fs/promises";
import { Room } from "../src/room.js";
import { WEAPONS, MID, T, W } from "../src/defs.js";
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
const view = () => a.evaluate(() => { const { R, x, y, me, V } = window.__hatch(), [sx, sy] = R.screen(x, y); return { cx: R.cam.x - x, cy: R.cam.y - y, scope: R.scope, sx, sy, mag: me.mag, x, y, scrap: V.scrap }; });
const point = async (dx, dy) => a.mouse.move(640 + dx, 360 + dy), hold = async (o) => { await a.mouse.down(o); await a.waitForTimeout(700); };
const right = { button: "right" }, arm = async (k) => { me.own = new Set([k]); me.gun = k; me.load = 0; me.cd = 0; if (WEAPONS[k].mag) me.mag[k] = WEAPONS[k].mag; g.ammo = 300; await a.waitForTimeout(250); };
for (const k of Object.keys(WEAPONS)) {
  await arm(k);
  for (const [dx, dy, way] of [[400, 0, "right"], [0, -300, "up"], [0, 300, "down"]]) {
    if (way !== "right" && !/rifle|sniper/.test(k)) continue;
    await point(dx, dy); await a.waitForTimeout(500); const was = await view(); await point(dx * 0.6, dy * 0.6); await a.mouse.down(right); await point(dx, dy); await a.waitForTimeout(700); const on = await view();
    const [ex, ey] = await a.evaluate(([x, y]) => { const h = window.__hatch(); return h.R.screen(h.x + x, h.y + y); }, [Math.sign(dx) * WEAPONS[k].range * T, Math.sign(dy) * WEAPONS[k].range * T]);
    if (k === "sniper" || k === "rifle") await a.screenshot({ path: `shots/sight-${k}-${way}.png` });
    if (k === "sniper") check((await a.evaluate(() => document.querySelector("#clock").classList.contains("veil"))) === (way === "down"), `${k} ${way}: the wave panel ${way === "down" ? "fades, as you are behind it" : "stays"}`);
    await a.mouse.up(right); await a.waitForTimeout(900); const off = await view();
    const moved = Math.hypot(on.cx - was.cx, on.cy - was.cy) / T, want = WEAPONS[k].look?.[0] || 0;
    check(want ? moved > Math.min(want, 3.5) * 0.9 && moved < want + 0.3 : moved < 0.1, `${k} ${way}: the view slides ${moved.toFixed(1)} of ${want} tiles, zoom ${on.scope.toFixed(2)}`);
    if (want) check(ex > 0 && ex < 1280 && ey > -2 && ey < 722, `${k} ${way}: the end of its range is on screen at ${ex.toFixed()},${ey.toFixed()}`);
    check(on.sx > 60 && on.sx < 1220 && on.sy > 60 && on.sy < 625, `${k} ${way}: you stay on screen at ${on.sx.toFixed()},${on.sy.toFixed()}`);
    check(Math.hypot(off.cx - was.cx, off.cy - was.cy) < 3 && off.scope === 1, `${k} ${way}: letting go puts the view back`);
  }
}
// Shooting while looking: the second button must count.
await arm("rifle"); await point(300, -100); await hold(right); const full = me.mag.rifle; await a.mouse.down(); await a.waitForTimeout(700); const mid1 = me.mag.rifle;
check(mid1 < full - 1, `left click fires while right click is held: ${full} to ${mid1}`); await a.mouse.up(); await a.waitForTimeout(300); const rest = me.mag.rifle, still = await view(); await a.waitForTimeout(400);
check(me.mag.rifle === rest && still.scope > 1, "letting go of left click stops firing and keeps looking"); await a.mouse.up(right); await a.waitForTimeout(500); check((await view()).scope === 1, "letting go of right click stops looking");
// Walking is slower.
const walk = async () => { const p = await view(); await a.keyboard.down("d"); await a.waitForTimeout(700); await a.keyboard.up("d"); const q = await view(); await a.waitForTimeout(200); return Math.hypot(q.x - p.x, q.y - p.y); };
const quick = await walk(); put(me, mid(MID + 11), mid(MID)); await a.waitForTimeout(400); await point(300, -100); await hold(right); const slow = await walk(); await a.mouse.up(right);
check(slow / quick > 0.55 && slow / quick < 0.85, `walking while looking is ${(slow / quick).toFixed(2)} of the usual speed`);
// Pointing at a damaged wall works on it, all the way through, even when the cursor leaves it.
put(me, mid(MID + 11), mid(MID)); const wall = g.addStruct("wall", 0, MID + 12, MID, true); wall.hp = 20; await a.waitForTimeout(700);
const over = await a.evaluate(([x, y]) => window.__hatch().R.screen(x, y, 8), [wall.x, wall.y]); await a.mouse.move(...over); await a.waitForTimeout(400); await a.mouse.move(...(await a.evaluate(([x, y]) => window.__hatch().R.screen(x, y, 8), [wall.x, wall.y])));
await hold(right); const fixed = wall.hp, w1 = await view(); check(fixed > 20 && w1.scope === 1, `right click on a damaged wall repairs it: 20 to ${Math.round(fixed)}`);
await point(-300, 200); await a.waitForTimeout(500); check((await view()).scope === 1, "and never turns into looking until you let go"); await a.mouse.up(right); await a.waitForTimeout(300);
wall.hp = 20; await point(-300, -200); await a.waitForTimeout(500); await hold(right); check(wall.hp <= 21 && (await view()).scope > 1, "right click away from it looks ahead instead"); await a.keyboard.down("e"); await a.waitForTimeout(700); await a.keyboard.up("e"); check(wall.hp > 21, "E still works while looking"); await a.mouse.up(right);
// A tower sees further.
const post = g.addStruct("tower", 0, MID + 14, MID, true); for (let i = 0; i < 10; i++) { put(me, post.x, post.y); await a.waitForTimeout(50); } await arm("sniper"); // held there until the browser stops claiming its old spot
await point(-400, 0); // toward the middle, as the view stops a little past the map's edge
 await a.waitForTimeout(500); const t0 = await view(); await hold(right); const t1 = await view(); await a.screenshot({ path: "shots/sight-tower.png" });
check(Math.hypot(t1.cx - t0.cx, t1.cy - t0.cy) / T > 8 && t1.scope < 0.85, `a long rifle in a tower looks ${(Math.hypot(t1.cx - t0.cx, t1.cy - t0.cy) / T).toFixed(1)} tiles, zoom ${t1.scope.toFixed(2)}`); await a.mouse.up(right);
clearInterval(timer); await b.close();
console.log(errors.length ? "PAGE ERRORS\n" + [...new Set(errors)].join("\n") : "no page errors"); process.exit(errors.length ? 1 : 0);
