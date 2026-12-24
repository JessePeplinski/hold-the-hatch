// Looking ahead: holding right click slides the view toward the cursor, further with a longer gun, and zooms a little.
import { T } from "../defs.js";
export const TILT = 1.02, FOV = 26; // how steeply the camera looks down, and how wide it sees, in degrees
export const SLOW = 0.7; // walking speed while looking
const F = (FOV * Math.PI) / 360, cot = (a) => 1 / Math.tan(a), per = Math.sin(TILT) / Math.tan(F);
// How much ground shows above and below the middle, for each unit of flat half height. The tilt shows more of the far side.
const ABOVE = (cot(TILT - F) - cot(TILT)) * per, BELOW = (cot(TILT) - cot(TILT + F)) * per;
const EDGE = 0.16; // you stay about this share of the screen away from its edges. The wave panel fades if you end up behind it
// How far this gun can look, in world units, and its zoom. reach is what a tower does to its range, and near is the usual zoom.
export function sight(gun, reach, h, near) {
  if (!gun.look) return { slide: 0, zoom: 1 };
  const slide = gun.look[0] * T * reach, range = gun.range * T * reach, half = h / near / 2;
  // Never so close that the end of its range is off the screen.
  const need = Math.max((range - slide) / BELOW, range / (ABOVE + BELOW - EDGE * 2));
  return { slide, zoom: Math.max(0.65, Math.min(gun.look[1], half / need)) };
}
// Keeps whoever is looking on the screen. x and y are how far the view has moved off them.
export function leash(x, y, w, h, zoom) {
  const sx = (w / zoom / 2) * (1 - EDGE * 2), H = h / zoom / 2, clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  return [clamp(x, -sx, sx), clamp(y, -H * (BELOW - EDGE * 2), H * (ABOVE - EDGE * 2))];
}
