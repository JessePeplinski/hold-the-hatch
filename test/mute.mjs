// Checks the Sound and Music switches in real Chrome against a running server: node test/mute.mjs [url] [audio|screens]. Screenshots go in shots/.
import { launch } from "./chrome.mjs";
import { mkdir } from "node:fs/promises";
await mkdir("shots", { recursive: true });
const url = process.argv[2] || "http://localhost:8787", b = await launch(), errors = [];
const check = (ok, s) => { if (!ok) throw new Error(s); console.log("ok", s); };
const c = await b.newContext({ viewport: { width: 1280, height: 720 } }), p = await c.newPage();
p.on("pageerror", (e) => errors.push(e.message));
// Listen to what the game really sends to the speakers.
await c.addInitScript(() => {
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...a) { if (to === this.context.destination && this.context instanceof AudioContext) { window.ear = this.context.createAnalyser(); ear.fftSize = 32768; connect.call(this, ear); } return connect.call(this, to, ...a); };
  window.loud = () => { const d = new Float32Array(32768); ear.getFloatTimeDomainData(d); return 10 * Math.log10(d.reduce((q, v) => q + v * v, 0) / d.length + 1e-12); };
});
const only = process.argv[3];
const loud = async (q = p) => { await q.waitForTimeout(1300); return q.evaluate(() => loud()); };
const press = (k, at = "#home") => p.click(`${at} [data-mute=${k}]`), text = (k, at = "#home") => p.textContent(`${at} [data-mute=${k}]`);
// The loudest moment over the next while, so a short click is not missed.
const clickPeak = async () => { await p.click("#joinOpen"); await p.click("#joinBack"); await p.waitForTimeout(150); return p.evaluate(() => loud()); };
async function audio() {
await p.goto(url);
await p.click("h1"); await p.waitForTimeout(2500);
check((await loud()) > -40, "music plays by default");
await press("music"); check((await text("music")) === "Music off", "the switch says Music off");
check((await loud()) < -90, "music off is silent"); check((await clickPeak()) > -70, "button sounds still play with music off");
await press("sound"); await loud(); check((await clickPeak()) < -90, "nothing at all plays with both off");
await press("music"); check((await loud()) > -40, "music plays with sound off");
await p.reload(); check((await text("sound")) === "Sound off" && (await text("music")) === "Music on", "both choices survive a reload");
await press("music"); await p.waitForTimeout(2500); check((await loud()) < -90, "muting as the very first click keeps it silent");
await p.click("#enter"); await p.waitForSelector("#lobby:not([hidden])"); await p.selectOption("#mapPick", "field"); await p.click("#start"); await p.waitForSelector("#hud:not([hidden])");
check((await text("sound", "#menuBox")) === "Sound off" && (await text("music", "#menuBox")) === "Music off", "the game's own switches agree");
check((await loud()) < -90, "the game itself is silent");
await p.click("#menuBtn"); await press("sound", "#menuBox"); await press("music", "#menuBox"); check((await loud()) > -40, "both come back from inside the game");
await p.screenshot({ path: "shots/mute-hud.png" });
// Someone who had muted with the old single switch stays muted.
const old = await (await b.newContext()).newPage(); await old.goto(url); await old.evaluate(() => localStorage.setItem("hatch-muted", "1")); await old.reload();
check((await old.textContent("#home .mutes")) === "Sound offMusic off", "the old mute setting carries over");
}
const screens = () => Promise.all([["desktop", 1440, 810], ["laptop", 1100, 680], ["portrait", 390, 844, 1], ["small", 320, 568, 1], ["landscape", 844, 390, 1], ["short", 667, 375, 1]].map(async ([name, w, h, touch]) => {
  const q = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: !!touch, isMobile: !!touch })).newPage(); q.on("pageerror", (e) => errors.push(e.message));
  await q.goto(url); await q.waitForTimeout(900); await q.screenshot({ path: `shots/mute-${name}.png` });
  const low = () => q.evaluate(() => Math.round(document.querySelector("#home .mutes").getBoundingClientRect().bottom - innerHeight));
  const a = await low(); await q.click("#joinOpen"); const z = await low(); check(a <= 0 && z <= 0, `${name}: the switches are on screen (${a}, asking for a code ${z})`);
  await q.click("#joinBack"); await q.click("#enter"); await q.waitForSelector("#lobby:not([hidden])"); await q.waitForTimeout(1500); await q.screenshot({ path: `shots/slots-${name}.png` });
  const s = await q.evaluate(() => [document.querySelectorAll("#pips i").length, document.querySelectorAll("#pips .person").length, document.querySelectorAll("#pips .bot").length, document.querySelector("#nOpen").textContent, document.querySelector("#slots").scrollWidth - document.querySelector("#slots").clientWidth]);
  check(s.join() === "16,1,5,10 open,0", `${name}: 16 slots, 1 player, 5 bots, 10 open`);
  // With all 16 slots full, big enough screens still name the whole crew.
  for (let k = 7; k <= 16; k++) { await q.click("#more"); await q.waitForFunction((v) => +document.querySelector("#target").textContent === v, k); }
  await q.waitForTimeout(900); await q.evaluate(() => document.querySelector("#lobby .card").scrollTo(0, 0)); await q.screenshot({ path: `shots/slots-${name}-16.png` });
  if (name === "desktop") check((await q.locator("#lineNames li:not([hidden])").count()) === 16, "desktop: all 16 names show");
  if (touch) { await q.selectOption("#mapPick", "field"); await q.click("#start"); await q.waitForSelector("#hud:not([hidden])"); await q.waitForTimeout(800); await q.screenshot({ path: `shots/mute-hud-${name}.png` });
    const hid = await q.evaluate(() => [...document.querySelectorAll(".tools button")].filter((n) => n.offsetWidth).filter((n) => { const r = n.getBoundingClientRect(), hits = (id) => { const o = document.getElementById(id).getBoundingClientRect(); return r.x < o.right && o.x < r.right && r.y < o.bottom && o.y < r.bottom; }; return hits("stock") || hits("clock") || document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) !== n; }).map((n) => n.textContent));
    check(!hid.length, `${name}: the corner buttons are clear of everything else ${hid}`); }
  await q.context().close();
}));
if (only !== "screens") await audio();
if (only !== "audio") await screens();
check(!errors.length, "no page errors " + errors.join("; "));
await b.close();
