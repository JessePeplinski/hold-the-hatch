// Checks the music in real Chrome against a running server: node test/music.mjs [url]
import { chromium } from "playwright";
const url = process.argv[2] || "http://localhost:8787";
const b = await chromium.launch({ channel: "chrome", args: ["--autoplay-policy=user-gesture-required"] });
const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
const errors = [], check = (ok, s) => { if (!ok) throw new Error(s); console.log("ok", s); };
p.on("pageerror", (e) => errors.push(e.message));
// Note every looping music source the game starts and stops.
await p.addInitScript(() => {
  window.songs = [];
  // Listen to what the game really sends to the speakers.
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...a) { if (to === this.context.destination && this.context instanceof AudioContext) { window.ear = this.context.createAnalyser(); ear.fftSize = 32768; connect.call(this, ear); } return connect.call(this, to, ...a); };
  window.loud = () => { const d = new Float32Array(32768); ear.getFloatTimeDomainData(d); return 10 * Math.log10(d.reduce((q, v) => q + v * v, 0) / d.length + 1e-12); };
  const { start, stop } = AudioBufferSourceNode.prototype;
  AudioBufferSourceNode.prototype.start = function (...a) { if (this.buffer?.duration > 30 && this.context instanceof AudioContext) songs.push({ loop: this.loop, from: this.loopStart, to: this.loopEnd, dur: this.buffer.duration, live: true, node: this }); return start.apply(this, a); };
  AudioBufferSourceNode.prototype.stop = function (...a) { const s = songs.find((q) => q.node === this); if (s) s.live = false; return stop.apply(this, a); };
});
await p.goto(url);
const songs = () => p.evaluate(() => songs.map(({ node, ...s }) => s));
check(!(await songs()).length, "silent until the first click");
await p.click("#joinOpen"); await p.click("#joinBack");
await p.waitForFunction(() => songs.length, null, { timeout: 15000 }); await p.waitForTimeout(1500);
let db = await p.evaluate(() => loud());
check(db > -40, `the title screen plays the song, at ${db.toFixed(1)} dBFS`);
await p.click("#enter"); await p.waitForSelector("#lobby:not([hidden])"); await p.selectOption("#mapPick", "field"); await p.click("#start"); await p.waitForSelector("#hud:not([hidden])");
await p.waitForTimeout(2000);
await p.click("#ready");
await p.waitForFunction(() => window.__hatch().V.phase === "wave", null, { timeout: 150000 });
await p.waitForTimeout(500);
let s = await songs();
check(s.length === 1 && s[0].live && s[0].loop, "one song, still the same one after the wave starts");
check(s[0].to + 0.3 < s[0].dur, "the loop ends inside the file, clear of MP3 padding");
// Play three times round offline and look for a jump, a gap or drift at each join.
const r = await p.evaluate(async ({ from, to }) => {
  const oc = new OfflineAudioContext(1, 48000 * 170, 48000), src = oc.createBufferSource();
  src.buffer = await oc.decodeAudioData(await (await fetch("music/wave.mp3")).arrayBuffer());
  src.loop = true; src.loopStart = from; src.loopEnd = to; src.connect(oc.destination); src.start(0, from);
  const x = (await oc.startRendering()).getChannelData(0), L = Math.round((to - from) * 48000);
  const step = (a, n) => { let m = 0; for (let i = a; i < a + n; i++) m = Math.max(m, Math.abs(x[i] - x[i - 1])); return m; };
  const rms = (a, n) => { let q = 0; for (let i = a; i < a + n; i++) q += x[i] ** 2; return Math.sqrt(q / n); };
  let drift = 0; for (let i = 4800; i < L; i += 7) drift = Math.max(drift, Math.abs(x[i] - x[i + L]), Math.abs(x[i] - x[i + 2 * L]));
  // The file carries on past each end of the loop, so at the join its own samples say what should come next.
  const f = src.buffer, d = [0, 1].map((c) => f.getChannelData(c)), at = (t) => (d[0][t] + d[1][t]) / 2;
  const A = Math.round(from * 48000), Z = Math.round(to * 48000);
  // Error relative to the sound itself, at a few offsets. MP3 leaves a little noise; a misplaced loop point would do best off zero.
  const err = (lag) => { let e = 0, q = 0; for (let i = -9600; i < 9600; i++) { e += (at(A + i) - at(Z + i + lag)) ** 2; q += at(A + i) ** 2; } return Math.sqrt(e / q); };
  let lag = 0; for (let k = -480; k <= 480; k++) if (err(k) < err(lag)) lag = k;
  return { rate: f.sampleRate, drift, lag, err: err(0), joins: [L, 2 * L].map((j) => ({ step: step(j - 48, 96), usual: step(j - 9600, 9000), before: rms(j - 960, 960), after: rms(j, 960) })) };
}, s[0]);
console.log(JSON.stringify(r));
check(r.drift < 0.001, "every pass is identical");
check(r.lag === 0 && r.err < 0.1, "the audio either side of the join lines up to the sample");
check(r.joins.every((j) => j.step < j.usual * 2 && j.before > 0.02 && j.after > 0.02), "no click or gap at the joins");
check(!errors.length, "no page errors " + errors.join("; "));
await b.close();
