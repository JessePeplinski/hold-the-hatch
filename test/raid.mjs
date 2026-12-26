// The alert for robots inside the bunker: node test/raid.mjs [url] [real|screens]. Screenshots go in shots/.
// "real" plays two people through to the wave 2 breach. "screens" adds underground robots to the server's messages.
import { launch } from "./chrome.mjs";
import { mkdir } from "node:fs/promises";
import { KINDS, BOT_KINDS, BOTS, MID, T } from "../src/defs.js";
await mkdir("shots", { recursive: true });
const url = process.argv[2] || "http://localhost:8787", only = process.argv[3], b = await launch(), errors = [];
const check = (ok, s) => { if (!ok) throw new Error(s); console.log("ok", s); };
const open = async (w, h, touch, path = "") => { const p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: !!touch, isMobile: !!touch })).newPage(); p.on("pageerror", (e) => errors.push(e.message)); p.setDefaultTimeout(15000); p.at = url.replace(/\/$/, "") + (path && "/" + path); return p; };
const enter = async (p) => { await p.goto(p.at); await p.click("#enter"); await p.waitForSelector("#lobby:not([hidden])"); };
const c = (MID + 0.5) * T;
// Walks a player to The Hatch and takes them underground, with the thumbstick and Hatch button on a phone.
const goDown = (p) => p.evaluate(async (c) => {
  const h = () => window.__hatch(), all = ["KeyA", "KeyD", "KeyW", "KeyS"], touch = document.body.classList.contains("touch"), stick = document.querySelector("#moveStick");
  const key = (type, code) => dispatchEvent(new KeyboardEvent(type, { code }));
  const push = (type, dx, dy) => { const r = stick.getBoundingClientRect(); stick.dispatchEvent(new PointerEvent(type, { pointerId: 77, pointerType: "touch", bubbles: true, clientX: r.left + r.width / 2 + dx, clientY: r.top + r.height / 2 + dy })); };
  stick.setPointerCapture = () => {}; // a made-up finger cannot be captured
  const stop = () => { for (const k of all) key("keyup", k); if (touch) push("pointerup", 0, 0); };
  for (const t = performance.now(); h().me.l === 0 && performance.now() - t < 20000; ) {
    const dx = c - h().x, dy = c - h().y, d = Math.hypot(dx, dy) || 1; stop();
    if (touch) { push("pointerdown", (dx / d) * 40, (dy / d) * 40); const b = document.querySelector("#tHatch"); if (!b.hidden) b.click(); }
    else { if (Math.abs(dx) > 8) key("keydown", dx > 0 ? "KeyD" : "KeyA"); if (Math.abs(dy) > 8) key("keydown", dy > 0 ? "KeyS" : "KeyW"); key("keydown", "KeyF"); key("keyup", "KeyF"); }
    await new Promise((r) => setTimeout(r, 150));
  }
  stop();
}, c);
async function screens([name, w, h, touch]) {
  const p = await open(w, h, touch); let robots = [], hits = [];
  await p.routeWebSocket(/api\/room/, (ws) => { const s = ws.connectToServer(); s.onMessage((t) => { const m = JSON.parse(t); if (m.k === "d") { m.E = robots; m.S = (m.S || []).concat(hits); if (robots.length) { m.ph = "wave"; m.w = 6; } } ws.send(JSON.stringify(m)); }); });
  await enter(p); for (let k = 7; k <= 16; k++) { await p.click("#more"); await p.waitForFunction((v) => +document.querySelector("#target").textContent === v, k); }
  await p.selectOption("#mapPick", "field"); await p.click("#start"); await p.waitForSelector("#hud:not([hidden])"); await p.waitForTimeout(800);
  const bot = (id, k, x, y, l) => [id, BOT_KINDS.indexOf(k), x, y, 80, l], boss = Object.keys(BOTS).find((k) => BOTS[k].boss);
  robots = [bot(9001, "scuttler", c + 300, c, 0)]; await p.waitForTimeout(500);
  check(!(await p.isVisible("#raid")), `${name}: robots on the surface raise no alert`);
  robots = [bot(9001, "scuttler", c + 300, c, 1), bot(9002, "scuttler", c + 320, c, 1), bot(9003, boss, c - 200, c, 0), bot(9004, "drone", c + 5 * T, c - 3 * T, 0), bot(9005, "drone", c + 5 * T, c, 0)];
  const wallRow = [-4, -3, -2, -1, 0].map((y, i) => [99990 + i, KINDS.indexOf(i % 2 ? "steel" : "tower"), MID + 5, MID + y, 0, 100, 100, 100, 0, 0, 0]);
  const gen = (hp) => [99999, KINDS.indexOf("gen"), MID + 8, MID, 1, hp, 100, 100, 0, 0, 0];
  hits = [gen(100), ...wallRow]; await p.waitForTimeout(400); hits = [gen(60)]; await p.waitForTimeout(500);
  check(await p.isVisible("#raid") && await p.isVisible("#raidGlow") && !(await p.isVisible("#banner")) && (await p.evaluate(() => document.querySelector("#raid").offsetHeight)) < 46, `${name}: a slim alert and a red edge, with no banner on top`);
  check((await p.textContent("#raidWhat")) === "2 inside" && /^Wrecking your .*generator/i.test(await p.textContent("#raidHit")), `${name}: ${await p.textContent("#raid")}`);
  await p.screenshot({ path: `shots/raid-${name}.png` });
  const clash = await p.evaluate(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(), a = r("clock"); return ["boss", "stock", "corner", "jobs"].filter((id) => { const o = r(id); return o.width && a.x < o.right - 1 && o.x < a.right - 1 && a.y < o.bottom - 1 && o.y < a.bottom - 1; }); });
  check(!clash.length, `${name}: the alert covers nothing else ${clash}`);
  // The leaderboard with a full crew's worth of rows.
  await p.click("#menuBtn"); await p.click("#scoreBtn");
  await p.waitForTimeout(300); await p.screenshot({ path: `shots/board-${name}.png` });
  check(await p.evaluate(() => { const r = document.querySelector("#board").getBoundingClientRect(), b = document.querySelector("#board"); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && b.scrollWidth <= b.clientWidth && b.querySelectorAll("tbody tr").length === 16; }), `${name}: the leaderboard fits, 16 rows`);
  check(await p.evaluate(() => [...document.querySelectorAll("#boardJobs button")].every((b) => b.disabled && b.scrollWidth <= b.clientWidth)), `${name}: jobs are locked during a wave, and every name fits`);
  await p.click("#boardShut");
  robots = []; hits = []; await p.waitForTimeout(700);
  check(!(await p.isVisible("#raid")) && !(await p.isVisible("#raidGlow")), `${name}: it goes away when they are gone`);
  // Between waves the same menu changes your job for real.
  if (touch) { await p.click("#menuBtn"); await p.click("#crewBtn"); await p.click("#crewScores"); } else await p.keyboard.press("Tab");
  const mine = () => p.evaluate(() => window.__hatch().crew.find((x) => !x.bot).role), want = (await mine()) === "medic" ? "cook" : "medic";
  await p.click(`#boardJobs [data-role=${want}]`); await p.waitForFunction((r) => window.__hatch().crew.find((x) => !x.bot).role === r, want);
  check((await p.getAttribute(`#boardJobs [data-role=${want}]`, "aria-pressed")) === "true", `${name}: picked ${want} from the Tab menu`);
  await p.waitForTimeout(200); await p.screenshot({ path: `shots/jobs-${name}.png` }); await p.click("#boardShut");
  // Every item in the build menu, on both levels, explains itself and stays explained while you place it.
  if (touch) await p.click("#buildBtn"); else await p.keyboard.press("b");
  for (const place of ["surface", "underground"]) {
    if (place === "underground") { await goDown(p); const at = await p.evaluate(() => { const h = window.__hatch(); return [h.me.l, Math.round(h.x), Math.round(h.y), h.me.down]; }); if (at[0] !== 1) { await p.screenshot({ path: `shots/stuck-${name}.png` }); throw new Error(`${name}: never got underground, ${at} with The Hatch at ${c}`); } await p.waitForSelector("#build [data-k=press]"); }
    const items = await p.$$eval("#build [data-k]", (n) => n.map((x) => x.dataset.k)), clash2 = [];
    for (const k of items) {
      const b = p.locator(`#build [data-k=${k}]`); if (touch) await b.click(); else await b.hover();
      const at = await p.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), t = r("#tip"), over = (o) => o.width && t.x < o.right && o.x < t.right && t.y < o.bottom && o.y < t.bottom; return [t.left >= 0 && t.right <= innerWidth && t.top >= 0, over(r("#build")), document.querySelector("#tipName").textContent, document.querySelector("#tipText").textContent.length]; });
      if (!at[0] || at[1] || !at[2] || at[3] < 30) clash2.push([k, ...at]);
    }
    check(items.length > 6 && !clash2.length, `${name}: all ${items.length} ${place} build items have a tooltip that fits ${JSON.stringify(clash2)}`);
    if (place === "underground") { const ammo = p.locator("#build [data-k=press]"); if (touch) await ammo.click(); else await ammo.hover(); check(/ammo for the whole crew/.test(await p.textContent("#tipText")), `${name}: the ammo press says what it does`); await p.screenshot({ path: `shots/press-${name}.png` }); }
  }
  await p.click("#build [data-k=turret]");
  if (!touch) await p.mouse.move(w * 0.35, h * 0.5); await p.waitForTimeout(200);
  check((await p.textContent("#tipName")) === "Turret" && await p.isVisible("#tip"), `${name}: the tooltip stays while placing`);
  await p.screenshot({ path: `shots/tip-${name}.png` });
  if (!touch) { await p.click("#build [data-k=wall]"); await p.mouse.move(w * 0.35, h * 0.5); await p.waitForTimeout(300); check((await p.textContent("#tipName")) === "Barricade", `${name}: barricades keep theirs too`); }
  if (touch) await p.click("#build .shut"); else await p.keyboard.press("Escape"); check(!(await p.isVisible("#tip")), `${name}: and goes with the menu`);
  if (!touch) {
    await p.keyboard.press("b"); await p.keyboard.press("1"); check(await p.isVisible("#build"), `${name}: the build menu is open with something picked`);
    await p.mouse.click(w * 0.35, h * 0.6, { button: "right" }); check(!(await p.isVisible("#build")) && !(await p.evaluate(() => document.querySelector("#hud").classList.contains("building"))), `${name}: right click puts it away`);
    await p.keyboard.press("b"); await p.click("#build button", { button: "right" }); check(!(await p.isVisible("#build")), `${name}: right click on the menu itself does too`);
  }
  await p.context().close();
}
async function real() {
  const a = await open(1280, 720); await enter(a); const q = await open(1100, 700, 0, await a.textContent("#bigCode")); await enter(q);
  // Neither player fights, so bring enough helpers to survive wave 1.
  for (let k = 7; k <= 14; k++) { await a.click("#more"); await a.waitForFunction((v) => +document.querySelector("#target").textContent === v, k); }
  await a.selectOption("#mapPick", "field"); await a.click("#start"); await a.waitForSelector("#hud:not([hidden])"); await q.waitForSelector("#hud:not([hidden])"); 
  await Promise.all([a, q].map((p) => p.waitForFunction(() => window.__hatch().me)));
  // The second player walks to The Hatch and goes down.
  await goDown(q);
  check(await q.evaluate(() => window.__hatch().me.l === 1), "one player is up top and one is below");
  for (const wave of [1, 2]) {
    for (const p of [a, q]) { await p.waitForFunction((n) => { const v = window.__hatch().V; return v.phase !== "wave" && v.wave === n - 1; }, wave, { timeout: 150000 }); await p.evaluate(() => document.querySelector("#ready").click()); }
    await a.waitForFunction((n) => { const v = window.__hatch().V; return v.wave === n || v.phase === "over"; }, wave, { timeout: 150000 });
    const st = await a.evaluate(() => { const { V: v } = window.__hatch(); return { phase: v.phase, wave: v.wave, crew: v.players.size, robots: v.robots.size }; }); check(st.wave === wave && st.phase !== "over", `wave ${wave} started ${JSON.stringify(st)}`);
  }
  await Promise.all([a, q].map((p) => p.waitForSelector("#raid:not([hidden])", { timeout: 40000 }))); await a.waitForTimeout(300);
  console.log("surface:", await a.textContent("#raid"), "| below:", await q.textContent("#raid"));
  for (const p of [a, q]) check(await p.evaluate(() => document.querySelector("#raidGo").textContent.startsWith("Nearest: ") === !!window.__hatch().me.l), "a real breach alerts each player, and points the way for those below");
  // By now robots have been wrecked, and both browsers agree on the numbers.
  await a.waitForFunction(() => window.__hatch().V.scores.some((r) => r[1] > 0), null, { timeout: 20000 });
  await a.screenshot({ path: "shots/raid-real-top.png" }); await q.screenshot({ path: "shots/raid-real-below.png" });
  await a.keyboard.press("Tab"); check(await a.isVisible("#board"), "Tab opens the leaderboard"); await a.waitForTimeout(300);
  const table = await a.$$eval("#boardRows tbody tr", (r) => r.map((t) => [...t.children].map((d) => d.textContent))); console.log(table.map((r) => r.join(" ")).join("\n"));
  check(table.length === await a.evaluate(() => window.__hatch().crew.length) && table.every((r, i) => !i || +table[i - 1][1] >= +r[1]) && +table[0][1] > 0, "the whole crew, most kills first, from a real fight");
  await a.screenshot({ path: "shots/board-real.png" });
  await a.click("#board th:nth-child(4) button"); const built = await a.$$eval("#boardRows tbody tr td:nth-child(4)", (d) => d.map((x) => +x.textContent)); check(built.every((v, i) => !i || built[i - 1] >= v), "a click sorts by built");
  await a.keyboard.press("Tab"); check(!(await a.isVisible("#board")), "Tab closes it");
  await a.keyboard.press("m"); check((await a.textContent("#menuBox [data-mute=sound]")) + (await a.textContent("#menuBox [data-mute=music]")) === "Sound offMusic off", "M mutes both"); await a.keyboard.press("m"); check((await a.textContent("#menuBox [data-mute=music]")) === "Music on", "M brings both back");
}
if (only !== "real") await Promise.all([["desktop", 1440, 810], ["laptop", 1100, 680], ["landscape", 844, 390, 1], ["portrait", 390, 844, 1]].filter((x) => !process.argv[4] || x[0] === process.argv[4]).map(screens));
if (only !== "screens") await real();
check(!errors.length, "no page errors " + errors.join("; "));
await b.close();
