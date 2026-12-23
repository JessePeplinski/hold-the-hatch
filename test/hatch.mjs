// F works the moment you step into range of The Hatch: node test/hatch.mjs [url]
import { chromium } from "playwright";
import { MID, T } from "../src/defs.js";
const b = await chromium.launch({ channel: "chrome" });
const p = await b.newPage({ viewport: { width: 1100, height: 700 } });
p.setDefaultTimeout(8000);
await p.goto(process.argv[2] || "http://localhost:8787");
await p.click("#enter"); await p.waitForSelector("#lobby:not([hidden])"); await p.fill("#name", "Hopper");
await p.selectOption("#mapPick", "field"); await p.click("#start"); await p.waitForSelector("#hud:not([hidden])"); await p.waitForTimeout(500);
// Walk in from each side and press F on the first frame the browser thinks we are in range.
const res = await p.evaluate(async ({ c, T }) => {
  const key = (type, code) => dispatchEvent(new KeyboardEvent(type, { code })), frame = () => new Promise(requestAnimationFrame), h = () => window.__hatch();
  const wait = async (f, ms) => { for (const t = performance.now(); performance.now() - t < ms; await frame()) if (f()) return true; return false; };
  const far = () => Math.hypot(h().x - c, h().y - c), out = [], end = performance.now() + 45000;
  const sides = [["KeyA", "KeyD", () => h().x - c], ["KeyD", "KeyA", () => c - h().x], ["KeyW", "KeyS", () => h().y - c], ["KeyS", "KeyW", () => c - h().y]];
  while (out.length < 16 && performance.now() < end) {
    // Start from whichever side we are on, so nothing has to walk round the hatch.
    const [into, away] = sides.map((s) => [...s]).sort((a, b) => b[2]() - a[2]())[0];
    key("keydown", away); const clear = await wait(() => far() > T * 3.5, 2500); key("keyup", away);
    if (!clear) { out.push("blocked"); break; }
    const nudge = Math.random() * 60; key("keydown", away); await wait(() => 0, nudge); key("keyup", away); // vary where the last step lands
    await wait(() => 0, 250);
    key("keydown", into); await wait(() => far() < T * 2.9, 2500);
    const l = h().me.l, at = far(); key("keydown", "KeyF"); key("keyup", "KeyF"); key("keyup", into);
    const ok = await wait(() => h().me.l !== l, 1200);
    out.push((ok ? "ok" : "MISSED") + ` at ${at.toFixed(1)}`);
    if (h().me.l === 1) { await wait(() => 0, 200); key("keydown", "KeyF"); key("keyup", "KeyF"); await wait(() => h().me.l === 0, 1500); }
    await wait(() => 0, 200);
  }
  return out;
}, { c: (MID + 0.5) * T, T });
await b.close();
const missed = res.filter((r) => !r.startsWith("ok")).length;
console.log(res.join(", ")); console.log(`${res.length - missed}/${res.length} worked`);
process.exit(missed || res.length < 8 ? 1 : 0);
