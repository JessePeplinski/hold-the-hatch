// Invite links still work with a stray trailing slash: node test/slash.mjs [url ...]
import { chromium } from "playwright";
const bases = process.argv.slice(2);
if (!bases.length) bases.push("http://localhost:8787");
const b = await chromium.launch({ channel: "chrome" });
let bad = 0;
await Promise.all(bases.map(async (base) => {
  const { code } = await (await fetch(base + "/api/room", { method: "POST" })).json();
  for (const path of ["/", `/${code}`, `/${code}/`, `/${code.toLowerCase()}/?from=chat`]) {
    const p = await b.newPage(), errors = [];
    p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await p.goto(base + path); await p.waitForTimeout(1500);
    const s = await p.evaluate(() => ({ url: location.href, jobs: document.querySelectorAll("#jobTiles button").length, enter: document.querySelector("#enter").textContent, invited: !document.querySelector("#invited").hidden }));
    let ok = s.jobs === 8 && s.enter === (path === "/" ? "Host game" : "Join game") && s.invited === (path !== "/") && !errors.length;
    if (ok && s.invited) { await p.click("#enter"); ok = await p.waitForSelector("#lobby:not([hidden])", { timeout: 8000 }).then(() => p.textContent("#bigCode")).then((c) => c === code, () => false); }
    if (!ok) bad++;
    console.log(ok ? "ok  " : "FAIL", base + path, "->", s.url, ok ? "" : JSON.stringify({ ...s, errors: errors.slice(0, 2) }));
    await p.close();
  }
}));
await b.close();
process.exit(bad ? 1 : 0);
