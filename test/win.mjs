// The maps, the win, endless mode, records and the share picture, in real Chrome: npm run build, then node test/win.mjs
// The real room code runs in here behind a stand-in connection, so no server is needed and wave 10 is a moment away.
import { chromium } from "playwright";
import { mkdir, readFile } from "node:fs/promises";
import { Room } from "../src/room.js";
import { MAP_IDS, MID, T, W } from "../src/defs.js";
await mkdir("shots", { recursive: true });
const b = await chromium.launch({ channel: "chrome" }), errors = [], types = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", woff2: "font/woff2", mp3: "audio/mpeg", jpg: "image/jpeg" };
const check = (ok, what) => { if (!ok) throw new Error(what); console.log("ok", what); };
async function open(room, o) {
  const c = await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], ...o }), p = await c.newPage(); p.setDefaultTimeout(10000);
  p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.route("http://localhost:9/**", async (r) => { const path = new URL(r.request().url()).pathname.slice(1); if (path === "api/room") return r.fulfill({ json: { code: "TEST" } }); const f = path.includes(".") ? path : "index.html"; try { await r.fulfill({ body: await readFile("dist/" + f), contentType: types[f.split(".").pop()] || "application/octet-stream" }); } catch { await r.fulfill({ status: 404 }); } });
  await p.routeWebSocket(/api\/room/, (ws) => { const conn = { send: (s) => { try { ws.send(s); } catch {} }, close: () => ws.close() }; room.open(conn); ws.onMessage((m) => room.message(conn, m)); ws.onClose(() => room.close(conn)); });
  await p.goto("http://localhost:9/"); return p;
}
const rooms = []; const timer = setInterval(() => { for (const r of rooms) r.tick(0.05); }, 50);
const start = (seed) => { const r = new Room("TEST", seed); r.target = 6; rooms.push(r); return r; };
const winNow = (g) => { g.phase = "wave"; g.wave = 10; g.timer = 1; g.queue = []; g.robots.clear(); };
const spot = (g) => { // somewhere worth a picture
  const mean = (l) => [l.reduce((a, i) => a + (i % W), 0) / l.length, l.reduce((a, i) => a + Math.floor(i / W), 0) / l.length];
  if (g.map === "river") return mean(g.bridges.slice().sort((a, b) => Math.hypot((a % W) - MID, a / W - MID) - Math.hypot((b % W) - MID, b / W - MID)).slice(0, 9));
  if (g.map === "ruins") return [MID + 10, MID + 10];
  const s = [...g.structs.values()].find((q) => q.k === "ladder"); return s ? [s.cx - Math.sign(s.cx - MID) * 0.3, s.cy] : [MID, MID + 3];
};
await Promise.all([
  ...MAP_IDS.map(async (map, n) => {
    const r = start(n + 11), p = await open(r, { viewport: { width: 1440, height: 810 } });
    await p.click("#enter"); await p.waitForSelector("#lobby:not([hidden])"); await p.fill("#name", "Jesse"); await p.selectOption("#mapPick", map); await p.waitForFunction((t) => document.querySelector("#mapPick").value === t && !/different/.test(document.querySelector("#mapNote").textContent), map);
    if (map === "river") await p.screenshot({ path: "shots/map-lobby.png" });
    await p.click("#start"); await p.waitForSelector("#hud:not([hidden])"); check(r.world.map === map, `${map}: the pick starts that map`);
    await p.waitForTimeout(900); await p.screenshot({ path: `shots/map-${map}-start.png` });
    const g = r.world, [x, y] = spot(g), me = [...g.players.values()].find((q) => !q.bot); me.x = me.inp.x = (x + 0.5) * T; me.y = me.inp.y = (y + 0.5) * T; me.warp++; // a message already on its way walks them back up to half a tile
    await p.waitForTimeout(3000); await p.screenshot({ path: `shots/map-${map}.png` });
    if (map === "outpost") { await p.keyboard.press("f"); await p.waitForFunction(() => window.__hatch().me.l === 1); await p.waitForTimeout(900); await p.screenshot({ path: "shots/map-outpost-below.png" }); check(true, "outpost: F goes down the second hatch"); }
  }),
  (async () => {
    const r = start(3), p = await open(r, { viewport: { width: 1440, height: 810 } }), q = await open(r, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await p.click("#enter"); await p.waitForSelector("#lobby:not([hidden])"); await p.fill("#name", "Jesse"); await q.tap("#enter"); await q.waitForSelector("#lobby:not([hidden])"); await q.fill("#name", "Phone Pal");
    await p.waitForTimeout(500); check(await q.isDisabled("#mapPick"), "a guest sees the map but can't change it"); await q.screenshot({ path: "shots/win-guest-lobby.png" });
    await p.click("#start"); await p.waitForSelector("#hud:not([hidden])"); await q.waitForSelector("#hud:not([hidden])"); await q.waitForTimeout(700); await q.screenshot({ path: "shots/win-phone-start.png" });
    r.world.phase = "wave"; r.world.wave = 1; r.world.queue = [{ k: "scuttler", at: 1e9 }]; await p.waitForFunction(() => document.querySelector("#phase").textContent === "Wave 1 of 10"); check(true, "the clock says wave 1 of 10");
    { let n = 0; for (const c of r.world.players.values()) { n++; Object.assign(c.stats, { kills: 40 * n, built: 90 - 9 * n, fixed: 300 * n, dug: 700 - 80 * n, food: 25 * n, revived: n }); } r.world.kills = 1240; r.world.wrecked = 87; }
    winNow(r.world); await p.waitForSelector("#end:not([hidden])"); await q.waitForSelector("#end:not([hidden])");
    check((await p.textContent("#endTitle")) === "You made it to dawn", "wave 10 wins"); check(/^New best as a duo!$/.test(await p.textContent("#record")), "and sets a record");
    check((await p.isVisible("#more10")) && !(await q.isVisible("#more10")) && (await q.isVisible("#endWait")), "only the host can keep going");
    for (const [x, id] of [[p, "#more10"], [q, "#shareCard"]]) check(await x.$eval(id, (n) => n.getBoundingClientRect().bottom < innerHeight), `${id} is on screen without scrolling`);
    await p.screenshot({ path: "shots/win-host.png" }); await q.screenshot({ path: "shots/win-phone.png" });
    await p.bringToFront(); await p.click("#shareCard"); await p.waitForFunction(() => /copied|saved/i.test(document.querySelector("#shareCard").textContent)); console.log("  share button:", await p.textContent("#shareCard"));
    const png = await p.evaluate(async () => { try { const [i] = await navigator.clipboard.read(), blob = await i.getType("image/png"); return await new Promise((d) => { const f = new FileReader(); f.onload = () => d(f.result.split(",")[1]); f.readAsDataURL(blob); }); } catch (e) { return null; } });
    if (png) { const { writeFile } = await import("node:fs/promises"); await writeFile("shots/win-card.png", Buffer.from(png, "base64")); } check(!!png, "the picture is on the clipboard");
    // The same card with every seat taken by a person, the longest names there are, and the longest headline.
    const full = await p.evaluate(() => window.__hatch().card({ won: true, held: 23, kills: 48210, map: "outpost", rows: Array.from({ length: 16 }, (_, k) => ({ name: "WWWWWWWWWWWWWW", role: ["builder", "medic", "cook"][k % 3], kills: k })), awards: ["Robot Wrecker", "Master Builder", "Duct Tape Hero", "Mole Person", "Guardian Angel"].map((title) => ({ title, name: "WWWWWWWWWWWWWW", value: 12345, unit: "scrap dug" })) }));
    await (await import("node:fs/promises")).writeFile("shots/win-card-full.png", Buffer.from(full.split(",")[1], "base64"));
    await p.click("#more10"); await p.waitForSelector("#hud:not([hidden])"); await q.waitForSelector("#hud:not([hidden])"); check(await p.isHidden("#end"), "the host keeps going and everyone is back in"); await p.waitForTimeout(500); await p.screenshot({ path: "shots/win-endless.png" });
    r.world.phase = "wave"; r.world.wave = 13; r.world.queue = [{ k: "scuttler", at: 1e9 }]; await p.waitForFunction(() => document.querySelector("#phase").textContent === "Wave 13"); r.world.finish();
    await p.waitForSelector("#end:not([hidden])"); check((await p.textContent("#endTitle")) === "You held for 12 waves", "endless counts on"); check(await p.isHidden("#more10"), "no way on after The Hatch falls");
    await p.click("#again"); await p.waitForSelector("#lobby:not([hidden])"); check(/held 12 waves\. Made it to dawn once/.test(await p.textContent("#best")), "the lobby shows your best"); await p.screenshot({ path: "shots/win-lobby.png" });
  })(),
]);
clearInterval(timer); await b.close();
console.log(errors.length ? "PAGE ERRORS\n" + [...new Set(errors)].join("\n") : "no page errors"); process.exit(errors.length ? 1 : 0);
