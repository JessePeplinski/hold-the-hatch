// Every job's ability, in real Chrome: npm run build, then node test/skills.mjs [names]
// The real room code runs in here behind a stand-in connection, so no server is needed.
import { launch } from "./chrome.mjs";
import { mkdir, readFile } from "node:fs/promises";
import { Room } from "../src/room.js";
import { ROLE_IDS, SKILLS, MID, T, W } from "../src/defs.js";
await mkdir("shots", { recursive: true });
const b = await launch(), errors = [], rooms = [], types = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", woff2: "font/woff2", mp3: "audio/mpeg", jpg: "image/jpeg" };
const check = (ok, what) => { if (!ok) throw new Error(what); console.log("ok", what); };
async function open(room, o) {
  const p = await (await b.newContext(o)).newPage(); p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.route("http://localhost:9/**", async (r) => { const path = new URL(r.request().url()).pathname.slice(1); if (path === "api/room") return r.fulfill({ json: { code: "TEST" } }); const f = path.includes(".") ? path : "index.html"; try { await r.fulfill({ body: await readFile("dist/" + f), contentType: types[f.split(".").pop()] || "application/octet-stream" }); } catch { await r.fulfill({ status: 404 }); } });
  await p.routeWebSocket(/api\/room/, (ws) => { const conn = { send: (s) => { try { ws.send(s); } catch {} }, close: () => ws.close() }; room.open(conn); ws.onMessage((m) => room.message(conn, m)); ws.onClose(() => room.close(conn)); });
  await p.goto("http://localhost:9/"); return p;
}
const timer = setInterval(() => { for (const r of rooms) r.tick(0.05); }, 50);
const mid = (c) => (c + 0.5) * T;
async function play(role, name, o, press) {
  const r = new Room("TEST", 11); r.target = 4; rooms.push(r); const p = await open(r, o);
  await (o.hasTouch ? p.tap("#enter") : p.click("#enter")); await p.waitForSelector("#lobby:not([hidden])"); await p.selectOption("#mapPick", "field"); await p.click(`#jobTiles [data-role=${role}]`);
  check((await p.textContent("#perkSkill")).includes(SKILLS[role].name), `${name}: the lobby explains ${SKILLS[role].name}`);
  if (role === "digger" || o.hasTouch) { await p.waitForTimeout(400); await p.screenshot({ path: `shots/skill-lobby-${name}.png` }); }
  if (!o.hasTouch) check(await p.evaluate(() => document.querySelector("#perkSkill").getBoundingClientRect().bottom <= document.querySelector("#start").parentNode.getBoundingClientRect().top + 1), `${name}: all of it shows without scrolling`);
  await p.click("#start"); await p.waitForSelector("#hud:not([hidden])"); await p.waitForTimeout(500);
  const g = r.world, me = [...g.players.values()].find((q) => !q.bot), l = role === "digger" ? 1 : 0, bots = [...g.players.values()].filter((q) => q.bot), at = [mid(MID + 11), mid(MID)];
  // A clearing with a few robots in it that stay put, and friends who need help.
  g.phase = "wave"; g.wave = 3; g.queue = [{ k: "scuttler", at: 1e9 }]; for (const q of bots) q.bot = q.away = false, Object.assign(q.inp, { fire: false, work: false });
  for (let y = -6; y <= 6; y++) for (let x = 6; x <= 20; x++) { const i = (MID + y) * W + MID + x; if (!l || Math.abs(y) < 2) g.setTerr(l, i, 0); }
  const put = (q, x, y) => { q.l = l; q.x = q.inp.x = x; q.y = q.inp.y = y; q.warp++; }; put(me, ...at); bots.forEach((q, i) => put(q, at[0] - 40 + i * 14, at[1] + 34)); if (!l) { bots[0].hp = 0; bots[0].down = 22; }
  for (const q of [me, ...bots.slice(1)]) q.hp = 40;
  const wall = g.addStruct("wall", 0, MID + 9, MID - 2, true), gun = g.addStruct("turret", 0, MID + 9, MID + 3, true); wall.hp = 20; gun.hp = 30;
  const foes = [0, 1, 2, 3, 4].map((i) => { const e = g.spawnRobot(["brute", "driller", "scuttler", "shield", "saw"][i], l, at[0] + 125 + (i % 3) * 22, at[1] - 20 + i * 11); e.hp = e.max = 4000; e.hunt = e.raid = false; return e; });
  await p.waitForTimeout(1600);
  if (!o.hasTouch) { const c = await p.evaluate(([x, y]) => window.__hatch().R.screen(x, y), [at[0] + 140, at[1]]); await p.mouse.move(...c); await p.waitForTimeout(120); }
  check(await p.evaluate(() => !document.querySelector("#gSkill").classList.contains("resting")), `${name}: ready at the start`);
  const box = await p.$eval("#gSkill", (n) => { const r = n.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest("#gSkill") === n; }); check(box, `${name}: the button is on screen and clear`);
  for (const e of foes) e.x = Math.max(e.x, at[0] + 115);
  {
    for (const e of foes) e.stun = 1e9; // this takes a while, and nobody should die meanwhile
    me.hp = 60;
    // Out it comes, and nothing is spent until it is used.
    const held = () => p.waitForFunction(() => window.__hatch().me.kit), away = () => p.waitForFunction(() => !window.__hatch().me.kit), mag = () => me.mag[me.gun];
    g.arm(me, "rifle"); me.mag.rifle = 20; await press(p); await held(); await p.waitForTimeout(500); check(me.kit && !me.rest, `${name}: holds the ${SKILLS[role].name}`);
    await p.screenshot({ path: `shots/skill-${name}-held.png` });
    { const [x, y] = await p.evaluate(() => { const { me, R } = window.__hatch(); return R.screen(me.rx, me.ry, 20); }); await p.screenshot({ path: `shots/skill-${name}-held-close.png`, clip: { x: Math.max(0, x - 90), y: Math.max(0, y - 80), width: 180, height: 150 } }); }
    await press(p); await away(); await p.waitForTimeout(150); check(!me.kit && !me.rest && !g.zones.length, `${name}: and puts it away for free`);
    const spot = (x, y) => p.evaluate(([x, y]) => window.__hatch().R.screen(x, y, 16), [x, y]), use = async (x, y, shot = "aim") => { const c = await spot(x, y); if (o.hasTouch) await p.touchscreen.tap(...c); else { await p.mouse.move(...c); await p.waitForTimeout(200); await p.screenshot({ path: `shots/skill-${name}-${shot}.png` }); await p.mouse.down(); await p.waitForTimeout(80); await p.mouse.up(); } };
    // By hand to a friend or a broken thing, first.
    const pal = bots[1], did = { medic: () => pal.hp >= 95, armorer: () => pal.buff.hot > g.t && pal.mag.rifle === 1, gunner: () => pal.buff.rapid > g.t && !(me.buff.rapid > g.t), cook: () => pal.buff.tough > g.t, builder: () => wall.hp > wall.max * 0.5 }[role];
    if (did) {
      put(pal, at[0] - 46, at[1] - 46); put(me, ...at); g.arm(pal, "rifle"); pal.mag.rifle = 1; pal.hp = 25; await p.waitForTimeout(500);
      await press(p); await held(); await use(...(role === "builder" ? [wall.x, wall.y] : [pal.x, pal.y]), "give"); await p.waitForTimeout(300); check(did(), `${name}: a ${o.hasTouch ? "tap" : "click"} on one of them helps it`); check(mag() === 20 && !g.zones.length && me.rest > 0, `${name}: without firing or setting it down`);
      me.rest = 0; await p.waitForFunction(() => !document.querySelector("#gSkill").classList.contains("resting"));
    }
    await press(p); await held();
    const thrown = role === "digger" || role === "farmer", was = gun.hp;
    if (name === "portrait" || name === "small") { // the Use button this time, which picks for you
      await p.waitForFunction(() => document.querySelector("#tShoot").textContent === "Use"); check(true, `${name}: Shoot turns into Use`); await p.waitForTimeout(200); await p.screenshot({ path: `shots/skill-${name}-use.png` });
      if (role === "medic") { bots[0].hp = 0; bots[0].down = 22; put(bots[0], at[0] - 30, at[1] + 20); await p.waitForTimeout(500); }
      await p.tap("#tShoot");
      if (role === "medic") { await p.waitForTimeout(400); check(!bots[0].down && mag() === 20 && !g.zones.length, `${name}: it helps up whoever is down first, without firing`); me.rest = 0; await p.waitForFunction(() => !document.querySelector("#gSkill").classList.contains("resting")); await press(p); await held(); await use(at[0] + 60, at[1]); }
    } else await use(...(role === "sparky" ? [gun.x, gun.y] : thrown ? [at[0] + (o.hasTouch ? 60 : 130), at[1]] : role === "builder" ? [at[0] + 14, at[1] + 40] : [at[0] + 60, at[1]]));
    if (role === "digger") { await p.waitForTimeout(300); await p.screenshot({ path: `shots/skill-${name}-thrown.png` }); await p.waitForFunction(() => document.querySelector("#gSkill").classList.contains("resting")); await p.waitForTimeout(900); check(foes.some((e) => e.hp < 4000), `${name}: it hurts robots`); }
    else {
      await p.waitForTimeout(role === "builder" ? 1500 : 700);
      if (role === "sparky") check(gun.hot > g.t, `${name}: the turret is charged`); else if (role === "gunner") check(me.buff.rapid > g.t && mag() === 24, `${name}: a click on nobody loads your own gun`);
      else check(g.zones.length === 1 && g.zones[0].x > at[0] + (thrown && !o.hasTouch ? 100 : 20) && mag() === 20, `${name}: and on the ground it lands there`);
      if (role === "builder") check(gun.hp > was, `${name}: and mends what is near`); if (role === "farmer") check(foes.some((e) => e.hp < 4000), `${name}: the thorns cut robots`);
    }
  }
  await p.waitForFunction(() => document.querySelector("#gSkill").classList.contains("resting")); check(me.rest > 0, `${name}: ${SKILLS[role].name} goes off`);
  await p.waitForTimeout(200); await p.screenshot({ path: `shots/skill-${name}.png` });
  if (role === "gunner") { await p.mouse.down(); await p.waitForTimeout(700); await p.screenshot({ path: `shots/skill-${name}-firing.png` }); await p.mouse.up(); }
  const rest = me.rest; await press(p); await p.waitForTimeout(200); check(me.rest <= rest && /is back in \d+ seconds/.test(await p.textContent("#tip")), `${name}: pressing again says how long is left`);
  me.rest = 0.2; await p.waitForFunction(() => !document.querySelector("#gSkill").classList.contains("resting")); check(true, `${name}: and it comes back`);
  await p.context().close(); rooms.splice(rooms.indexOf(r), 1);
}
const desk = { viewport: { width: 1280, height: 720 } }, phone = (w, h) => ({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true }), q = (p) => p.keyboard.press("q"), tap = (p) => p.tap("#gSkill");
const jobs = [...ROLE_IDS.map((r) => [r, r, desk, q]), ["medic", "portrait", phone(390, 844), tap], ["farmer", "small", phone(320, 568), tap], ["medic", "landscape", phone(844, 390), tap], ["cook", "short", phone(667, 375), tap]].filter(([, name]) => process.argv.length < 3 || process.argv.includes(name));
// Four at a time, so they don't starve each other.
await Promise.all([0, 1, 2, 3].map(async () => { while (jobs.length) await play(...jobs.shift()); }));
clearInterval(timer); await b.close();
console.log(errors.length ? "PAGE ERRORS\n" + [...new Set(errors)].join("\n") : "no page errors"); process.exit(errors.length ? 1 : 0);
