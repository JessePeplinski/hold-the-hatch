// Title screen and customizer check at several sizes: node test/looks.mjs [url]. Screenshots go in shots/.
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
await mkdir("shots", { recursive: true });
const url = process.argv[2] || "http://localhost:8787", b = await chromium.launch({ channel: "chrome" }), errors = [];
const open = async (o) => { const p = await (await b.newContext(o)).newPage(); p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text())); await p.goto(url); await p.waitForTimeout(900); return p; };
for (const [name, w, h, touch] of [["desktop", 1440, 810], ["laptop", 1100, 680], ["portrait", 390, 844, 1], ["small", 375, 667, 1], ["landscape", 844, 390, 1]]) {
  const p = await open({ viewport: { width: w, height: h }, hasTouch: !!touch, isMobile: !!touch });
  await p.screenshot({ path: `shots/look-${name}-job.png` });
  await p.click("#tabLook"); await p.waitForTimeout(500); await p.screenshot({ path: `shots/look-${name}-look.png` });
  const fit = await p.evaluate(() => ({ host: Math.round(document.querySelector("#enter").getBoundingClientRect().bottom), of: innerHeight, wide: document.querySelector("#home").scrollWidth - innerWidth }));
  console.log(name, JSON.stringify(fit));
}
// Every hat, face and pack, front and back.
const p = await open({ viewport: { width: 1440, height: 810 } });
await p.click("#tabLook");
const next = (k) => p.click(`[data-look=${k}] .stepper button:last-child`), stage = p.locator("#stage"), jobs = ["builder", "gunner", "digger", "farmer", "sparky", "medic", "armorer"];
for (let i = 0; i < 7; i++) {
  await p.click("#tabJob"); await p.click(`#homeRoles [data-role=${jobs[i % 7]}]`); await p.click("#tabLook");
  await next("face"); await next("hat"); await p.waitForTimeout(1500); await stage.screenshot({ path: `shots/look-front-${i}.png` });
  await next("pack"); await p.waitForTimeout(1300); await stage.screenshot({ path: `shots/look-back-${i}.png` });
}
const saved = await p.evaluate(() => localStorage.getItem("hatch-look")); await p.reload(); await p.waitForTimeout(500);
if (saved !== (await p.evaluate(() => localStorage.getItem("hatch-look")))) throw new Error("look was not kept");
await p.click("#enter"); await p.waitForSelector("#lobby:not([hidden])"); await p.click("#start"); await p.waitForSelector("#hud:not([hidden])"); await p.waitForTimeout(1500);
const worn = await p.evaluate(() => JSON.stringify(window.__hatch().me.look)); if (worn !== saved) throw new Error(`wearing ${worn}, picked ${saved}`);
await p.screenshot({ path: "shots/look-game.png" });
await b.close();
if (errors.length) throw new Error(errors.join("\n"));
console.log("ok");
