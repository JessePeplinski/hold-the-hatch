// Food and healing on screen: node test/food.mjs [url]. Screenshots go in shots/.
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { KINDS, MID } from "../src/defs.js";
await mkdir("shots", { recursive: true });
const url = process.argv[2] || "http://localhost:8787", b = await chromium.launch({ channel: "chrome" }), errors = [];
const check = (ok, s) => { if (!ok) throw new Error(s); console.log("ok", s); };
await Promise.all([["desktop", 1440, 810], ["laptop", 1100, 680], ["landscape", 844, 390, 1], ["portrait", 390, 844, 1], ["small", 360, 640, 1], ["short", 740, 360, 1]].map(async ([name, w, h, touch]) => {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: !!touch, isMobile: !!touch })).newPage(); p.setDefaultTimeout(15000); p.on("pageerror", (e) => errors.push(e.message));
  let fake = null; const sent = [];
  await p.routeWebSocket(/api\/room/, (ws) => { const s = ws.connectToServer(); ws.onMessage((t) => { sent.push(String(t)); s.send(t); }); s.onMessage((t) => { const m = JSON.parse(t); if (m.k === "d" && fake) fake(m); ws.send(JSON.stringify(m)); }); });
  await p.goto(url); await p.click("#enter"); await p.waitForSelector("#lobby:not([hidden])"); await p.selectOption("#mapPick", "field"); await p.click("#start"); await p.waitForSelector("#hud:not([hidden])");
  await p.waitForFunction(() => window.__hatch().me);
  const food = () => p.evaluate(() => { const f = document.querySelector("#food"); return [f.querySelector("b").textContent, f.className]; });
  const shows = async (n, text, cls) => { fake = (m) => { m.fo = n; }; await p.waitForFunction((t) => document.querySelector("#food b").textContent === t, text); const f = await food(); check(f[1].trim() === cls, `${name}: ${text} food is ${cls || "plain"}`); };
  await p.evaluate(() => document.querySelector("#boardJobs [data-role=farmer]").click()); await p.waitForFunction(() => window.__hatch().me.role === "farmer" || window.__hatch().crew.find((x) => !x.bot).role === "farmer");
  await shows(5, "5/12", "bad"); await shows(12, "12/48", ""); await shows(48, "48/48", "good");
  fake = (m) => { m.fo = 20; m.S = (m.S || []).concat([[99999, KINDS.indexOf("garden"), MID + 8, MID, 1, 100, 100, 100, 0, 0, 0]]); };
  await p.waitForFunction(() => /Grow more food for \+25 health, 20 of 48/.test(document.querySelector("#jobs").textContent)); console.log("ok", `${name}: the farmer is told the goal`);
  // The widest the counters get.
  fake = (m) => { m.sc = 1888; m.am = [1600, 1600]; m.fo = 688; m.mt = 28; m.pw = [48, 48]; m.w = 28; }; await p.waitForTimeout(400);
  const clash = await p.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), a = r("#stock"); return [...["#clock", "#corner", "#self", "#jobs"].filter((q) => { const o = r(q); return a.x < o.right - 1 && o.x < a.right - 1 && a.y < o.bottom - 1 && o.y < a.bottom - 1; }), ...(a.right > innerWidth ? ["edge"] : []), ...[...document.querySelectorAll("#self button")].filter((x) => x.scrollWidth > x.clientWidth).map((x) => x.id)]; });
  await p.screenshot({ path: `shots/food-${name}.png` }); check(!clash.length, `${name}: big numbers fit ${clash}`);
  // Hurt: a bandage is the one way to heal, and the bar allows for the well fed bonus.
  fake = (m) => { m.ph = "wave"; m.w = 3; m.ml = [0, 2, 0, 1]; for (const x of m.P) { x[4] = 60; x[14] = 125; } }; await p.waitForFunction(() => document.querySelector("#sub").textContent.includes("Well fed, +25 health"));
  check(await p.evaluate(() => !document.querySelector("#eat") && window.__hatch().me.max === 125), `${name}: no Eat button, 125 health when well fed`);
  if (touch) await p.click("#gBand"); else await p.keyboard.press("h"); await p.waitForTimeout(150);
  check(sent.some((t) => JSON.parse(t)[0] === "h"), `${name}: bandage button works`);
  await p.context().close();
}));
check(!errors.length, `no page errors ${errors.join("; ")}`); await b.close();
