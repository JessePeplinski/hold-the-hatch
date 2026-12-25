// How every gun is held, and where its barrel ends. Holding, firing and reloading all read these, so they can't drift apart.
export const POSE = { up: 21.6, size: 1.12, lean: 0.1 }; // how a standing body is drawn: height, scale, and how far it leans when running
// Where each gun sits against the body, then the spots on it that the right and left hands hold. The left hand cups it from below.
export const GRIP = {
  pistol: [[8, 2, 1], [2.2, -3, 0.4], [3, -4.2, -1.8]],
  rifle: [[4.5, 1.8, 4], [2.2, -3.2, 0], [11, -2.7, -0.3]],
  shotgun: [[3.5, 1.8, 4], [3, -3.2, 0], [12, -3, -0.3]],
  smg: [[4.5, 1.8, 4], [1.6, -3.4, 0], [12.2, -4.2, -0.2]],
  sniper: [[4.5, 1.8, 4], [2, -3.2, 0], [12, -2.7, -0.3]],
  revolver: [[8, 2, 1], [1.4, -3.2, 0.4], [2.2, -4.4, -1.8]],
  nailer: [[5.5, 1.8, 4], [1.6, -3.2, 0], [10.7, -3.2, -0.3]],
  lmg: [[4.5, 1.4, 4], [2.2, -3.4, 0], [13.5, -3.4, -0.3]],
  launcher: [[4.5, 1.6, 4], [1.8, -3.4, 0], [12.4, -3.2, -0.3]],
  arc: [[4.5, 1.6, 4], [1.6, -3.4, 0], [11.6, -3.8, -0.3]],
  flamer: [[6, 1.4, 4], [-2, -3.4, 0], [11.5, -4, -0.3]],
  rocket: [[1, 5.6, 9], [5, -3.4, 0], [11, -1.4, -1.6]], // over the shoulder
};
// The middle of each barrel's open end, along and up.
export const TIP = { pistol: [15, 0.8], rifle: [24.5, 0.4], shotgun: [21.5, 0.6], smg: [19, 0.4], sniper: [34.5, 0.4], flamer: [20.5, 0], rocket: [20, 2.4], revolver: [16.6, 0.9], nailer: [16.9, 0.4], lmg: [28, 0.4], launcher: [18.8, 0.4], arc: [20.5, 0.4] };
// Where a point on somebody's gun is in the world: x, y and height. (x, y) is where they stand and `a` is where they aim.
export function onGun(p, k, x, y, a, along, up) {
  const [gx, gy, gz] = GRIP[k][0], lean = POSE.lean * Math.min(1, (p.moving || 0) / 60), f = gx + along, u = gy + up;
  const out = (f * Math.cos(lean) + u * Math.sin(lean)) * POSE.size, side = gz * POSE.size;
  return [x + Math.cos(a) * out - Math.sin(a) * side, y + Math.sin(a) * out + Math.cos(a) * side, (p.lift || 0) + POSE.up + (u * Math.cos(lean) - f * Math.sin(lean)) * POSE.size];
}
export const muzzleOf = (p, k, x, y, a) => onGun(p, k, x, y, a, ...TIP[k]);
