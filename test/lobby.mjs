// The crew lineup in the lobby at several crew sizes: node test/lobby.mjs [url]. Screenshots go in shots/.
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
await mkdir("shots", { recursive: true });
const url = process.argv[2] || "http://localhost:8787", b = await chromium.launch({ channel: "chrome" }), errors = [];
const watch = (p) => { p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text())); return p; };
const crew = async (p, n) => { for (let k = 0; k < 40; k++) { const at = +(await p.textContent("#target")); if (at === n) return; await p.click(at < n ? "#more" : "#less"); await p.waitForFunction((v) => +document.querySelector("#target").textContent !== v, at); } };
await Promise.all([["desktop", 1440, 810], ["laptop", 1100, 680], ["portrait", 390, 844, 1], ["landscape", 844, 390, 1]].map(async ([name, w, h, touch]) => {
  const p = watch(await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: !!touch, isMobile: !!touch })).newPage());
  await p.goto(url); await p.fill("#name", "Jesse"); await p.click("#enter"); await p.waitForSelector("#lobby:not([hidden])");
  for (const n of [0, 6, 16]) {
    await crew(p, n); await p.waitForTimeout(1600);
    const got = await p.locator("#lineNames span").count(); if (got !== Math.max(1, n)) throw new Error(`${name}: ${got} standing, wanted ${n}`);
    await p.evaluate(() => document.querySelector("#lobby").scrollTo(0, 0)); await p.screenshot({ path: `shots/lobby-${name}-${n}.png` });
  }
  console.log(name, await p.evaluate(() => `start button ends at ${Math.round(document.querySelector("#start").getBoundingClientRect().bottom)} of ${innerHeight}`));
  if (name !== "desktop") return;
  // A friend walks in, changes job, and leaves.
  await crew(p, 6);
  const q = watch(await (await b.newContext({ viewport: { width: 900, height: 700 } })).newPage());
  await q.goto(`${url.replace(/\/$/, "")}/${await p.textContent("#bigCode")}`); await q.fill("#name", "A Long Name 14"); await q.click("#enter"); await q.waitForSelector("#lobby:not([hidden])");
  await p.waitForFunction(() => document.querySelectorAll("#lineNames span")[1].textContent === "A Long Name 14"); await q.click("#lobbyRoles [data-role=farmer]"); await p.waitForTimeout(1200); await p.screenshot({ path: "shots/lobby-friend.png" });
  await q.close(); await p.waitForFunction(() => document.querySelector("#lineNames").textContent.indexOf("A Long") < 0);
  await p.click("#start"); await p.waitForSelector("#hud:not([hidden])");
}));
await b.close();
if (errors.length) throw new Error(errors.join("\n"));
console.log("ok");
