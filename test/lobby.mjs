// The crew lineup in the lobby at several crew sizes: node test/lobby.mjs [url]. Screenshots go in shots/.
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
await mkdir("shots", { recursive: true });
const url = process.argv[2] || "http://localhost:8787", b = await chromium.launch({ channel: "chrome" }), errors = [];
const watch = (p) => { p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text())); return p; };
const crew = async (p, n) => { for (let k = 0; k < 40; k++) { const at = +(await p.textContent("#target")); if (at === n) return; await p.click(at < n ? "#more" : "#less"); await p.waitForFunction((v) => +document.querySelector("#target").textContent !== v, at); } };
await Promise.all([["desktop", 1440, 810], ["laptop", 1100, 680], ["portrait", 390, 844, 1], ["landscape", 844, 390, 1]].map(async ([name, w, h, touch]) => {
  const p = watch(await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: !!touch, isMobile: !!touch })).newPage());
  await p.goto(url); await p.click("#enter"); await p.waitForSelector("#lobby:not([hidden])"); await p.fill("#name", "Jesse");
  for (const n of [0, 6, 16]) {
    await crew(p, n); await p.waitForTimeout(1600);
    const got = await p.locator("#lineNames li").count(); if (got !== Math.max(1, n)) throw new Error(`${name}: ${got} standing, wanted ${n}`);
    await p.evaluate(() => document.querySelector("#lobby").scrollTo(0, 0)); await p.screenshot({ path: `shots/lobby-${name}-${n}.png` });
  }
  // The crew stands clear of the panel, and says who is host.
  const over = await p.evaluate(() => { const top = document.querySelector("#lobby .card").getBoundingClientRect().top, ns = [...document.querySelectorAll("#lineNames li:not([hidden])")].map((n) => n.getBoundingClientRect()); return [Math.max(...ns.map((r) => r.bottom)) - top, Math.min(...ns.map((r) => r.top)), document.querySelector("#lineNames .mine small").textContent]; });
  const jobs = await p.evaluate(() => { const n = {}, tiles = {}; for (const i of document.querySelectorAll("#lineNames i")) n[i.textContent] = (n[i.textContent] || 0) + 1; for (const b of document.querySelectorAll("#jobTiles button")) tiles[b.querySelector("b").textContent] = +b.querySelector("u").textContent; return { n, tiles }; });
  for (const [k, v] of Object.entries(jobs.tiles)) if (v !== (jobs.n[k] || 0)) throw new Error(`${name}: ${k} says ${v}, but ${jobs.n[k] || 0} stand there`);
  if (Object.values(jobs.tiles).reduce((x, y) => x + y) !== 16) throw new Error(`${name}: job counts should add up to 16`);
  if (over[0] > 1 || over[1] < 0 || over[2] !== "host") throw new Error(`${name}: names reach ${over[0]} into the panel, start at ${over[1]}, you are ${over[2]}`);
  const at = await p.evaluate(() => { document.querySelector("#lobby .card").scrollTo(0, 0); return [document.querySelector("#start").getBoundingClientRect().bottom, innerHeight, [...document.querySelectorAll("#jobTiles button")].filter((b) => b.scrollWidth > b.clientWidth + 1).length]; });
  if (at[0] > at[1] || at[2]) throw new Error(`${name}: start button at ${at[0]} of ${at[1]}, ${at[2]} job tiles spill`);
  console.log(name, await p.evaluate(() => `start button ends at ${Math.round(document.querySelector("#start").getBoundingClientRect().bottom)} of ${innerHeight}`));
  if (name !== "desktop") return;
  const code = await p.textContent("#bigCode");
  // A friend walks in, changes job, and leaves.
  await crew(p, 6);
  const q = watch(await (await b.newContext({ viewport: { width: 900, height: 700 } })).newPage());
  await q.goto(`${url.replace(/\/$/, "")}/${await p.textContent("#bigCode")}`); await q.click("#enter"); await q.waitForSelector("#lobby:not([hidden])"); await q.fill("#name", "A Long Name 14");
  await p.waitForFunction(() => document.querySelectorAll("#lineNames li b")[1].textContent === "A Long Name 14"); await q.click("#jobTiles [data-role=farmer]"); await p.waitForTimeout(1200); await p.screenshot({ path: "shots/lobby-friend.png" }); if ((await p.textContent("#lineNames li:nth-child(2) i")) !== "Farmer") throw new Error("the friend's new job is not shown");
  // Only the person changing job hops, on both screens.
  const hops = (x) => x.evaluate(() => Object.fromEntries([...window.__hatch().cast].map(([id, c]) => [id, c.hopAt]))), hopped = (was, now) => Object.keys(now).filter((id) => now[id] !== was[id]);
  const id = await p.evaluate(() => window.__hatch().crew.find((c) => c.name === "Jesse").id), pal = await p.evaluate(() => window.__hatch().crew.find((c) => c.name !== "Jesse").id);
  // A new player starts with a random job, so settle on one that the first step changes.
  await p.click("#jobTiles [data-role=gunner]"); await p.waitForTimeout(400);
  for (const [who, me, job] of [[p, id, "medic"], [p, id, "gunner"], [q, pal, "sparky"], [q, pal, "digger"], [p, id, "builder"]]) {
    const was = [await hops(p), await hops(q)]; await who.click(`#jobTiles [data-role=${job}]`); await p.waitForTimeout(1200);
    const got = [hopped(was[0], await hops(p)), hopped(was[1], await hops(q))]; if (got.some((g) => g.join() !== String(me))) throw new Error(`${job}: ${JSON.stringify(got)} hopped, wanted only ${me}`);
  }
  // They change their look too, and the host sees it.
  const lookOf = (x) => x.evaluate(() => window.__hatch().crew.find((c) => c.name === "A Long Name 14").look);
  await q.click("[data-look=hat] .stepper button:last-child"); await q.click("[data-look=pack] .stepper button:last-child"); await q.waitForTimeout(700); await q.screenshot({ path: "shots/lobby-guest.png" });
  const want = await q.evaluate(() => localStorage.getItem("hatch-look")); if (JSON.stringify(await lookOf(p)) !== want) throw new Error(`the host sees ${JSON.stringify(await lookOf(p))}, wanted ${want}`);
  await q.setViewportSize({ width: 390, height: 844 }); await q.waitForTimeout(700); await q.screenshot({ path: "shots/lobby-guest-phone.png" });
  if (await q.locator("#lineNames button:visible").count()) throw new Error("a guest can kick");
  const kicks = p.locator("#lineNames button:visible"); if (await kicks.count() !== 1) throw new Error("the host should be able to kick one person");
  await kicks.click(); await q.waitForSelector("#home:not([hidden])");
  await q.close(); await p.waitForFunction(() => document.querySelector("#lineNames").textContent.indexOf("A Long") < 0);
  await p.selectOption("#mapPick", "field"); await p.click("#start"); await p.waitForSelector("#hud:not([hidden])");
  // Somebody types the code once the game is going: they get set up first, then jump in.
  const late = watch(await (await b.newContext({ viewport: { width: 1280, height: 760 } })).newPage()), names = () => p.evaluate(() => window.__hatch().crew.map((c) => c.name));
  await late.goto(url); await late.click("#joinOpen"); await late.screenshot({ path: "shots/title-code.png" }); await late.fill("#code", "ab"); await late.click("#joinCode"); if (!/four letters/.test(await late.textContent("#err"))) throw new Error("short code was let through");
  await late.fill("#code", code.toLowerCase()); await late.keyboard.press("Enter"); await late.waitForSelector("#jump:not([hidden])"); await late.fill("#name", "Latecomer"); await late.click("#jobTiles [data-role=medic]"); await late.click("[data-look=hat] .stepper button:last-child"); await late.waitForTimeout(900);
  await late.screenshot({ path: "shots/lobby-late.png" }); if ((await names()).includes("Latecomer")) throw new Error("joined before they were ready");
  await late.click("#jump"); await late.waitForSelector("#hud:not([hidden])"); await late.waitForFunction(() => window.__hatch().me);
  const [me, saved] = await late.evaluate(() => [window.__hatch().me, localStorage.getItem("hatch-look")]); if (me.name !== "Latecomer" || me.role !== "medic" || JSON.stringify(me.look) !== saved) throw new Error(`jumped in as ${JSON.stringify([me.name, me.role, me.look])}`);
  if (!(await names()).includes("Latecomer")) throw new Error("the host can't see the latecomer");
  // Coming back after a reload goes straight to the game.
  await late.reload(); await late.click("#enter"); await late.waitForSelector("#hud:not([hidden])"); if (await late.isVisible("#jump")) throw new Error("asked to set up twice");
}));
await b.close();
if (errors.length) throw new Error(errors.join("\n"));
console.log("ok");
