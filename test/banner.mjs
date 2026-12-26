// The big words at each new wave and break stay off everything else on screen: npm run build, then node test/banner.mjs
// The thumbsticks don't count: they are faint, and touches go through the words.
// The real room code runs in here behind a stand-in connection, so no server is needed. Screenshots go in shots/banner-*.png.
import { launch } from "./chrome.mjs";
import { mkdir, readFile } from "node:fs/promises";
import { Room } from "../src/room.js";
await mkdir("shots", { recursive: true });
const b = await launch(), errors = [], bad = [], rooms = [], types = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", woff2: "font/woff2", mp3: "audio/mpeg", jpg: "image/jpeg" };
const timer = setInterval(() => { for (const r of rooms) r.tick(0.05); }, 50);
// On a phone every part of every card takes the tap, and the buttons come back once you have voted.
async function vote(name, p, g) {
  const ok = (yes, what) => { if (yes) console.log("ok", `${name}: ${what}`); else bad.push(`${name}: ${what}`); };
  const me = [...g.players.values()].find((q) => !q.bot), mine = () => g.vote.by.get(me.id);
  const own = (s) => p.evaluate((s) => [...document.querySelectorAll(s)].filter((n) => n.offsetWidth).flatMap((n) => { const r = n.getBoundingClientRect(), spots = n.closest("#touch") ? [[.5, .5]] : [[.5, .5], [.06, .1], [.94, .1], [.06, .9], [.94, .9]]; return spots.filter(([x, y]) => !n.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y))).map(() => n.id || n.textContent); }), s);
  const cards = await own("#vote > div button"); ok(!cards.length, `nothing covers the cards ${cards}`);
  await p.tap("#vote > div button:nth-child(3)"); await p.waitForTimeout(400); ok(mine() === 2, "a tap votes for the third card");
  await p.screenshot({ path: `shots/banner-${name}-voted.png` });
  const left = await own("#touch button"), under = await p.locator("#touch .under").count(); ok(!left.length && !under, `the buttons are back after voting ${left}`);
  const panel = await own(".tools button, #ready, #voted"); ok(!panel.length, `the folded vote covers nothing ${panel}`);
  await p.tap("#voted"); await p.tap("#vote > div button:nth-child(1)"); await p.waitForTimeout(400); ok(mine() === 0, "you can change your vote");
}
async function look(name, o) {
  const r = new Room("TEST", 11); r.target = 4; rooms.push(r);
  const p = await (await b.newContext(o)).newPage(); p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.route("http://localhost:9/**", async (q) => { const path = new URL(q.request().url()).pathname.slice(1); if (path === "api/room") return q.fulfill({ json: { code: "TEST" } }); const f = path.includes(".") ? path : "index.html"; try { await q.fulfill({ body: await readFile("dist/" + f), contentType: types[f.split(".").pop()] || "application/octet-stream" }); } catch { await q.fulfill({ status: 404 }); } });
  await p.routeWebSocket(/api\/room/, (ws) => { const conn = { send: (s) => { try { ws.send(s); } catch {} }, close: () => ws.close() }; r.open(conn); ws.onMessage((m) => r.message(conn, m)); ws.onClose(() => r.close(conn)); });
  await p.goto("http://localhost:9/"); await (o.hasTouch ? p.tap("#enter") : p.click("#enter")); await p.waitForSelector("#lobby:not([hidden])"); await p.selectOption("#mapPick", "field"); await p.click("#start"); await p.waitForSelector("#hud:not([hidden])");
  const g = r.world; g.timer = 1e4; g.main.max = g.main.hp = 1e9;
  const see = async (what, title) => {
    await p.waitForFunction((t) => { const n = document.querySelector("#banner"); return !n.hidden && n.firstChild.textContent === t; }, title);
    await p.waitForTimeout(450); // past the pop
    const over = await p.evaluate(() => {
      const hit = new Set();
      for (const line of document.querySelector("#banner").children) { const t = line.getBoundingClientRect();
      if (t.width && (t.left < 0 || t.top < 0 || t.right > innerWidth || t.bottom > innerHeight)) hit.add("the edge of the screen");
      for (const n of document.querySelectorAll("#clock, #vote, #boss, #stock, #gear, #jobs > *, #map, #corner .tools, #invite2, #touch > button")) { const r = n.getBoundingClientRect(), k = n.matches("#touch button") ? r.width * 0.14 : 0, q = { width: r.width, left: r.left + k, right: r.right - k, top: r.top + k, bottom: r.bottom - k }; if (q.width && t.width && t.left < q.right - 1 && q.left < t.right - 1 && t.top < q.bottom - 1 && q.top < t.bottom - 1) hit.add(n.id || n.className || n.textContent); } }
      return [...hit];
    });
    await p.screenshot({ path: `shots/banner-${name}-${what}.png` });
    if (over.length) bad.push(`${name}, ${what}: "${title}" covers ${over.join(", ")}`); else console.log("ok", `${name}: ${what}`);
  };
  await see("start", "Crossroads");
  g.wave = 3; g.dirs = [0, 1]; g.event = "acid"; g.timer = 0.01; await see("wave", "Wave 4"); await p.waitForTimeout(3600);
  g.queue = []; g.robots.clear(); await p.waitForSelector("#vote:not([hidden])"); await p.waitForTimeout(700); await p.screenshot({ path: `shots/banner-${name}-vote.png` });
  for (const s of ["#banner", "#jobs", "#feed", "#sub"]) if (await p.isVisible(s)) bad.push(`${name}: ${s} shows during the vote`);
  { const n = await p.evaluate(() => { const q = document.querySelector("#vote").getBoundingClientRect(); return [q.height, q.top - document.querySelector("#clock").getBoundingClientRect().bottom, document.querySelector("#feed").children.length]; }); if (n[0] > (o.viewport.width < 500 ? 170 : 150) || n[1] < 0) bad.push(`${name}: the vote is ${n}`); else console.log("ok", `${name}: the vote is alone and ${Math.round(n[0])} high`); } if (o.hasTouch) await vote(name, p, g); else await p.click("#vote > div button");
  await p.waitForFunction(() => document.querySelector("#feed").children.length > 0 && document.querySelector("#voted").offsetWidth); console.log("ok", `${name}: the messages it held back show once you vote`);
  { const n = await p.evaluate(() => { const hit = []; for (const li of document.querySelectorAll("#feed li")) { const a = li.getBoundingClientRect(); if (a.width) for (const n of document.querySelectorAll("#touch > button, #jobs > *, #gear, #map, .tools, #vote, #clock")) { const r = n.getBoundingClientRect(); if (r.width && a.left < r.right - 1 && r.left < a.right - 1 && a.top < r.bottom - 1 && r.top < a.bottom - 1) hit.push(n.id || n.className || n.textContent); } } return hit; }); await p.screenshot({ path: `shots/banner-${name}-feed.png` }); if (n.length) bad.push(`${name}: messages overlap ${n}`); }
  g.wave = 4; g.event = null; g.timer = 0.01; await see("titan", "Wave 5");
  await p.context().close(); rooms.splice(rooms.indexOf(r), 1);
}
const phone = (width, height) => ({ viewport: { width, height }, hasTouch: true, isMobile: true });
await Promise.all([look("wide", { viewport: { width: 1440, height: 810 } }), look("desktop", { viewport: { width: 1280, height: 720 } }), look("portrait", phone(390, 844)), look("narrow", phone(360, 640)), look("landscape", phone(844, 390)), look("short", phone(667, 375))].map((q) => q.catch((e) => bad.push(e.message.slice(0, 300)))));
clearInterval(timer); await b.close();
for (const e of [...bad, ...new Set(errors)]) console.log("BAD", e);
process.exit(bad.length || errors.length ? 1 : 0);
