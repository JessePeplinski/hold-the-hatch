// Error reports from a real browser: npm run build, then node test/report.mjs. No server needed.
import { launch } from "./chrome.mjs";
import { readFile } from "node:fs/promises";
import { Room } from "../src/room.js";
import { oopsNote } from "../src/notes.js";
const b = await launch(), types = { html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", woff2: "font/woff2", mp3: "audio/mpeg", jpg: "image/jpeg" };
const check = (ok, what) => { if (!ok) throw new Error(what); console.log("ok", what); };
const room = new Room("QXZV", 11), timer = setInterval(() => room.tick(0.05), 50), got = [];
room.target = 2;
const c = await b.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }), p = await c.newPage(); p.setDefaultTimeout(15000);
await c.route("http://localhost:9/**", async (r) => {
  const path = new URL(r.request().url()).pathname.slice(1);
  if (path === "api/oops") { got.push(oopsNote(r.request().postData(), r.request().headers()["user-agent"])); return r.fulfill({ status: 204 }); }
  if (path === "api/room") return r.fulfill({ json: { code: "QXZV" } });
  const f = path.includes(".") ? path : "index.html";
  try { await r.fulfill({ body: await readFile("dist/" + f), contentType: types[f.split(".").pop()] }); } catch { await r.fulfill({ status: 404 }); }
});
await c.routeWebSocket(/api\/room/, (ws) => { const conn = { send: (s) => { try { ws.send(s); } catch {} }, close: () => ws.close() }; room.open(conn); ws.onMessage((m) => room.message(conn, m)); ws.onClose(() => room.close(conn)); });
const next = async (n, what) => { for (let k = 0; k < 50 && got.length < n; k++) await p.waitForTimeout(100); check(got.length === n && got[n - 1], what); return got[n - 1]; };
try {
  await p.goto("http://localhost:9/"); await p.tap("#enter"); await p.waitForSelector("#lobby:not([hidden])"); await p.fill("#name", "Zebulon"); await p.tap("#start"); await p.waitForSelector("#hud:not([hidden])");
  check(!got.length, "an ordinary start reports nothing");
  const boom = (m) => p.evaluate((t) => { setTimeout(() => { throw new Error(t); }); }, m);
  await boom("broke at http://localhost:9/QXZV"); await boom("broke at http://localhost:9/QXZV");
  const e = await next(1, "an error is reported"); await p.waitForTimeout(400); check(got.length === 1, "the same error is only reported once");
  check(e.kind === "error" && e.screen === "play" && e.map === room.world.map && e.wave === 0 && e.touch && /^Chrome \d+ on /.test(e.device), "it says where it happened, and on what"); check(/^([0-9a-f]+\+?|dev)$/.test(e.build), "it names the build");
  check(!/QXZV|Zebulon/.test(JSON.stringify(got)), "no shelter code or name goes out");
  await p.evaluate(() => { Promise.reject(new Error("promise broke")); }); check((await next(2, "a failed promise is reported")).kind === "promise", "as a promise");
  await p.evaluate(() => { const v = document.getElementById("view"); (v.getContext("webgl2") || v.getContext("webgl")).getExtension("WEBGL_lose_context").loseContext(); }); check((await next(3, "losing the graphics is reported")).kind === "graphics", "as graphics");
  for (let k = 0; k < 9; k++) await boom("flood " + k);
  await next(5, "one page sends five reports at most"); await p.waitForTimeout(400); check(got.length === 5, "and then stops");
  await p.waitForTimeout(5200); const mark = await p.evaluate(() => sessionStorage.getItem("hatch-alive")); check(JSON.parse(mark)?.screen === "play", "a game in progress leaves a mark");
  await p.reload(); await p.waitForTimeout(1000); check(got.length === 5, "reloading is not a crash");
  // A page that was killed never gets to clear its mark, so put it back before the next one loads.
  await p.addInitScript((m) => sessionStorage.setItem("hatch-alive", m), mark);
  await p.reload(); const v = await next(6, "a page that died mid-game is reported by the next one"); check(v.kind === "vanished" && v.screen === "play" && v.map === room.world.map && v.minutes > 0, "with where it had got to");
} finally { clearInterval(timer); await b.close(); }
