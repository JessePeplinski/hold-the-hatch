// What each job is best at on each layer, in real Chrome: npm run build, then node test/strengths.mjs
// Checks the words fit in the lobby and the job menus, and that a robot a Gunner slows shows it. No server needed.
import { launch } from "./chrome.mjs";
import { mkdir, readFile } from "node:fs/promises";
import { Room } from "../src/room.js";
import { ROLE_IDS, ROLES, MID, T, W } from "../src/defs.js";
await mkdir("shots", { recursive: true });
const b = await launch(), errors = [], rooms = [], types = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", woff2: "font/woff2", mp3: "audio/mpeg", jpg: "image/jpeg" };
const check = (ok, what) => { if (!ok) throw new Error(what); console.log("ok", what); };
const timer = setInterval(() => { for (const r of rooms) r.tick(0.05); }, 50), mid = (c) => (c + 0.5) * T;
await Promise.all([["desktop", 1440, 810], ["laptop", 1100, 680], ["portrait", 390, 844, 1], ["small", 320, 568, 1], ["landscape", 844, 390, 1]].map(async ([name, width, height, touch]) => {
  const r = new Room("TEST", 11); r.target = 4; rooms.push(r);
  const p = await (await b.newContext({ viewport: { width, height }, hasTouch: !!touch, isMobile: !!touch })).newPage(); p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.route("http://localhost:9/**", async (q) => { const path = new URL(q.request().url()).pathname.slice(1); if (path === "api/room") return q.fulfill({ json: { code: "TEST" } }); const f = path.includes(".") ? path : "index.html"; try { await q.fulfill({ body: await readFile("dist/" + f), contentType: types[f.split(".").pop()] || "application/octet-stream" }); } catch { await q.fulfill({ status: 404 }); } });
  await p.routeWebSocket(/api\/room/, (ws) => { const conn = { send: (s) => { try { ws.send(s); } catch {} }, close: () => ws.close() }; r.open(conn); ws.onMessage((m) => r.message(conn, m)); ws.onClose(() => r.close(conn)); });
  await p.goto("http://localhost:9/"); await p.click("#enter"); await p.waitForSelector("#lobby:not([hidden])"); await p.selectOption("#mapPick", "field");
  for (const id of ROLE_IDS) {
    await p.click(`#jobTiles [data-role=${id}]`); const text = await p.innerText("#perk");
    if (!text.includes(`Up top: ${ROLES[id].up}`) || !text.includes(`Down below: ${ROLES[id].down}`)) throw new Error(`${name} ${id}: ${text}`);
    const o = await p.evaluate(() => ({ low: document.querySelector("#perkSkill").getBoundingClientRect().bottom - document.querySelector("#start").parentNode.getBoundingClientRect().top, wide: document.querySelector("#lobby").scrollWidth - innerWidth }));
    if (o.wide > 0 || (!touch && height > 700 && o.low > 1)) throw new Error(`${name} ${id}: does not fit, ${JSON.stringify(o)}`);
  }
  check(true, `${name}: the lobby says both strengths of all eight jobs`);
  await p.click("#jobTiles [data-role=armorer]"); await p.evaluate(() => document.querySelector("#perk").scrollIntoView({ block: "center" })); await p.waitForTimeout(300);
  check(await p.evaluate(() => document.querySelector("#perkSkill").getBoundingClientRect().bottom <= document.querySelector("#start").parentNode.getBoundingClientRect().top + 1), `${name}: the strengths can be scrolled clear of the buttons`); await p.screenshot({ path: `shots/strengths-lobby-${name}.png` });
  await p.click("#jobTiles [data-role=gunner]"); await p.click("#start"); await p.waitForSelector("#hud:not([hidden])"); await p.waitForTimeout(500);
  await p.evaluate(() => document.querySelector("#crewBox").showModal()); await p.waitForTimeout(200);
  check(await p.evaluate(() => { const d = document.querySelector("#crewBox"); return d.scrollWidth <= d.clientWidth && [...d.querySelectorAll("#playRoles button")].every((x) => x.scrollWidth <= x.clientWidth && x.querySelectorAll("span").length === 3); }), `${name}: the crew menu fits`);
  await p.locator("#playRoles").scrollIntoViewIfNeeded(); await p.screenshot({ path: `shots/strengths-crew-${name}.png` }); await p.evaluate(() => document.querySelector("#crewBox").close());
  const g = r.world, me = [...g.players.values()].find((q) => !q.bot); g.phase = "wave"; g.wave = 3; g.queue = [{ k: "scuttler", at: 1e9 }];
  for (let y = -2; y <= 2; y++) for (let x = 3; x <= 12; x++) g.setTerr(1, (MID + y) * W + MID + x, 0);
  me.l = 1; me.x = me.inp.x = mid(MID + 5); me.y = me.inp.y = mid(MID); me.warp++;
  const foes = [-1, 1].map((d) => { const e = g.spawnRobot("brute", 1, mid(MID + 8), mid(MID + d)); e.hp = e.max = 1e6; return e; });
  await p.waitForTimeout(4500); foes.forEach((e, i) => { e.x = mid(MID + 7); e.y = mid(MID + (i ? 1 : -1)); }); g.hurtRobot(foes[0], 1, me, me.x, me.y); await p.waitForTimeout(400);
  check(foes[0].chill > g.t && !(foes[1].chill > g.t), `${name}: the robot that was hit is slowed`); await p.screenshot({ path: `shots/strengths-slow-${name}.png` });
  await p.context().close(); rooms.splice(rooms.indexOf(r), 1);
}));
clearInterval(timer); await b.close(); if (errors.length) throw new Error(errors.join("\n")); console.log("ok");
