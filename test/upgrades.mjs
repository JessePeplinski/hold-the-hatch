// Voting for each upgrade that changes how the crew plays, and seeing it work, in real Chrome: npm run build, then node test/upgrades.mjs
// The real room code runs in here behind a stand-in connection, so no server is needed.
import { launch } from "./chrome.mjs";
import { mkdir, readFile } from "node:fs/promises";
import { Room } from "../src/room.js";
import { MID, T, W, UPGRADES, PLAN } from "../src/defs.js";
await mkdir("shots", { recursive: true });
const b = await launch(), errors = [], rooms = [], types = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", woff2: "font/woff2", mp3: "audio/mpeg", jpg: "image/jpeg" };
const check = (ok, what) => { if (!ok) throw new Error(what); console.log("ok", what); }, mid = (c) => (c + 0.5) * T;
const timer = setInterval(() => { for (const r of rooms) r.tick(0.05); }, 50);
await Promise.all([["desktop", 1280, 720], ["portrait", 390, 844, 1], ["landscape", 844, 390, 1]].map(async ([name, width, height, touch]) => {
  const r = new Room("TEST", 11); r.target = 4; rooms.push(r);
  const p = await (await b.newContext({ viewport: { width, height }, hasTouch: !!touch, isMobile: !!touch })).newPage(); p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.route("http://localhost:9/**", async (q) => { const path = new URL(q.request().url()).pathname.slice(1); if (path === "api/room") return q.fulfill({ json: { code: "TEST" } }); const f = path.includes(".") ? path : "index.html"; try { await q.fulfill({ body: await readFile("dist/" + f), contentType: types[f.split(".").pop()] || "application/octet-stream" }); } catch { await q.fulfill({ status: 404, body: "" }); } });
  await p.routeWebSocket(/api\/room/, (ws) => { const conn = { send: (s) => { try { ws.send(s); } catch {} }, close: () => ws.close() }; r.open(conn); ws.onMessage((m) => r.message(conn, m)); ws.onClose(() => r.close(conn)); });
  const hit = (s) => (touch ? p.tap(s) : p.click(s)), shot = (what) => p.screenshot({ path: `shots/upgrades-${what}-${name}.png` });
  await p.goto("http://localhost:9/"); await hit("#enter"); await p.waitForSelector("#lobby:not([hidden])"); await p.selectOption("#mapPick", "field"); await p.click("#start"); await p.waitForSelector("#hud:not([hidden])");
  const g = r.world, me = [...g.players.values()].find((q) => !q.bot);
  for (const q of [...g.players.values()]) if (q.bot) { q.x = q.inp.x = mid(MID); q.y = q.inp.y = mid(MID); }
  for (let y = -6; y <= 6; y++) for (let x = 3; x <= 16; x++) g.setTerr(0, (MID + y) * W + MID + x, 0);
  const vote = async (id, others) => {
    g.phase = "rest"; g.timer = 1e4; g.vote = { cards: [id, ...others], by: new Map(), left: 30, dirty: true };
    await p.waitForSelector("#vote:not([hidden]) > div button"); await p.waitForTimeout(500); await shot(`vote-${id}`);
    const fit = await p.evaluate(() => { const v = document.querySelector("#vote").getBoundingClientRect(); return v.left >= 0 && v.right <= innerWidth && [...document.querySelectorAll("#vote > div button")].every((q) => q.scrollWidth <= q.clientWidth && q.scrollHeight <= q.clientHeight + 1); });
    const tall = await p.evaluate(() => document.querySelector("#vote").offsetHeight);
    check(fit && tall <= (width < 500 ? 170 : 150), `${name}: the ${id} card fits (${tall})`);
    await hit("#vote > div button:nth-child(1)"); await p.waitForTimeout(3000);
    check(g.vote.by.size === 1 && g.vote.by.get(me.id) === 0, `${name}: only the person's vote counts`);
    g.vote.left = 0; await p.waitForTimeout(300); check(g.taken[id] === 1, `${name}: ${id} is chosen`);
  };
  // Every card at once, three at a time.
  await vote("live", ["rats", "slugs"]); await vote("stand", ["mines", "wall"]); await vote("mines", ["rats", "salvage"]); await vote("slugs", ["rats", "gen"]); await vote("rats", ["turret", "patch"]);
  await hit("#menuBtn"); await p.waitForTimeout(200); const said = await p.innerText("#menuUps");
  check(UPGRADES.filter((u) => u.once).every((u) => said.includes(u.name)), `${name}: the menu lists them`); await shot("menu"); await p.evaluate(() => document.querySelector("#menuBox").close());
  // A coil, two steel walls and robots that only want the walls.
  for (const [x, y] of [[-3, -3], [4, -3], [-3, 4]]) g.addStruct("gen", 1, MID + x, MID + y, true);
  const coil = g.addStruct("tesla", 0, MID + 8, MID, true); const walls = [-1, 0, 1].map((y) => { const s = g.addStruct("steel", 0, MID + 10, MID + y, true); s.hp = s.max = 1e6; return s; });
  const mine = g.addStruct("mine", 0, MID + 7, MID + 3, true);
  me.l = 0; me.x = me.inp.x = mid(MID + 7); me.y = me.inp.y = mid(MID + 1); me.warp++; me.hp = me.max = 1e6; await p.waitForTimeout(1500);
  let shocks = 0; const shock = g.shock.bind(g); g.shock = (e, s) => { const was = e.hp; shock(e, s); if (e.hp < was) shocks++; };
  coil.cd = 1e9; // so what is seen is the walls
  g.phase = "wave"; g.wave = 3; g.queue = [{ k: "scuttler", at: 1e9 }];
  const foes = walls.map((s) => { const e = g.spawnRobot("brute", 0, s.x + 26, s.y); e.hp = e.max = 1e6; e.hunt = e.raid = false; return e; });
  const old = g.updateRobot.bind(g); g.updateRobot = (e, dt) => { const i = foes.indexOf(e); if (i < 0) return old(e, dt); e.cd -= dt; e.face = Math.PI; g.foe = e.k; g.attack(e, walls[i].cy * W + walls[i].cx); };
  for (let k = 0; k < 40 && !shocks; k++) await p.waitForTimeout(50);
  await p.waitForTimeout(60); await shot("live"); check(shocks > 0, `${name}: steel walls by the coil shock robots`);
  for (const e of foes) g.robots.delete(e.id);
  // The mine goes off, shows as coming back, and is whole again.
  const e = g.spawnRobot("brute", 0, mine.x, mine.y); e.hp = e.max = 1e6; await p.waitForTimeout(150); g.robots.delete(e.id);
  check(mine.back && g.structs.has(mine.id), `${name}: the mine went off and stays`); await p.waitForTimeout(1200); await shot("mine-back");
  mine.done = 1 - 0.5 / PLAN.mines.back; await p.waitForTimeout(900); check(mine.done === 1 && !mine.back, `${name}: the mine is back`);
  // No ammo, but scrap: the gun loads and shoots, and nobody is told they are out.
  for (const q of [...g.players.values()]) if (q.bot) g.players.delete(q.id); // so nobody else touches the scrap or the ammo
  g.phase = "rest"; g.timer = 1e4; g.ammo = 0; g.scrap = 300; me.own = new Set(["pistol"]); me.gun = "pistol"; me.mag.pistol = 0;
  await p.waitForFunction(() => document.querySelector("#ammo b").textContent === "0"); await p.waitForTimeout(3500);
  check(me.mag.pistol > 0 && me.slugs.has("pistol") && g.scrap < 300, `${name}: the pistol loaded scrap (${me.mag.pistol} shots, ${g.scrap} scrap, ${g.ammo} ammo)`); await shot("scrap");
  await p.context().close(); rooms.splice(rooms.indexOf(r), 1);
}));
clearInterval(timer); await b.close(); if (errors.length) throw new Error(errors.join("\n")); console.log("ok");
