// Title screen and customizer check at several sizes: node test/looks.mjs [url]. Screenshots go in shots/.
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
await mkdir("shots", { recursive: true });
const url = process.argv[2] || "http://localhost:8787", b = await chromium.launch({ channel: "chrome" }), errors = [];
const open = async (o) => { const p = await (await b.newContext(o)).newPage(); p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text())); await p.goto(url); await p.waitForTimeout(900); return p; };
const host = async (p) => { await p.click("#enter"); await p.waitForSelector("#lobby:not([hidden])"); await p.waitForTimeout(700); };
const box = (p, sel) => p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), of: innerHeight, wide: document.querySelector(".screen:not([hidden])").scrollWidth - innerWidth }; }, sel);
const sizes = async () => { for (const [name, w, h, touch] of [["desktop", 1440, 810], ["laptop", 1100, 680], ["portrait", 390, 844, 1], ["small", 375, 667, 1], ["landscape", 844, 390, 1], ["tablet", 820, 1180, 1], ["sideways", 667, 375, 1]]) {
  const p = await open({ viewport: { width: w, height: h }, hasTouch: !!touch, isMobile: !!touch }), fits = async (sel) => { const r = await box(p, sel); if (r.top < 0 || r.bottom > r.of || r.wide > 0) throw new Error(`${name}: ${sel} does not fit, ${JSON.stringify(r)}`); };
  if (await p.locator("#home canvas").count()) throw new Error(`${name}: the title screen is only a menu`);
  await fits("#enter"); await fits("#joinOpen"); await p.screenshot({ path: `shots/title-${name}.png` });
  await p.click("#joinOpen"); await fits("#code"); await fits("#joinCode"); await fits("#joinBack"); await p.click("#joinBack");
  await host(p); await fits("#start"); await p.screenshot({ path: `shots/look-${name}.png` });
  await p.locator("#lookRows").scrollIntoViewIfNeeded(); await p.waitForTimeout(200); await fits("#stage"); await fits("#start"); await p.screenshot({ path: `shots/look-${name}-end.png` });
  await p.context().close(); console.log(name, "fits");
} };
// Every hat, face and pack, front and back.
const outfits = async () => {
  const p = await open({ viewport: { width: 1440, height: 810 } }); await host(p); for (let k = 0; k < 6; k++) await p.click("#less");
  const next = (k) => p.click(`[data-look=${k}] .stepper button:last-child`), stage = p.locator("#stage"), jobs = ["builder", "gunner", "digger", "farmer", "sparky", "medic", "armorer", "cook"];
  for (let i = 0; i < jobs.length; i++) {
    await p.click(`#jobTiles [data-role=${jobs[i]}]`);
    await next("face"); await next("hat"); await p.waitForTimeout(1300); await stage.screenshot({ path: `shots/look-front-${i}.png` });
    await next("pack"); await p.waitForTimeout(900); await stage.screenshot({ path: `shots/look-back-${i}.png` });
  }
  const saved = await p.evaluate(() => localStorage.getItem("hatch-look")); await p.click("#leave"); await p.waitForSelector("#home:not([hidden])"); await p.reload(); await p.waitForTimeout(500);
  if (saved !== (await p.evaluate(() => localStorage.getItem("hatch-look")))) throw new Error("look was not kept");
  // Starting straight after a change still wears it.
  await host(p); await next("hat"); const last = await p.evaluate(() => localStorage.getItem("hatch-look")); await p.selectOption("#mapPick", "field"); await p.click("#start"); await p.waitForSelector("#hud:not([hidden])"); await p.waitForTimeout(1500);
  const worn = await p.evaluate(() => JSON.stringify(window.__hatch().me.look)); if (worn !== last) throw new Error(`wearing ${worn}, picked ${last}`);
  await p.screenshot({ path: "shots/look-game.png" });
};
await Promise.all([sizes(), outfits()]);
await b.close();
if (errors.length) throw new Error(errors.join("\n"));
console.log("ok");
