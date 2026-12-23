// The four Titans next to their mini versions: node test/titan.mjs [url]. Screenshots go in shots/.
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { BOT_KINDS, BOTS, MID, T } from "../src/defs.js";
await mkdir("shots", { recursive: true });
const url = process.argv[2] || "http://localhost:8787", b = await chromium.launch({ channel: "chrome" }), errors = [], c = (MID + 0.5) * T;
const check = (ok, s) => { if (!ok) throw new Error(s); console.log("ok", s); };
async function look([name, w, h, touch, kinds]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: !!touch, isMobile: !!touch })).newPage(); p.setDefaultTimeout(15000); p.on("pageerror", (e) => errors.push(e.message));
  let robots = null, extra = [], n = 0, over = {};
  await p.routeWebSocket(/api\/room/, (ws) => { const s = ws.connectToServer(); s.onMessage((t) => { const m = JSON.parse(t); if (m.k === "d") { Object.assign(m, over); if (robots) { n++; m.E = robots(n); m.ph = "wave"; if (extra.length) (m.F = (m.F || []).concat(extra)), (extra = []); } } ws.send(JSON.stringify(m)); }); });
  await p.goto(url); await p.click("#enter"); await p.waitForSelector("#lobby:not([hidden])"); await p.selectOption("#mapPick", "field"); await p.click("#start"); await p.waitForSelector("#hud:not([hidden])"); await p.waitForFunction(() => window.__hatch().me);
  for (const [wave, text] of [[2, "The Watcher next"], [4, "Titan Watcher is coming!"], [9, "Titan Colossus is coming!"]]) { over = { w: wave, ph: "rest", tm: 40 }; await p.waitForFunction((t) => document.querySelector("#sub").textContent.includes(t), text); }
  check(true, `${name}: the break says which boss is next`); over = { w: 5 };
  const near = await p.evaluate(() => window.__hatch().R.zoom);
  for (const k of kinds) {
    const K = BOT_KINDS.indexOf(k), S = BOT_KINDS.indexOf("seg"), at = (i, big) => { const a = i * 0.16 * (big ? 1 : 1.2), r = big ? 330 : 110, x = c + (big ? -120 : 330), y = c + (big ? -60 : 150); return [x + Math.cos(a) * r, y + Math.sin(a) * r * 0.6]; };
    robots = () => k === "worm" ? [[9000, K, ...at(0, 1), 80, 0, 1], ...Array.from({ length: 11 }, (_, i) => [9001 + i, S, ...at(i + 1.4, 1), 80, 0, 1]), [9100, K, ...at(0), 80, 0], ...Array.from({ length: 11 }, (_, i) => [9101 + i, S, ...at(i + 1), 80, 0])]
      : [[8000 + K, K, c - 210, c - 40, 60, 0, 1], [8100 + K, K, c + 250, c + 40, 90, 0]];
    await p.waitForTimeout(400); extra = [["roar", 0, c - 210, c - 40, K, 1], ["warn", 0, c - 210, c - 40, 175]];
    const title = BOTS[k].name.replace("The ", "Titan "); await p.waitForFunction((t) => document.querySelector("#banner b").textContent === t, title);
    await p.waitForTimeout(500); if (k === kinds[0]) await p.screenshot({ path: `shots/titan-${name}-enter.png` });
    await p.waitForTimeout(3600); await p.screenshot({ path: `shots/titan-${name}-${k}.png` });
    const s = await p.evaluate(() => { const v = window.__hatch().V, e = [...v.robots.values()], big = e.find((x) => x.big && x.k !== "seg"), small = e.find((x) => !x.big && x.k === big.k); const r = document.querySelector("#boss").getBoundingClientRect(), o = document.querySelector("#clock").getBoundingClientRect(); return { ratio: big.r / small.r, zoom: window.__hatch().R.zoom, name: document.querySelector("#bossName").textContent, fits: r.left >= 0 && r.right <= innerWidth && (r.top >= o.bottom - 1 || r.left >= o.right - 1) }; });
    check(s.ratio === 3 && s.name.startsWith(title) && s.zoom < near * 0.8 && s.fits, `${name}: ${title} is 3x the size, the camera makes room, and its bar fits ${JSON.stringify(s)}`);
  }
  const ms = await p.evaluate(() => new Promise((done) => { let n = 0, t0 = performance.now(); const f = () => (++n < 90 ? requestAnimationFrame(f) : done((performance.now() - t0) / 90)); requestAnimationFrame(f); })); console.log("ok", `${name}: ${ms.toFixed(1)} ms a frame`);
  const K = BOT_KINDS.indexOf(kinds.at(-1)); robots = () => []; extra = [["die", 0, c - 210, c - 40, K, 1]]; await p.waitForTimeout(350); await p.screenshot({ path: `shots/titan-${name}-die.png` });
  await p.waitForTimeout(3500); check(Math.abs((await p.evaluate(() => window.__hatch().R.zoom)) - near) < near * 0.02, `${name}: the camera comes back`);
  await p.context().close();
}
await Promise.all([["desktop", 1440, 810, 0, ["watcher", "boss", "worm", "queen"]], ["portrait", 390, 844, 1, ["boss", "queen"]], ["landscape", 844, 390, 1, ["watcher", "boss"]]].map(look));
check(!errors.length, `no page errors ${errors.join("; ")}`); await b.close();
