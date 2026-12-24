// Every gun's flash and smoke start at the end of its barrel, for the person firing and for somebody watching, in real Chrome: npm run build, then node test/muzzle.mjs
// The real room code runs in here behind a stand-in connection, so no server is needed.
import { launch } from "./chrome.mjs";
import { mkdir, readFile } from "node:fs/promises";
import { Room } from "../src/room.js";
import { WEAPONS, MID, T, W } from "../src/defs.js";
import { TIP } from "../src/client/grips.js";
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
other.own = new Set(); other.gun = "fists"; // so the only gun drawn is the one being tested
g.phase = "build"; g.timer = 1e4; for (let y = -5; y <= 5; y++) for (let x = 5; x <= 17; x++) g.setTerr(0, (MID + y) * W + MID + x, 0);
const put = (q, x, y) => { q.l = 0; q.x = q.inp.x = x; q.y = q.inp.y = y; q.warp++; }; put(me, mid(MID + 11), mid(MID)); put(other, mid(MID + 11) - 130, mid(MID)); await a.waitForTimeout(6000); // the banner goes first
// Notes where each gun was last drawn, then how far from its barrel each flash and puff of smoke starts.
for (const p of [a, w]) await p.evaluate(([id, TIP]) => {
  const { R } = window.__hatch(), put = R.put, fire = R.gunfire, bit = R.bit; let drawn = null, firing = false; window.off = []; window.smoke = 0;
  R.put = function (name, m, ...o) { if (this === R && TIP[name] && window.gun === name) drawn = [name, m.toArray()]; return put.call(this, name, m, ...o); };
  R.bit = function (o) { if (firing && !o.add) window.smoke++; return bit.call(this, o); };
  R.gunfire = function (q, k, ...o) {
    firing = q.id === id; const at = fire.call(this, q, k, ...o); firing = false;
    if (q.id === id && drawn?.[0] === k) { const [x, y] = TIP[k], e = drawn[1], tip = [0, 2, 1].map((n) => e[n] * x + e[n + 4] * y + e[n + 12]); window.off.push(Math.hypot(...tip.map((v, n) => v - at[n]))); }
    return at;
  };
}, [me.id, TIP]);
for (const k of Object.keys(TIP)) for (const [dx, dy] of [[150, 50], [-120, 90], [40, -140]]) {
  me.own = new Set([k]); me.gun = k; me.load = 0; me.cd = 0; me.mag[k] = WEAPONS[k].mag; g.ammo = 200;
  for (const p of [a, w]) await p.evaluate((k) => { window.gun = k; window.off = []; window.smoke = 0; }, k);
  await a.mouse.move(...(await a.evaluate(([x, y]) => window.__hatch().R.screen(x, y), [me.x + dx, me.y + dy]))); await a.waitForTimeout(WEAPONS[k].cd > 0.7 ? 1100 : 450);
  await a.mouse.down(); await Promise.all([a, w].map((p) => p.waitForFunction(() => window.off.length))); await a.mouse.up(); await a.waitForTimeout(200); // the room hears about the release before the next gun is handed over
  for (const [p, who] of [[a, "you"], [w, "a friend"]]) { const got = await p.evaluate(() => [Math.max(...window.off), window.smoke]); check(got[0] < 2.5, `${k} aimed ${dx},${dy}, seen by ${who}: flash ${got[0].toFixed(2)} from the barrel's end`); if (k !== "flamer") check(got[1] > 0, `${k}, seen by ${who}: smoke`); }
}
clearInterval(timer); await b.close();
console.log(errors.length ? "PAGE ERRORS\n" + [...new Set(errors)].join("\n") : "no page errors"); process.exit(errors.length ? 1 : 0);
