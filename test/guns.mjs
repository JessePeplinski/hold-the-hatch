// Every gun in somebody's hands, close up, then the newer guns being fired at robots, in real Chrome: npm run build, then node test/guns.mjs [guns]
// Checks what each one does on screen and saves pictures to look at. The real room code runs in here, so no server is needed.
import { launch } from "./chrome.mjs";
import { mkdir, readFile } from "node:fs/promises";
import { Room } from "../src/room.js";
import { WEAPONS, MID, T, W } from "../src/defs.js";
await mkdir("shots", { recursive: true });
const b = await launch(), errors = [], types = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", woff2: "font/woff2", mp3: "audio/mpeg", jpg: "image/jpeg" };
const check = (ok, what) => { if (!ok) throw new Error(what); console.log("ok", what); };
const room = new Room("TEST", 11); room.target = 1;
const p = await (await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 })).newPage(); p.setDefaultTimeout(15000);
p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await p.route("http://localhost:9/**", async (r) => { const path = new URL(r.request().url()).pathname.slice(1); if (path === "api/room") return r.fulfill({ json: { code: "TEST" } }); const f = path.includes(".") ? path : "index.html"; try { await r.fulfill({ body: await readFile("dist/" + f), contentType: types[f.split(".").pop()] || "application/octet-stream" }); } catch { await r.fulfill({ status: 404 }); } });
await p.routeWebSocket(/api\/room/, (ws) => { const conn = { send: (s) => { try { ws.send(s); } catch {} }, close: () => ws.close() }; room.open(conn); ws.onMessage((m) => room.message(conn, m)); ws.onClose(() => room.close(conn)); });
await p.goto("http://localhost:9/");
const timer = setInterval(() => room.tick(0.05), 50), mid = (c) => (c + 0.5) * T;
await p.click("#enter"); await p.waitForSelector("#lobby:not([hidden])"); await p.selectOption("#mapPick", "field"); await p.click("#jobTiles [data-role=medic]"); await p.click("#start"); await p.waitForSelector("#hud:not([hidden])");
const g = room.world, me = [...g.players.values()].find((q) => !q.bot); g.phase = "build"; g.timer = 1e4;
for (let y = -7; y <= 7; y++) for (let x = 5; x <= 22; x++) g.setTerr(0, (MID + y) * W + MID + x, 0);
g.strays.length = 0; me.l = 0; me.x = me.inp.x = mid(MID + 9); me.y = me.inp.y = mid(MID); me.warp++; await p.waitForTimeout(6000); // the banner goes first
const aimAt = async (dx, dy) => p.mouse.move(...(await p.evaluate(([x, y]) => window.__hatch().R.screen(x, y), [me.x + dx, me.y + dy])));
const only = process.argv.slice(2), want = (k) => !only.length || only.includes(k), fresh = ["revolver", "nailer", "lmg", "launcher", "arc"];
for (const k of Object.keys(WEAPONS).filter((k) => WEAPONS[k].mag && want(k))) {
  me.own = new Set(["pistol", k]); me.gun = k; me.mag[k] = WEAPONS[k].mag; me.load = 0; g.ammo = 400; me.cd = 0;
  await p.waitForFunction((k) => window.__hatch().me.gun === k, k);
  await aimAt(150, 60); await p.waitForTimeout(450);
  const [x, y] = await p.evaluate(() => { const { R, me } = window.__hatch(); return R.screen(me.rx, me.ry, 18); });
  await p.screenshot({ path: `shots/gun-${k}.png`, clip: { x: x - 90, y: y - 70, width: 200, height: 140 } });
  if (!fresh.includes(k)) continue;
  const row = await p.evaluate(() => [...document.querySelectorAll("#guns button")].map((b) => { const s = b.querySelector("span"); return [s.textContent, s.scrollWidth <= s.clientWidth + 1 && b.scrollWidth <= b.clientWidth + 1]; }));
  check(row.length === 2 && row.every((q) => q[1]), `${k}: its name fits its button (${row.map((q) => q[0])})`);
  await p.locator("#guns").screenshot({ path: `shots/gun-${k}-row.png` });
  const foes = [[4, 0], [5, 0.9], [6, -0.6]].map(([dx, dy]) => { const e = g.spawnRobot("scuttler", 0, 0, 0); e.x = me.x + dx * T; e.y = me.y + dy * T; e.hp = e.max = 1e5; e.stun = 1e9; return e; });
  await p.evaluate(() => { const { R } = window.__hatch(); window.seen = { beams: 0, flew: 0 }; if (!R.spy) { R.spy = true; const f = R.effect; R.effect = function (...a) { f.apply(this, a); window.seen.beams += this.lines.some((l) => l.path); window.seen.flew += this.flying.some((o) => o.k === "nadeshell"); }; } });
  await aimAt(4 * T, 0); await p.waitForTimeout(250); await p.mouse.down(); await p.waitForFunction((k) => { const { R } = window.__hatch(); return k === "launcher" ? R.flying.some((o) => o.t > o.life * 0.5) : R.lines.some((l) => (k === "arc" ? l.path : l.fast) && l.t > l.life * 0.3); }, k, { polling: "raf" });
  await p.screenshot({ path: `shots/gun-${k}-firing.png`, clip: { x: x - 90, y: y - 170, width: 480, height: 300 } }); await p.waitForTimeout(700); await p.mouse.up(); await p.waitForTimeout(500);
  const lost = foes.map((e) => Math.round(1e5 - e.hp)), seen = await p.evaluate(() => window.seen); check(lost[0] > 0, `${k}: hits ${lost}`);
  if (k === "arc") check(seen.beams && lost.every((n) => n > 0), "arc: lightning is drawn and reaches all three");
  if (k === "launcher") check(seen.flew, "launcher: grenades fly");
  for (const e of foes) { g.robots.delete(e.id); } await p.waitForTimeout(150);
}
// Walking with a machine gun: the browser's guess and the rules agree, so nobody gets pulled back.
if (want("lmg")) {
  const walk = async (k) => { me.own = new Set(["pistol", "lmg"]); me.gun = k; me.x = me.inp.x = mid(MID + 9); me.warp++; await p.waitForTimeout(400); const x0 = me.x; await p.keyboard.down("d"); await p.waitForTimeout(1200); await p.keyboard.up("d"); await p.waitForTimeout(300); const off = Math.abs((await p.evaluate(() => window.__hatch().x)) - me.x); return [me.x - x0, off]; };
  const [light] = await walk("pistol"), [heavy, off] = await walk("lmg"); check(Math.abs(heavy / light - WEAPONS.lmg.walk) < 0.07 && off < 4, `lmg: walks at ${(heavy / light).toFixed(2)} of full speed, ${off.toFixed(1)} apart from the server`);
}
clearInterval(timer); await b.close();
console.log(errors.length ? "PAGE ERRORS\n" + [...new Set(errors)].join("\n") : "no page errors"); process.exit(errors.length ? 1 : 0);
