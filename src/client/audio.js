// Most sound is synthesised. The big moments use short clips from public/sfx, with the synth version as a fallback.
// The game can live under a path such as /hold-the-hatch/, so sounds load from beside the script.
const BASE = new URL("./", import.meta.url).pathname;
let ac, out, noise, muted = false;
try { muted = localStorage.getItem("hatch-muted") === "1"; } catch {}
export const isMuted = () => muted;
export function setMuted(v) { muted = v; try { localStorage.setItem("hatch-muted", v ? "1" : "0"); } catch {} if (out) out.gain.setTargetAtTime(v ? 0 : 0.5, ac.currentTime, 0.02); }
export function wake() {
  if (ac) { if (ac.state === "suspended") ac.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ac = new AC();
  const comp = ac.createDynamicsCompressor();
  out = ac.createGain(); out.gain.value = muted ? 0 : 0.5;
  out.connect(comp); comp.connect(ac.destination);
  noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  hum();
  for (const name in CLIPS) load(name);
  loadMusic();
}
// name: [loudness, most copies at once]
const CLIPS = { shotgun: [0.55, 4], sniper: [0.35, 4], boom: [0.8, 5], roar: [0.7, 2], hatch: [0.35, 2], siren: [0.18, 1],
  shot: [0.4, 4], smg: [0.13, 2], pistol: [0.35, 4], flame: [0.1, 3], rocket: [0.25, 2], swing: [0.3, 3] };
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
function playClip(name, vol) {
  const c = clips[name];
  if (!c) return false;
  const s = ac.createBufferSource(), g = ac.createGain(), t = ac.currentTime;
  s.buffer = c.buf; s.playbackRate.value = name === "siren" ? 1 : 0.95 + Math.random() * 0.1;
  g.gain.value = c.level * vol; s.connect(g); g.connect(out);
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
  o.connect(g); g.connect(out); o.start(t); o.stop(t + len);
}
function hiss(freq, len, vol, type = "bandpass", q = 1, to = freq, when = 0) {
  const t = ac.currentTime + when, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
  s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random()); s.stop(t + len);
}
const S = {
  shot: [60, (v) => { hiss(1800, 0.09, 0.32 * v, "bandpass", 0.7, 500); tone(260, 70, 0.08, 0.22 * v, "triangle"); }],
  shotgun: [90, (v) => { hiss(1100, 0.22, 0.6 * v, "lowpass", 0.6, 160); tone(170, 42, 0.16, 0.4 * v, "triangle"); }],
  smg: [45, (v) => { hiss(2400, 0.05, 0.24 * v, "bandpass", 0.8, 900); tone(340, 120, 0.04, 0.14 * v, "triangle"); }],
  sniper: [120, (v) => { hiss(2600, 0.3, 0.5 * v, "bandpass", 0.5, 200); tone(520, 48, 0.24, 0.34 * v, "sawtooth"); }],
  flame: [80, (v) => hiss(700, 0.16, 0.26 * v, "lowpass", 0.6, 380)],
  rocket: [120, (v) => { hiss(500, 0.5, 0.45 * v, "bandpass", 0.6, 1800); tone(110, 60, 0.3, 0.25 * v, "sawtooth"); }],
  swing: [90, (v) => hiss(900, 0.14, 0.22 * v, "bandpass", 1.2, 2600)],
  pistol: [60, (v) => { hiss(2100, 0.07, 0.26 * v, "bandpass", 0.8, 700); tone(330, 90, 0.06, 0.18 * v, "triangle"); }],
  reload: [150, (v) => { hiss(2600, 0.05, 0.22 * v, "bandpass", 1.5, 1400); tone(420, 240, 0.05, 0.1 * v, "square", 0.02); hiss(1800, 0.06, 0.16 * v, "bandpass", 1.5, 900, 0.16); }],
  loaded: [150, (v) => { hiss(3200, 0.04, 0.26 * v, "bandpass", 1.6, 1800); tone(760, 380, 0.05, 0.12 * v, "square"); tone(1100, 700, 0.05, 0.1 * v, "square", 0.08); }],
  empty: [250, (v) => tone(1300, 700, 0.03, 0.12 * v, "square")],
  nade: [100, (v) => { tone(500, 900, 0.12, 0.09 * v, "sine"); hiss(1500, 0.08, 0.1 * v); }],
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
  ui: [30, () => tone(620, 760, 0.05, 0.08, "triangle")],
  hatch: [120, (v) => { hiss(300, 0.25, 0.3 * v, "lowpass", 1, 900); tone(140, 260, 0.22, 0.12 * v, "triangle"); }],
  siren: [900, () => { for (let k = 0; k < 3; k++) { tone(330, 660, 0.55, 0.13, "sawtooth", k * 1.1); tone(660, 330, 0.55, 0.13, "sawtooth", k * 1.1 + 0.55); } }],
  clear: [900, () => [392, 494, 587, 784].forEach((f, i) => tone(f, f, 0.28, 0.12, "triangle", i * 0.12))],
  over: [900, () => { [392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.97, 0.6, 0.16, "sawtooth", i * 0.35)); hiss(400, 2, 0.6, "lowpass", 1, 50); }],
  say: [120, () => { tone(500, 700, 0.06, 0.08, "sine"); tone(700, 600, 0.08, 0.08, "sine", 0.07); }],
  tick: [400, () => tone(980, 980, 0.05, 0.1, "square")],
};
export function play(name, vol = 1) {
  if (!ac || muted || vol < 0.04 || document.hidden) return;
  const [gap, f] = S[name], now = performance.now();
  if (now - (last[name] || 0) < gap) return;
  last[name] = now;
  if (!playClip(name, vol)) f(vol);
}
let drum, drone, mood = "calm";
export const setMood = (m) => { mood = m; score(); };
// The wave track. The file holds the loop plus a little of its own end before it and its own start after it,
// so the loop still joins up if a browser adds or trims a few milliseconds when decoding the MP3.
const MUSIC = { from: 0.5, len: 54.189, level: 0.3 };
let music, song;
async function loadMusic() {
  try {
    const res = await fetch(`${BASE}music/wave.mp3`);
    music = await ac.decodeAudioData(await res.arrayBuffer());
    score();
  } catch {} // The synth pulse plays instead.
}
// Starts, stops or hushes the wave track to match the mood.
function score() {
  if (!ac || !music) return;
  const t = ac.currentTime, fight = mood === "fight";
  if (fight && !song) {
    const s = ac.createBufferSource(), g = ac.createGain();
    s.buffer = music; s.loop = true; s.loopStart = MUSIC.from; s.loopEnd = MUSIC.from + MUSIC.len;
    g.gain.value = 0; s.connect(g); g.connect(out); s.start(t, MUSIC.from);
    song = { s, g };
  } else if (!fight && song) {
    song.g.gain.setTargetAtTime(0, t, 0.5); song.s.stop(t + 3); song = null;
  }
  song?.g.gain.setTargetAtTime(document.hidden ? 0 : MUSIC.level, t, 0.08);
  drone.gain.setTargetAtTime(song ? 0 : 0.045, t, 0.5);
}
document.addEventListener("visibilitychange", score);
function hum() {
  // A low bunker drone and a slow pulse. In waves the music takes over, or a quicker pulse until it has loaded.
  const g = drone = ac.createGain(); g.gain.value = 0.045; g.connect(out);
  for (const f of [55, 55.4, 82.5]) { const o = ac.createOscillator(); o.type = "triangle"; o.frequency.value = f; o.connect(g); o.start(); }
  let n = 0;
  const beat = () => {
    if (!muted && !document.hidden && mood !== "off" && !song) {
      const fight = mood === "fight", notes = fight ? [55, 55, 65.4, 55, 73.4, 65.4, 55, 49] : [110, 0, 164.8, 0, 146.8, 0, 130.8, 0];
      const f = notes[n++ % 8];
      if (fight) { tone(f * 2, f * 1.98, 0.16, 0.1, "sawtooth"); if (n % 2) tone(95, 38, 0.13, 0.3, "sine"); else hiss(6000, 0.03, 0.05, "highpass"); }
      else if (f) tone(f, f, 1.1, 0.045, "sine");
    }
    drum = setTimeout(beat, mood === "fight" ? 215 : 560);
  };
  clearTimeout(drum); beat();
}
