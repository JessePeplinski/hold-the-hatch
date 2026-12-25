// Most sound is synthesised. The big moments use short clips from public/sfx, with the synth version as a fallback.
// The game can live under a path such as /hold-the-hatch/, so sounds load from beside the script.
const BASE = new URL("./", import.meta.url).pathname;
let ac, out, fx, noise;
// Sound effects and music mute separately. "hatch-muted" is the old single switch, which covered both.
const muted = { sound: false, music: false };
try { for (const k in muted) muted[k] = (localStorage.getItem(`hatch-mute-${k}`) ?? localStorage.getItem("hatch-muted")) === "1"; } catch {}
export const isMuted = (k) => muted[k];
export function setMuted(k, v) {
  muted[k] = v; try { localStorage.setItem(`hatch-mute-${k}`, v ? "1" : "0"); } catch {}
  if (k === "music") hush(); else fx?.gain.setTargetAtTime(v ? 0 : 1, ac.currentTime, 0.02);
}
export function wake() {
  if (ac) { if (ac.state === "suspended") ac.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ac = new AC();
  const comp = ac.createDynamicsCompressor();
  out = ac.createGain(); out.gain.value = 0.5;
  fx = ac.createGain(); fx.gain.value = muted.sound ? 0 : 1; fx.connect(out);
  out.connect(comp); comp.connect(ac.destination);
  noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  for (const name in CLIPS) load(name);
  loadMusic();
}
// name: [loudness, most copies at once]
const CLIPS = { shotgun: [0.55, 4], sniper: [0.35, 4], boom: [0.8, 5], roar: [0.7, 2], hatch: [0.35, 2], siren: [0.18, 1],
  shot: [0.4, 4], smg: [0.13, 2], pistol: [0.35, 4], flame: [0.1, 3], rocket: [0.25, 2], swing: [0.3, 3] };
// Guns that borrow another one's recording: [clip, speed, loudness].
const BORROW = { revolver: ["pistol", 0.68, 1.35], lmg: ["shot", 0.86, 0.7] };
const clips = {};
async function load(name) {
  try {
    const res = await fetch(`${BASE}sfx/${name}.mp3`);
    // A missing file comes back as the game's own page, which fails to decode and leaves the synth in place.
    const buf = await ac.decodeAudioData(await res.arrayBuffer());
    let peak = 0, start = buf.length;
    const chans = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
    for (const d of chans) for (const v of d) peak = Math.max(peak, Math.abs(v));
    if (!peak) return;
    // Skip any quiet lead-in so shots land on the trigger pull.
    for (const d of chans) { const i = d.findIndex((v) => Math.abs(v) > peak * 0.08); if (i >= 0) start = Math.min(start, i); }
    clips[name] = { buf, level: CLIPS[name][0] / peak, from: Math.max(0, start / buf.sampleRate - 0.004), live: [] };
  } catch {}
}
function playClip(called, vol) {
  const [name, speed, loud] = BORROW[called] || [called, 1, 1];
  const c = clips[name];
  if (!c) return false;
  const s = ac.createBufferSource(), g = ac.createGain(), t = ac.currentTime;
  s.buffer = c.buf; s.playbackRate.value = name === "siren" ? 1 : speed * (0.95 + Math.random() * 0.1);
  g.gain.value = c.level * vol * loud; s.connect(g); g.connect(fx);
  if (c.live.length >= CLIPS[name][1]) { const old = c.live.shift(); old.g.gain.setTargetAtTime(0, t, 0.02); old.s.stop(t + 0.1); }
  const me = { s, g }; c.live.push(me);
  s.onended = () => { const i = c.live.indexOf(me); if (i >= 0) c.live.splice(i, 1); };
  s.start(t, c.from);
  return true;
}
const last = {};
function tone(f0, f1, len, vol, type = "square", when = 0) {
  const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
  o.connect(g); g.connect(fx); o.start(t); o.stop(t + len);
}
function hiss(freq, len, vol, type = "bandpass", q = 1, to = freq, when = 0) {
  const t = ac.currentTime + when, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
  s.connect(f); f.connect(g); g.connect(fx); s.start(t, Math.random()); s.stop(t + len);
}
const S = {
  shot: [60, (v) => { hiss(1800, 0.09, 0.32 * v, "bandpass", 0.7, 500); tone(260, 70, 0.08, 0.22 * v, "triangle"); }],
  shotgun: [90, (v) => { hiss(1100, 0.22, 0.6 * v, "lowpass", 0.6, 160); tone(170, 42, 0.16, 0.4 * v, "triangle"); }],
  smg: [45, (v) => { hiss(2400, 0.05, 0.24 * v, "bandpass", 0.8, 900); tone(340, 120, 0.04, 0.14 * v, "triangle"); }],
  sniper: [120, (v) => { hiss(3400, 0.05, 0.5 * v, "highpass", 0.6, 1800); hiss(1500, 0.45, 0.5 * v, "lowpass", 0.6, 140); tone(130, 42, 0.18, 0.38 * v, "triangle"); }],
  flame: [80, (v) => hiss(700, 0.16, 0.26 * v, "lowpass", 0.6, 380)],
  rocket: [120, (v) => { hiss(500, 0.5, 0.45 * v, "bandpass", 0.6, 1800); tone(110, 60, 0.3, 0.25 * v, "sawtooth"); }],
  swing: [90, (v) => hiss(900, 0.14, 0.22 * v, "bandpass", 1.2, 2600)],
  pistol: [60, (v) => { hiss(2100, 0.07, 0.26 * v, "bandpass", 0.8, 700); tone(330, 90, 0.06, 0.18 * v, "triangle"); }],
  revolver: [90, (v) => { hiss(1500, 0.16, 0.42 * v, "lowpass", 0.7, 260); tone(230, 55, 0.13, 0.32 * v, "triangle"); }],
  lmg: [50, (v) => { hiss(1500, 0.08, 0.26 * v, "bandpass", 0.7, 420); tone(210, 60, 0.07, 0.2 * v, "triangle"); }],
  nail: [60, (v) => { hiss(3600, 0.05, 0.16 * v, "bandpass", 1.2, 1600); tone(190, 80, 0.05, 0.22 * v, "triangle"); hiss(5200, 0.09, 0.07 * v, "highpass", 0.7, 3000, 0.03); }],
  thump: [120, (v) => { tone(190, 52, 0.17, 0.5 * v, "sine"); hiss(620, 0.14, 0.4 * v, "lowpass", 0.8, 180); tone(1100, 700, 0.03, 0.06 * v, "square", 0.12); }],
  arc: [120, (v) => { tone(1250, 170, 0.13, 0.08 * v, "sawtooth"); hiss(4600, 0.13, 0.2 * v, "highpass"); tone(120, 90, 0.12, 0.1 * v, "square"); }],
  charge: [40, (v) => { tone(180, 760, 0.3, 0.1 * v, "sawtooth"); hiss(4200, 0.08, 0.12 * v, "highpass", 0.7, 5200, 0.24); }],
  magout: [40, (v) => { hiss(2600, 0.05, 0.22 * v, "bandpass", 1.5, 1400); tone(420, 240, 0.05, 0.1 * v, "square"); }],
  magin: [40, (v) => { hiss(1700, 0.06, 0.26 * v, "bandpass", 1.4, 800); tone(260, 130, 0.07, 0.16 * v, "triangle"); }],
  rack: [40, (v) => { hiss(2300, 0.05, 0.22 * v, "bandpass", 1.6, 3200); hiss(3200, 0.04, 0.26 * v, "bandpass", 1.6, 1800, 0.08); tone(900, 480, 0.05, 0.1 * v, "square", 0.08); }],
  boltback: [40, (v) => { tone(700, 520, 0.03, 0.08 * v, "square"); hiss(2000, 0.09, 0.22 * v, "bandpass", 1.6, 3200, 0.03); }],
  shellin: [40, (v) => { hiss(1500, 0.04, 0.2 * v, "bandpass", 1.6, 900); tone(340, 210, 0.05, 0.13 * v, "triangle"); }],
  pump: [40, (v) => { hiss(1300, 0.07, 0.34 * v, "bandpass", 1.2, 700); hiss(1900, 0.07, 0.36 * v, "bandpass", 1.2, 1000, 0.11); tone(220, 120, 0.06, 0.16 * v, "triangle", 0.11); }],
  twist: [40, (v) => { hiss(1700, 0.05, 0.24 * v, "bandpass", 1.4, 800); for (const w of [0.09, 0.17, 0.25]) tone(620, 420, 0.03, 0.08 * v, "square", w); }],
  light: [40, (v) => { tone(1800, 900, 0.03, 0.08 * v, "square"); hiss(500, 0.28, 0.4 * v, "lowpass", 0.8, 1400, 0.04); }],
  slide: [40, (v) => hiss(500, 0.28, 0.22 * v, "bandpass", 1.3, 1300)],
  empty: [250, (v) => tone(1300, 700, 0.03, 0.12 * v, "square")],
  nade: [100, (v) => { tone(500, 900, 0.12, 0.09 * v, "sine"); hiss(1500, 0.08, 0.1 * v); }],
  skill: [90, (v) => { [440, 660, 990].forEach((f, i) => tone(f, f * 1.03, 0.16, 0.12 * v, "triangle", i * 0.05)); hiss(2400, 0.25, 0.14 * v, "bandpass", 0.8, 600); }],
  bell: [900, () => { for (const k of [0, 0.32]) { tone(1180, 1170, 0.5, 0.11, "sine", k); tone(2960, 2940, 0.22, 0.035, "sine", k); } }],
  ready: [300, () => { tone(660, 660, 0.07, 0.06, "triangle"); tone(990, 990, 0.12, 0.06, "triangle", 0.07); }],
  jump: [90, (v) => tone(210, 430, 0.12, 0.1 * v, "sine")],
  lob: [120, (v) => { tone(150, 60, 0.18, 0.3 * v, "sine"); tone(900, 320, 1, 0.035 * v, "sine", 0.1); }],
  orb: [90, (v) => tone(620, 240, 0.16, 0.08 * v, "sine")],
  tink: [60, (v) => { tone(1900, 1500, 0.06, 0.07 * v, "triangle"); tone(2700, 2500, 0.09, 0.04 * v, "sine"); }],
  cook: [150, (v) => { hiss(4200, 0.5, 0.14 * v, "highpass"); tone(660, 880, 0.12, 0.07 * v, "triangle", 0.1); }],
  loot: [900, () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.24, 0.12, "triangle", i * 0.08))],
  roar: [700, (v) => { tone(130, 46, 1.2, 0.34 * v, "sawtooth"); tone(97, 38, 1.4, 0.3 * v, "square"); hiss(420, 1.1, 0.4 * v, "bandpass", 0.8, 110); }],
  turret: [70, (v) => { tone(720, 240, 0.06, 0.07 * v); hiss(3000, 0.04, 0.09 * v); }],
  zap: [120, (v) => { tone(1500, 120, 0.2, 0.09 * v, "sawtooth"); hiss(5000, 0.18, 0.18 * v, "highpass"); }],
  spit: [90, (v) => tone(420, 160, 0.12, 0.09 * v, "sine")],
  boom: [70, (v) => { hiss(900, 0.6, 0.75 * v, "lowpass", 0.5, 60); tone(120, 32, 0.5, 0.6 * v, "sine"); }],
  clank: [60, (v) => { tone(520 + Math.random() * 300, 300, 0.07, 0.06 * v); hiss(2600, 0.05, 0.1 * v); }],
  die: [50, (v) => { tone(640, 90, 0.16, 0.08 * v); hiss(1500, 0.14, 0.16 * v); }],
  dig: [90, (v) => hiss(480, 0.1, 0.35 * v, "lowpass", 1, 160)],
  hammer: [130, (v) => { tone(900, 520, 0.05, 0.07 * v, "triangle"); hiss(1200, 0.04, 0.13 * v); }],
  put: [60, (v) => tone(300, 480, 0.07, 0.1 * v, "triangle")],
  done: [80, (v) => { tone(520, 520, 0.08, 0.09 * v, "triangle"); tone(780, 780, 0.14, 0.09 * v, "triangle", 0.07); }],
  coin: [70, (v) => { tone(880, 880, 0.05, 0.05 * v, "triangle"); tone(1320, 1320, 0.09, 0.05 * v, "triangle", 0.05); }],
  hurt: [160, () => { tone(200, 80, 0.16, 0.22, "sawtooth"); }],
  no: [160, () => { tone(180, 150, 0.09, 0.1); tone(150, 120, 0.12, 0.1, "square", 0.1); }],
  ping: [120, (v) => { tone(1046, 1046, 0.09, 0.12 * v, "sine"); tone(1568, 1560, 0.22, 0.1 * v, "sine", 0.08); }],
  ui: [30, () => tone(620, 760, 0.05, 0.08, "triangle")],
  hatch: [120, (v) => { hiss(300, 0.25, 0.3 * v, "lowpass", 1, 900); tone(140, 260, 0.22, 0.12 * v, "triangle"); }],
  alarm: [900, (v) => { for (let k = 0; k < 3; k++) { tone(880, 860, 0.16, 0.16 * v, "square", k * 0.42); tone(587, 570, 0.2, 0.16 * v, "square", k * 0.42 + 0.18); } }],
  siren: [900, () => { for (let k = 0; k < 3; k++) { tone(330, 660, 0.55, 0.13, "sawtooth", k * 1.1); tone(660, 330, 0.55, 0.13, "sawtooth", k * 1.1 + 0.55); } }],
  clear: [900, () => [392, 494, 587, 784].forEach((f, i) => tone(f, f, 0.28, 0.12, "triangle", i * 0.12))],
  over: [900, () => { [392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.97, 0.6, 0.16, "sawtooth", i * 0.35)); hiss(400, 2, 0.6, "lowpass", 1, 50); }],
  say: [120, () => { tone(500, 700, 0.06, 0.08, "sine"); tone(700, 600, 0.08, 0.08, "sine", 0.07); }],
  tick: [400, () => tone(980, 980, 0.05, 0.1, "square")],
};
export function play(name, vol = 1) {
  if (!ac || muted.sound || vol < 0.04 || document.hidden) return;
  const [gap, f] = S[name], now = performance.now();
  if (now - (last[name] || 0) < gap) return;
  last[name] = now;
  if (!playClip(name, vol)) f(vol);
}
// One song plays the whole time. The file holds the loop plus a little of its own end before it and its own start after it,
// so the loop still joins up if a browser adds or trims a few milliseconds when decoding the MP3.
const MUSIC = { from: 0.5, len: 54.189, level: 0.5 };
let song;
async function loadMusic() {
  try {
    const res = await fetch(`${BASE}music/wave.mp3`);
    const s = ac.createBufferSource();
    s.buffer = await ac.decodeAudioData(await res.arrayBuffer());
    s.loop = true; s.loopStart = MUSIC.from; s.loopEnd = MUSIC.from + MUSIC.len;
    song = ac.createGain(); song.gain.value = 0;
    s.connect(song); song.connect(out); s.start(0, MUSIC.from);
    hush();
  } catch {}
}
// Quiet while muted or while the tab is in the background.
const hush = () => song?.gain.setTargetAtTime(document.hidden || muted.music ? 0 : MUSIC.level, ac.currentTime, 0.08);
document.addEventListener("visibilitychange", hush);
