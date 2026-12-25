// How each gun is reloaded. The server owns the clock: everybody's progress comes with the state, so the whole crew sees the same reload.
// Times run from 0 to 1 over the whole reload. The arms, the moving parts, the dropped magazines and the sounds all read the same ones.
// Points are on the gun ("g") or on the body ("b"). Parts are models in models.js.
import { WEAPONS, ARMORER } from "../defs.js";
import { GRIP } from "./grips.js";

const BELT = ["b", [-0.5, -4.5, -9.6]], POUCH = ["b", [-7, 3, -9.5]]; // where a hand finds a new magazine, and a new rocket
const ease = (k) => k * k * (3 - 2 * k);
const add = (a, b) => a.map((v, i) => v + b[i]);
function span(keys, t) {
  let i = 0; while (i < keys.length - 2 && t >= keys[i + 1][0]) i++;
  const [a, b] = [keys[i], keys[i + 1]];
  return [a[1], b[1], ease(Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0]))))];
}
const num = (keys, t) => { const [a, b, k] = span(keys, t); return a + (b - a) * k; };
const vec = (keys, t) => { const [a, b, k] = span(keys, t); return a.map((v, i) => v + (b[i] - v) * k); };

// Guns fed by something you swap: old one out, dropped, new one from the belt, in, then the slide, bolt or valve.
function swap({ part, seat, hold, pull, pose, home, rack, twist = 0, sounds = ["magout", "magin", "rack"] }) {
  const on = ["g", add(seat, hold)], off = ["g", add(add(seat, hold), pull)], left = [[0, ["g", home]], [0.13, on], [0.25, off], [0.4, BELT], [0.54, off], [0.63, on]];
  if (twist) left.push([0.8, on]);
  if (rack) left.push([0.74, ["g", rack.hand]], [0.82, ["g", add(rack.hand, [-rack.back, 0, 0])]], [0.87, ["g", rack.hand]]);
  left.push([0.98, ["g", home]]);
  return (n, empty) => ({
    beats: [[0.14, sounds[0]], [0.27, null, part], [0.62, sounds[1]], [rack ? 0.8 : 0.86, sounds[2]]],
    at(t) {
      const parts = [], held = (t >= 0.14 && t < 0.27) || (t >= 0.4 && t < 0.63);
      if (held) parts.push([part, "hand", hold]); else if (t < 0.14 || t >= 0.63) parts.push([part, seat, twist && t > 0.5 ? num([[0.63, -twist], [0.8, 0]], t) : 0]);
      // An empty gun waits with its slide or bolt back.
      if (rack) parts.push([rack.part, add(rack.at, [-num([[0, empty ? rack.back : 0], [0.74, empty ? rack.back : 0], [0.82, rack.back], [0.87, 0]], t), 0, 0]), 0]);
      return { gun: vec([[0, [0, 0, 0, 0, 0, 0]], [0.12, pose], [0.84, pose], [0.98, [0, 0, 0, 0, 0, 0]]], t), left: span(left, t), parts, cold: twist && t > 0.13 && t < 0.86 };
    },
  });
}
// gun poses: how far it moves, then its turn, roll (the magazine comes round to the left) and tilt.
const pistol = swap({ part: "pistolmag", seat: [2.2, -3.2, 0], hold: [-0.4, -4.2, 0], pull: [-1.5, -7, 0], pose: [3.5, 3.4, -1, 0, 1, 0.5], home: GRIP.pistol[2], rack: { part: "pistolslide", at: [7, 0.6, 0], hand: [4.6, 2.8, -0.6], back: 4 } });
const rifle = swap({ part: "riflemag", seat: [6, -3.4, 0], hold: [0, -3, 0], pull: [0.5, -7.5, 0], pose: [3, 3, 0, 0, 1.25, 0.35], home: GRIP.rifle[2], rack: { part: "riflebolt", at: [4.5, 1.5, 0], hand: [4.5, 1.6, -2.4], back: 4 } });
const smg = swap({ part: "smgmag", seat: [6.5, -3.4, 0], hold: [0, -3, 0], pull: [1.5, -8, 0], pose: [2.5, 3, 0, 0, 1.3, 0.25], home: GRIP.smg[2], rack: { part: "riflebolt", at: [5, 2, 0], hand: [5, 2.2, -2.4], back: 3.5 } });
const flamer = swap({ part: "flamermag", seat: [3, -4, 0], hold: [1.5, -3, 0], pull: [-2, -8.5, 0], pose: [3.5, 3, 0.5, 0, 1.2, 0.2], home: GRIP.flamer[2], twist: 2.4, sounds: ["magout", "twist", "light"] });

const nailer = swap({ part: "nailermag", seat: [7, -2.8, 0], hold: [-1.4, -4, 0], pull: [-2, -7.5, 0], pose: [3, 3, 0, 0, 1.2, 0.3], home: GRIP.nailer[2] });
const lmg = swap({ part: "lmgmag", seat: [7.2, -3, 0], hold: [0, -4.6, 0], pull: [1, -8, 0], pose: [2.5, 3.4, 0, 0, 1.1, 0.25], home: GRIP.lmg[2], rack: { part: "riflebolt", at: [4.4, 1.9, 0], hand: [4.4, 2.1, -2.6], back: 4 } });
const arc = swap({ part: "arcmag", seat: [6.8, -3.2, 0], hold: [0.6, -2.4, 0], pull: [-1, -8, 0], pose: [3, 3, 0.3, 0, 1.2, 0.2], home: GRIP.arc[2], twist: 2.4, sounds: ["magout", "twist", "charge"] });

// Rolled belly up, so the rounds show from above. They go in one at a time, as many as are missing, then the left hand
// works the pump, or gives the drum a last push. rest says where the fixed pieces are.
const singles = ({ round, port, hold, grip, pull, end, rest }) => (n) => {
  const d = 0.68 / n, from = 0.1, left = [[0, ["g", grip]]], beats = [];
  for (let i = 0; i < n; i++) { const s = from + i * d; left.push([s, BELT], [s + d * 0.45, ["g", add(port, [-1.5, -4.5, 0])]], [s + d * 0.7, ["g", add(port, hold)]]); beats.push([s + d * 0.66, "shellin"]); }
  left.push([0.84, ["g", grip]], [0.89, ["g", add(grip, pull)]], [0.94, ["g", grip]], [1, ["g", grip]]); beats.push([0.88, end]);
  const pose = [4.5, 3, 0.5, 0, 2, 0.2], ready = [0.5, 3, 0, 0, 0, 0.25];
  return { beats, at(t) {
    const i = Math.floor((t - from) / d), k = (t - from) / d - i, parts = rest(t, Math.max(0, Math.min(n, i + (k > 0.75 ? (k - 0.75) * 4 : 0))));
    if (i >= 0 && i < n && k < 0.7) parts.push([round, "hand", hold]);
    return { gun: vec([[0, [0, 0, 0, 0, 0, 0]], [0.09, pose], [0.78, pose], [0.84, ready], [0.94, ready], [1, [0, 0, 0, 0, 0, 0]]], t), left: span(left, t), parts };
  } };
};
const shotgun = singles({ round: "cartridge", port: [4.5, -3.4, 0], hold: [-1, -1.6, 0], grip: GRIP.shotgun[2], pull: [-4.5, 0, 0], end: "pump", rest: (t) => [["shotgunpump", add([12, -1.6, 0], [-num([[0, 0], [0.84, 0], [0.89, 4.5], [0.94, 0]], t), 0, 0]), 0]] });
// Its drum turns one place for each grenade.
const launcher = singles({ round: "nadeshell", port: [4.4, -4.4, 0], hold: [-1, -1.6, 0], grip: GRIP.launcher[2], pull: [-3, -1.5, 0], end: "rack", rest: (t, done) => [["launcherdrum", [6.7, -1.5, 0], (done * Math.PI) / 3]] });
// The drum swings out to the left, the empties drop, six new rounds go in together, and it snaps shut.
const revolver = () => {
  const seat = [5.8, 0.3, 0], out = [0, -1.4, -3.2], open = add(seat, out), hold = [-1.6, 0, 0], behind = add(open, [-5, 0, 0]), home = GRIP.revolver[2], pose = [3.5, 3.4, -1, 0, 0.7, 0.5], none = [0, 0, 0];
  return { beats: [[0.14, "boltback"], [0.27, null, "casings"], [0.6, "magin"], [0.67, null, "speedloader"], [0.81, "rack"]], at(t) {
    const parts = [["revolverdrum", add(seat, vec([[0, none], [0.1, none], [0.17, out], [0.74, out], [0.81, none]], t)), t < 0.6 ? 0 : num([[0.6, 0], [0.81, Math.PI / 3]], t)]];
    if (t >= 0.42 && t < 0.67) parts.push(["speedloader", "hand", hold]);
    return { gun: vec([[0, [0, 0, 0, 0, 0, 0]], [0.1, pose], [0.84, pose], [0.98, [0, 0, 0, 0, 0, 0]]], t), parts,
      left: span([[0, ["g", home]], [0.1, ["g", add(seat, [0, 0, -2.4])]], [0.17, ["g", add(open, [0, 0, -2])]], [0.27, ["g", add(open, [3, 0, -1])]], [0.42, BELT], [0.54, ["g", behind]], [0.61, ["g", add(open, [-3.4, 0, 0])]], [0.67, ["g", behind]], [0.74, ["g", add(open, [0, 0, -2.4])]], [0.81, ["g", add(seat, [0, 0, -2.4])]], [0.98, ["g", home]]], t) };
  } };
};
// The right hand draws the bolt back and holds it, the left presses a stack of long rounds in from above.
const sniper = () => {
  const knob = [1.5, 1.6, 2.6], back = [-3.5, 1.6, 2.6], [, grip, home] = GRIP.sniper, top = [1, 3.6, 0], pose = [1.5, 2.5, -1.5, 0.12, -0.2, 0.12];
  return { beats: [[0.17, "boltback"], [0.52, "magin"], [0.6, null, "clip"], [0.86, "rack"]], at(t) {
    const parts = [["sniperbolt", add(knob, [-num([[0, 0], [0.1, 0], [0.19, 5], [0.74, 5], [0.85, 0]], t), 0, -2.6]), 0]];
    if (t >= 0.3 && t < 0.53) parts.push(["rounds", "hand", [0, 2.4, 0]]); if (t >= 0.3 && t < 0.6) parts.push(["clip", "hand", [0, 2.4, 0]]);
    return { gun: vec([[0, [0, 0, 0, 0, 0, 0]], [0.1, pose], [0.86, pose], [1, [0, 0, 0, 0, 0, 0]]], t), parts,
      left: span([[0, ["g", home]], [0.17, ["g", home]], [0.3, BELT], [0.44, ["g", add(top, [0, 6, 0])]], [0.53, ["g", add(top, [0, 1.6, 0])]], [0.6, ["g", add(top, [0, 5, -4])]], [0.76, ["g", home]], [1, ["g", home]]], t),
      right: span([[0, ["g", grip]], [0.1, ["g", knob]], [0.19, ["g", back]], [0.74, ["g", back]], [0.85, ["g", knob]], [0.97, ["g", grip]]], t) };
  } };
};
// The tube swings round to the left so a new rocket can go in at the front.
const rocket = () => {
  const seat = [20, 2.4, 0], hold = [2.5, -0.6, 0], home = GRIP.rocket[2], pose = [-2, -1.5, -1.6, 0.95, 0, 0.12];
  return { beats: [[0.58, "slide"], [0.76, "rack"]], at(t) {
    const parts = t < 0.3 ? [] : t < 0.76 ? [["rocketmag", "hand", hold]] : [["rocketmag", seat, 0]];
    return { gun: vec([[0, [0, 0, 0, 0, 0, 0]], [0.18, pose], [0.8, pose], [0.97, [0, 0, 0, 0, 0, 0]]], t), parts, left: span([[0, ["g", home]], [0.06, ["g", home]], [0.28, POUCH], [0.54, ["g", add(add(seat, hold), [8, 0, 0])]], [0.76, ["g", add(seat, hold)]], [0.95, ["g", home]]], t) };
  } };
};
const DRILLS = { pistol, rifle, shotgun, smg, sniper, flamer, rocket, revolver, nailer, lmg, launcher, arc };
const made = {};
export const drill = (gun, n) => (made[gun + n] ||= DRILLS[gun](n, n >= WEAPONS[gun].mag));

// Only for R. After a last shot, wait for the server: it can miss a very quick click, and then there is no reload.
// Says your own reload has begun, a moment before the server's answer gets back.
export function expect(p, pool) { const w = WEAPONS[p.gun]; if (w.mag && !p.load && !p.rl && p.mag < w.mag && pool >= w.use) p.asked = performance.now(); }

// Keeps p.rl, the reload being shown, in step with the server, whose news comes ten times a second. It never runs backwards.
export function follow(p, now, dt, quick, pool) {
  const w = WEAPONS[p.gun];
  if (!w?.mag || p.down || (p.rl && (p.rl.gun !== p.gun || (p.load && p.load < p.rl.at - 0.4)))) p.rl = null;
  if (!w?.mag || p.down) { p.asked = 0; return; }
  if (p.load) p.asked = 0;
  const rate = (quick ? ARMORER.load : 1) / w.load;
  if (p.load || (p.asked && now - p.asked < 500)) {
    const r = (p.rl ||= { gun: p.gun, n: Math.max(1, Math.min(w.mag - p.mag, Math.floor(pool / w.use))), at: 0, was: 0, sure: false });
    r.was = r.at; r.at += rate * dt;
    if (p.load) {
      const real = p.load + ((now - p.at) / 1000) * rate; r.sure = true;
      if (real - r.at > 0.3) r.at = r.was = real; else r.at += (real - r.at) * Math.min(1, dt * 5);
    }
    r.at = Math.max(r.was, Math.min(0.99, r.at)); r.was = Math.min(r.was, r.at);
  } else if (p.rl) {
    // Loaded, early if an Armorer filled it: finish the move quickly. If the server never agreed, just stop.
    p.asked = 0; p.rl.was = p.rl.at; p.rl.at += dt * 6;
    if (!p.rl.sure || p.rl.was >= 1) p.rl = null; else p.rl.at = Math.min(1, p.rl.at);
  }
}
