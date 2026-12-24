// Every model in the game, built from code. Models face +x, y is up, one tile is 32 units.
// A model has up to three meshes: m (matte), s (shiny metal) and g (glowing, feeds the bloom).
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const PI = Math.PI, H = PI / 2;
export const hash = (i, k = 0) => { let h = (i * 374761393 + k * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const e = new THREE.Euler(), q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), col = new THREE.Color();
function fin(g, x, y, z, color, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  if (g.index) g = g.toNonIndexed();
  for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
  g.applyMatrix4(m4.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
  col.set(color);
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  g.morphAttributes = {}; g.clearGroups();
  return g;
}
const box = (w, h, d, x, y, z, c, rx, ry, rz) => fin(Math.min(w, h, d) > 2.4 ? new RoundedBoxGeometry(w, h, d, 1, Math.min(1.6, Math.min(w, h, d) * 0.2)) : new THREE.BoxGeometry(w, h, d), x, y, z, c, rx, ry, rz);
const cyl = (r0, r1, h, x, y, z, c, seg = 14, rx, ry, rz) => fin(new THREE.CylinderGeometry(r0, r1, h, seg), x, y, z, c, rx, ry, rz);
const ball = (r, x, y, z, c, sx, sy, sz) => fin(new THREE.SphereGeometry(r, 16, 11), x, y, z, c, 0, 0, 0, sx, sy, sz);
const ring = (r, t, x, y, z, c, rx = H, ry, rz) => fin(new THREE.TorusGeometry(r, t, 7, 22), x, y, z, c, rx, ry, rz);
const gem = (r, x, y, z, c, sy = 1, ry = 0) => fin(new THREE.IcosahedronGeometry(r, 0), x, y, z, c, 0.4, ry, 0.2, 1, sy, 1);
// A lumpy version of any geometry, for rock and dirt.
function lumpy(g, amt, seed) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = Math.round(x * 7) * 31 + Math.round(y * 7) * 17 + Math.round(z * 7) * 101 + seed;
    p.setXYZ(i, x + (hash(k, 1) - 0.4) * amt * Math.sign(x || 1), y + (hash(k, 2) - 0.5) * amt * (y > 0 ? 1.3 : 0), z + (hash(k, 3) - 0.4) * amt * Math.sign(z || 1));
  }
  g = g.toNonIndexed(); g.computeVertexNormals();
  return g;
}
const each = (list, f) => list.flatMap(f);
const pm = [-1, 1], four = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
const spin = (n, f) => Array.from({ length: n }, (_, k) => f((k / n) * PI * 2, k)).flat();

// A solid drawn through rings, for bodies and clothes: [height, forward, half depth, half width]. Higher `sq` is boxier.
function loft(rings, c, sq = 2.4, x = 0, y = 0, z = 0, rx, ry, rz, n = 14) {
  const pos = [], idx = [], bow = (v) => Math.sign(v) * Math.abs(v) ** (2 / sq);
  for (const [h, f, d, w] of rings) for (let i = 0; i < n; i++) { const t = (i / n) * PI * 2; pos.push(f + d * bow(Math.cos(t)), h, w * bow(Math.sin(t))); }
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + ((i + 1) % n); idx.push(a, a + n, b, a + n, b + n, b); }
  const last = (rings.length - 1) * n, lo = pos.length / 3, hi = lo + 1; pos.push(rings[0][1], rings[0][0], 0, rings.at(-1)[1], rings.at(-1)[0], 0);
  for (let i = 0; i < n; i++) { const k = (i + 1) % n; idx.push(lo, i, k, hi, last + k, last + i); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return fin(g, x, y, z, c, rx, ry, rz);
}
// The same thing lying along x, for arms and legs. A positive `forward` is the underside.
const bone = (rings, c, sq = 2.2) => loft(rings, c, sq, 0, 0, 0, 0, 0, -H, 10);

// A flat thing cut to a side view and bevelled: tool heads, stocks, receivers. Points are [along, up], and it is `w` thick.
function cut(points, w, c, rx = 0) {
  const b = Math.min(0.28, w * 0.2), g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map((q) => new THREE.Vector2(...q))), { depth: w - b * 2, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1 });
  return fin(g.translate(0, 0, b - w / 2), 0, 0, 0, c, rx);
}
const flat = (points, w, c) => cut(points, w, c, H); // the same, lying down: points are [along, sideways]

// A hat brim with its sides rolled up.
function curled(g) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + Math.abs(p.getZ(i) / 5.6) ** 2.5 * 1.1 - Math.abs(p.getX(i) / 6.6) ** 3 * 0.6); g.computeVertexNormals(); return g; }

const steel = "#8d9da7", dark = "#3a444c", black = "#22272c", wood = "#b07a45", wood2 = "#7b5330", yellow = "#f2b91f", cream = "#efe6cf", red = "#e5483a", copper = "#d0823f";
const tool = "#545d63", worked = "#8e979c", iron = "#363b3e", blued = "#30363a", gunmetal = "#454d52", ash = "#7d6242", stain = "#5e422b"; // forged steel, steel worn bright, cast iron, gun steels, tool handles and gun stocks
const stripes = (w, y, z, d, h) => Array.from({ length: Math.round(w / 6) }, (_, k) => box(5.8, h, d, -w / 2 + 3 + k * 6, y, z, k % 2 ? "#2a2722" : yellow));

// A gun put together from its body and the pieces that come off it: [piece, along, up].
function whole(body, ...pieces) {
  const out = MODELS[body]();
  for (const [name, x, y] of pieces) for (const [k, list] of Object.entries(MODELS[name]())) (out[k] ||= []).push(...list.map((g) => g.translate(x, y, 0)));
  return out;
}
export const MODELS = {
  // ---------- buildings ----------
  wall: () => ({ m: [box(31.5, 19, 31.5, 0, 9.5, 0, wood2), ...[-12, -4, 4, 12].map((x, k) => box(7.3, 4, 32, x, 20.5 + (k % 2) * 0.8, 0, k % 2 ? "#a56f3c" : "#bd8650")), ...pm.map((s) => box(32.4, 3.5, 2.5, 0, 13, s * 15.6, "#8d6038")), ...pm.map((s) => box(2.5, 3.5, 32.4, s * 15.6, 6, 0, "#8d6038"))], s: four.map(([a, b]) => ball(1.5, a * 12, 23, b * 12, "#cfd6da")) }),
  steel: () => ({ s: [box(32, 24, 32, 0, 12, 0, "#6d7d88"), box(26, 3, 26, 0, 25, 0, "#a3b3bd"), ...four.map(([a, b]) => ball(1.9, a * 13.5, 24.5, b * 13.5, "#dbe4e8"))], m: [...pm.map((s) => box(32.6, 4, 1.5, 0, 18, s * 15.8, yellow)), ...pm.map((s) => box(1.5, 4, 32.6, s * 15.8, 18, 0, yellow))] }),
  blast: () => ({ m: [box(32.5, 29, 32.5, 0, 14.5, 0, "#4c545c"), box(27, 3, 27, 0, 30, 0, "#6a747d"), ...pm.flatMap((s) => [-10, 0, 10].map((x) => box(5.4, 5, 1.4, x, 21, s * 16.2, x ? yellow : "#22272c"))), ...pm.flatMap((s) => [-10, 0, 10].map((x) => box(1.4, 5, 5.4, s * 16.2, 21, x, x ? yellow : "#22272c")))], s: four.flatMap(([a, b]) => [box(7, 33, 7, a * 13.5, 16.5, b * 13.5, "#8b98a2"), ball(2, a * 13.5, 33.5, b * 13.5, "#ff8a3d")]) }),
  gate: () => ({ s: [...pm.map((s) => box(6, 27, 13, s * 13, 13.5, 0, steel)), box(32, 5, 8, 0, 27, 0, dark)], m: [...stripes(24, 27, 0, 9, 5.6), box(20, 1, 26, 0, 0.7, 0, "#4a545b")], g: [...pm.map((s) => ball(1.8, s * 13, 28.5, 5, "#9dff6a")), box(19, 0.6, 1.4, 0, 1.4, 0, "#7bdc4e")] }),
  tower: () => ({ m: [...four.map(([a, b]) => box(4.5, 46, 4.5, a * 13.5, 22, b * 13.5, wood2, b * 0.05, 0, -a * 0.05)), ...pm.flatMap((s) => [box(34, 2.6, 2.4, 0, 20, s * 14, wood, 0, 0, 0.7), box(34, 2.6, 2.4, 0, 20, s * 14, wood, 0, 0, -0.7)]), box(42, 3.5, 42, 0, 44, 0, wood2), ...[-16, -8, 0, 8, 16].map((z, k) => box(42, 1.6, 7.4, 0, 46, z, k % 2 ? "#a56f3c" : "#bd8650")), ...pm.map((s) => box(42, 7, 2.6, 0, 50, s * 20, "#6f7f68")), ...pm.map((s) => box(2.6, 7, 42, s * 20, 50, 0, "#6f7f68"))], g: four.map(([a, b]) => ball(1.8, a * 20, 55, b * 20, "#ffd98a")) }),
  tower2: () => ({ m: [...[-16, -8, 0, 8, 16].map((z, k) => box(42, 1.6, 7.4, 0, 46, z, k % 2 ? "#9a6a3a" : "#b07d48"))], s: [...four.map(([a, b]) => box(5, 46, 5, a * 13.5, 22, b * 13.5, "#6d7d88", b * 0.05, 0, -a * 0.05)), ...pm.flatMap((s) => [box(34, 2.8, 2.6, 0, 20, s * 14, "#8d9da7", 0, 0, 0.7), box(34, 2.8, 2.6, 0, 20, s * 14, "#8d9da7", 0, 0, -0.7)]), box(42, 3.5, 42, 0, 44, 0, "#4a5862"), ...pm.map((s) => box(43, 8, 3, 0, 50.5, s * 20, "#8fa3ad")), ...pm.map((s) => box(3, 8, 43, s * 20, 50.5, 0, "#8fa3ad")), ...four.map(([a, b]) => box(6, 9.5, 6, a * 20, 51, b * 20, "#6d7d88"))], g: four.map(([a, b]) => ball(2, a * 20, 56.5, b * 20, "#ffd98a")) }),
  tower3: () => ({ m: [...[-16, -8, 0, 8, 16].map((z, k) => box(42, 1.6, 7.4, 0, 46, z, k % 2 ? "#5b666f" : "#69757f")), ...pm.flatMap((s) => [-15, -5, 5, 15].map((x, k) => box(8, 3, 1, x, 51, s * 21.8, k % 2 ? "#22272c" : yellow))), ...pm.flatMap((s) => [-15, -5, 5, 15].map((x, k) => box(1, 3, 8, s * 21.8, 51, x, k % 2 ? "#22272c" : yellow)))], s: [...four.map(([a, b]) => box(7, 46, 7, a * 13.5, 22, b * 13.5, "#3f474f", b * 0.05, 0, -a * 0.05)), ...pm.flatMap((s) => [box(34, 2.8, 2.6, 0, 20, s * 14, "#f2b91f", 0, 0, 0.7), box(34, 2.8, 2.6, 0, 20, s * 14, "#f2b91f", 0, 0, -0.7)]), box(42, 3.5, 42, 0, 44, 0, "#2f363d"), ...pm.map((s) => box(43, 10, 3, 0, 51.5, s * 20, "#565f69")), ...pm.map((s) => box(3, 10, 43, s * 20, 51.5, 0, "#565f69")), ...four.map(([a, b]) => box(8, 13, 8, a * 20, 52, b * 20, "#8b98a2"))], g: four.map(([a, b]) => ball(2.8, a * 20, 58.5, b * 20, "#ffd98a")) }),
  rig: () => ({ s: [...four.map(([a, b]) => box(2.6, 27, 2.6, a * 17, 60, b * 17, dark)), box(37, 2.6, 6, 0, 73, 0, steel), box(6, 2.6, 37, 0, 73, 0, steel), cyl(12, 13, 3, 0, 74, 0, dark)] }),
  turret: () => ({ s: [cyl(13, 15, 6, 0, 3, 0, dark, 8), cyl(8, 10, 7, 0, 9, 0, steel), ...spin(4, (a) => ball(1.5, Math.cos(a) * 12, 6.5, Math.sin(a) * 12, "#cfd8dd"))] }),
  turret2: () => ({ s: [cyl(13.5, 15.5, 7, 0, 3.5, 0, "#2f5b70", 8), cyl(8.5, 11, 7, 0, 9.5, 0, steel), ...spin(4, (a) => ball(1.7, Math.cos(a) * 12, 7.5, Math.sin(a) * 12, "#cfd8dd"))] }),
  turret3: () => ({ s: [cyl(14.5, 16, 8, 0, 4, 0, "#7a2a20", 8), cyl(10, 13, 7, 0, 10, 0, dark), ring(12.5, 1.4, 0, 8.6, 0, yellow), ...spin(8, (a) => ball(1.5, Math.cos(a) * 13.6, 8, Math.sin(a) * 13.6, yellow))] }),
  gun: () => ({ s: [box(14, 9, 11, -1, 0, 0, "#8fa3ad"), cyl(2, 2.3, 18, 13, 0.5, 0, black, 10, 0, 0, H), cyl(3, 3, 4, 21, 0.5, 0, steel, 10, 0, 0, H), box(6, 6, 3.5, -4, 0, -7, dark), box(6, 6, 3.5, -4, 0, 7, dark)], g: [box(2, 2.5, 5, 6.2, 3.2, 0, "#7fe9ff")] }),
  gun3: () => ({ s: [box(21, 14, 19, -2, 1, 0, "#d8412f"), box(12, 3, 13, -3, 9, 0, yellow), ...four.map(([a, b]) => cyl(2, 2.4, 23, 17, 1 + a * 3.4, b * 5, black, 10, 0, 0, H)), ...pm.map((z) => box(4, 11.5, 6, 27, 1, z * 5, steel)), box(10, 10, 5, -5, 0, -12, dark), box(10, 10, 5, -5, 0, 12, dark)], g: [box(2, 3, 12, 8.8, 5, 0, "#ffd36a")] }),
  gun2: () => ({ s: [box(17, 11, 15, -1, 0, 0, "#4aa9cf"), ...pm.map((z) => cyl(2, 2.3, 21, 15, 0.5, z * 4, black, 10, 0, 0, H)), ...pm.map((z) => cyl(3, 3, 4, 25, 0.5, z * 4, steel, 10, 0, 0, H)), box(8, 8, 5, -4, 0, -10, dark), box(8, 8, 5, -4, 0, 10, dark)], g: [box(2, 2.5, 8, 7.8, 3.6, 0, "#7fe9ff")] }),
  tesla: () => ({ s: [cyl(11, 14, 5, 0, 2.5, 0, dark, 8), cyl(3, 5, 26, 0, 17, 0, black), ...[10, 18].map((y, k) => ring(8 - k * 1.6, 1.7, 0, y, 0, copper))], g: [ball(5, 0, 34, 0, "#9fefff")] }),
  tesla2: () => ({ s: [cyl(12, 15, 6, 0, 3, 0, dark, 8), cyl(4, 6, 26, 0, 17, 0, black), ...[8, 13, 18, 23].map((y, k) => ring(9.5 - k * 1.3, 2, 0, y, 0, copper)), ...spin(3, (a) => box(2, 14, 2, Math.cos(a) * 10, 11, Math.sin(a) * 10, steel))], g: [ball(6.5, 0, 34, 0, "#9fefff")] }),
  tesla3: () => ({ s: [cyl(14, 16, 7, 0, 3.5, 0, "#4a3570", 8), cyl(5, 7, 26, 0, 18, 0, black), ...[9, 14, 19, 24].map((y, k) => ring(11 - k * 1.3, 2.3, 0, y, 0, yellow)), ...four.map(([a, b]) => cyl(1.6, 2.2, 22, a * 11, 13, b * 11, steel, 8)), ring(12, 1.5, 0, 34, 0, copper)], g: [ball(8, 0, 35, 0, "#c9b0ff"), ...four.map(([a, b]) => ball(2.8, a * 11, 26, b * 11, "#9fefff"))] }),
  mine: () => ({ s: [cyl(8, 10.5, 4, 0, 2, 0, "#77764f"), ...spin(6, (a) => box(3, 2, 2, Math.cos(a) * 9.5, 2.6, Math.sin(a) * 9.5, black, 0, -a))], g: [ball(2.7, 0, 4.4, 0, "#ff4a36", 1, 0.8, 1)] }),
  garden: () => ({ m: [...pm.map((s) => box(31, 8, 3.4, 0, 4, s * 14, "#8d6038")), ...pm.map((s) => box(3.4, 8, 26, s * 14, 4, 0, "#7b5330")), box(26, 5, 26, 0, 2.7, 0, "#3a261a"), ...[-7, 0, 7].map((z) => cyl(2, 2, 25, 0, 5, z, "#4b3222", 7, 0, 0, H))] }),
  plant: () => ({ m: [cyl(0.7, 1, 13, 0, 6.5, 0, "#5b9a3a", 6), ...spin(5, (a, k) => fin(new THREE.SphereGeometry(4, 8, 6), Math.cos(a) * 4, 4 + k * 2, Math.sin(a) * 4, k % 2 ? "#7ecb4c" : "#94dd5e", 0, -a, 0.5, 1.1, 0.3, 0.65))] }),
  tomato: () => ({ m: [...spin(3, (a, k) => ball(2.6, Math.cos(a) * 3.4, 8 + k * 2, Math.sin(a) * 3.4, "#ff4b2e"))] }),
  gen: () => ({ m: [box(28, 15, 22, 0, 9, 0, "#e0a326"), box(30, 3, 24, 0, 2, 0, black), ...[-3, 0, 3].map((y) => box(1.4, 1.5, 15, 14.3, 10 + y, 0, "#5c3f0e"))], s: [cyl(8.5, 8.5, 5, -4, 18, 0, dark), cyl(2, 2, 13, 10, 20, -6, steel, 10), cyl(2.8, 2.8, 3, 10, 27, -6, black, 10)] }),
  // Tipped towards the camera, with four battery lights along the front of the base.
  solar: () => ({ m: [box(24, 5, 15, 0, 2.5, 3, "#3c464c"), box(26, 1.6, 17, 0, 0.8, 3, black)], s: [cyl(2, 2.6, 14, 0, 10, -1, steel, 10), box(31, 1.8, 25, 0, 17, -1, "#d3dbde", 0.5), ...[-1, 0, 1].flatMap((a) => pm.map((b) => box(9, 1, 10.6, a * 9.8, 18 - b * 2.8, -0.5 + b * 5, "#1d4f9c", 0.5)))] }),
  fan: () => ({ s: [...spin(4, (a) => box(8, 1, 2.6, Math.cos(a) * 3.8, 0, Math.sin(a) * 3.8, "#dfe5e8", 0.5, -a)), cyl(1.8, 1.8, 2, 0, 0, 0, black, 8)] }),
  lamp: () => ({ g: [ball(2.2, 0, 0, 0, "#ffffff")] }),
  stove: () => ({ m: [...spin(9, (a, k) => gem(4.3, Math.cos(a) * 11.5, 2.6, Math.sin(a) * 11.5, k % 2 ? "#8c867c" : "#736d64", 0.85, a)), ...spin(3, (a) => cyl(1.8, 1.8, 16, 0, 3.4, 0, "#5a3c25", 7, 0, a, H)), ...pm.map((s) => box(2, 20, 2, s * 12, 10, 0, wood2)), cyl(0.9, 0.9, 28, 0, 20, 0, "#5a3c25", 6, 0, 0, H)], s: [fin(new THREE.SphereGeometry(6.4, 14, 8, 0, PI * 2, PI * 0.3, PI * 0.7), 0, 13.5, 0, black), ring(6, 0.9, 0, 16, 0, steel)], g: [ball(5, 0, 2.6, 0, "#ff7a2a", 1, 0.45, 1)] }),
  press: () => ({ m: [box(28, 11, 20, 0, 5.5, 0, "#5e7350"), box(30, 2.6, 22, 0, 12, 0, wood), box(10, 7, 9, 8.5, 16.5, 4, "#4b5b40"), box(10.4, 1.4, 9.4, 8.5, 17, 4, yellow)], s: [...pm.map((a) => cyl(1.5, 1.5, 19, -6 + a * 6, 22, -3, steel, 8)), box(17, 4.5, 8, -6, 32, -3, dark), cyl(3, 3, 9, -6, 26, -3, steel, 10), box(9, 2.4, 7, -6, 14.5, -3, dark), cyl(1, 1, 15, 4, 36, -3, red, 8, 0, 0, -0.9), ...[0, 1, 2].flatMap((k) => [cyl(1.5, 1.5, 6, 5.5 + k * 3.2, 22, 4, "#e0b04a", 8), ball(1.5, 5.5 + k * 3.2, 25, 4, copper, 1, 1.5, 1)])], g: [ball(1.8, -12.5, 14.5, 7, "#ffcf6b")] }),
  medbay: () => ({ m: [box(28, 6, 21, 0, 5, 0, "#b9c3c4"), box(26, 3.4, 19, 0, 9, 0, "#f7f3e8"), box(6, 3, 14, -9, 11.4, 0, "#ffffff"), box(9, 0.8, 2.8, 5, 11, 0, red), box(2.8, 0.8, 9, 5, 11, 0, red)], s: [cyl(0.8, 0.8, 24, -13, 13, -9, steel, 6), ...four.map(([a, b]) => cyl(1.3, 1.3, 4, a * 11, 2, b * 8, dark, 8))], g: [ball(2.6, -13, 25, -9, "#8dffb0", 1, 1.4, 1)] }),
  shop: () => ({ m: [box(29, 3.4, 20, 0, 14, 0, wood), ...four.map(([a, b]) => box(3, 13, 3, a * 12, 6.5, b * 8, wood2)), box(28, 13, 2, 0, 22, -9, "#5e7350"), box(9, 5, 6, 8, 18, 4, red)], s: [box(10, 3, 5, -6, 20, 1, dark), box(5, 4, 4, -6, 17.4, 1, dark), box(1.6, 8, 1.6, -9, 23, -7.5, steel), box(1.6, 8, 1.6, -3, 23, -7.5, steel), box(6, 2, 2, 4, 25, -7.5, steel)], g: [box(20, 1.2, 1.2, 0, 29.5, -8.5, "#ffd98a")] }),
  ladder: () => ({ s: [ring(13.5, 2.6, 0, 2, 0, steel), ...pm.map((s) => box(1.8, 16, 1.8, -10, 7, s * 5, yellow)), ...[4, 9, 14].map((y) => box(1.6, 1.4, 10, -10, y, 0, yellow))], m: [cyl(12.6, 12.6, 0.6, 0, 0.7, 0, "#0a0807", 22), ...spin(6, (a) => box(4, 2, 3, Math.cos(a) * 16, 1, Math.sin(a) * 16, yellow, 0, -a))] }),
  breach: () => ({ m: [cyl(14, 14, 0.5, 0, 0.6, 0, "#050303", 20), ...spin(11, (a, k) => gem(3 + hash(k, 5) * 3.4, Math.cos(a) * 16, 2, Math.sin(a) * 16, k % 2 ? "#4a3424" : "#5f4430", 0.9, a))], g: [ring(12.5, 0.7, 0, 1, 0, "#ff4a36")] }),
  bunker: () => ({
    m: [cyl(51, 57, 16, 0, 8, 0, "#8a8474", 8, 0, PI / 8), cyl(45, 50, 8, 0, 20, 0, "#a8a18e", 8, 0, PI / 8), ...spin(8, (a, k) => (k % 2 ? [] : [box(15, 9, 4, Math.cos(a) * 51, 9, Math.sin(a) * 51, "#2b2a27", 0, H - a)])), ...spin(14, (a, k) => fin(new THREE.SphereGeometry(6, 9, 6), Math.cos(a + 0.2) * 55, 3.3, Math.sin(a + 0.2) * 55, k % 2 ? "#b8a67c" : "#a4926a", 0, -a, 0, 0.75, 0.62, 1.3)), ...spin(12, (a, k) => box(10, 1.4, 6, Math.cos(a) * 36, 24.4, Math.sin(a) * 36, k % 2 ? "#2a2722" : yellow, 0, -a))],
    s: [cyl(30, 32, 7, 0, 27, 0, dark, 26), fin(new THREE.SphereGeometry(28, 26, 10, 0, PI * 2, 0, H), 0, 29, 0, yellow, 0, 0, 0, 1, 0.42, 1), ...spin(8, (a) => ball(2, Math.cos(a) * 27, 31.5, Math.sin(a) * 27, "#dbe4e8")), cyl(1.1, 1.6, 40, -36, 40, -26, steel, 8)],
  }),
  wheel: () => ({ s: [ring(12, 2, 0, 0, 0, "#39444b"), ...spin(3, (a) => box(13, 2.6, 2.6, Math.cos(a) * 6.5, 0, Math.sin(a) * 6.5, "#39444b", 0, -a)), cyl(3.5, 4, 6, 0, -1, 0, steel)] }),
  dish: () => ({ s: [fin(new THREE.SphereGeometry(9, 16, 7, 0, PI * 2, 0, PI * 0.35), 2, -4, 0, cream, 0, 0, -1.1), box(7, 1, 1, 5, 2, 0, dark)], g: [ball(1.6, 9, 2.6, 0, "#ff5a4a")] }),
  reactor: () => ({ s: [cyl(46, 52, 14, 0, 7, 0, "#4c5d66", 8, 0, PI / 8), cyl(33, 40, 10, 0, 18, 0, "#6c808a", 24), ring(26, 4, 0, 24, 0, dark), ...spin(8, (a) => cyl(3, 3, 22, Math.cos(a) * 44, 11, Math.sin(a) * 44, copper, 10)), cyl(20, 24, 6, 0, 52, 0, dark, 20), ...spin(4, (a) => box(3.5, 30, 3.5, Math.cos(a + 0.8) * 22, 37, Math.sin(a + 0.8) * 22, steel, 0, -a))], m: [...stripes(18, 3, 53, 3, 5)] }),
  core: () => ({ g: [ball(13, 0, 0, 0, "#8dffe6")] }),
  coil: () => ({ s: [...spin(3, (a) => fin(new THREE.TorusGeometry(22, 2.4, 8, 12, 1.3), 0, 0, 0, "#c6d2d8", H, 0, a))] }),
  rubble: () => ({ m: Array.from({ length: 9 }, (_, k) => box(4 + hash(k, 1) * 10, 3, 3 + hash(k, 2) * 5, hash(k, 3) * 24 - 12, 1.6 + hash(k, 4) * 2.4, hash(k, 5) * 24 - 12, ["#5b4a3b", "#443a32", "#77675a"][k % 3], hash(k, 6) * 0.6, hash(k, 7) * 6, hash(k, 8) * 0.5)) }),
  frame: () => ({ g: [...pm.map((s) => box(30, 0.7, 1.1, 0, 0.8, s * 15, "#ffffff")), ...pm.map((s) => box(1.1, 0.7, 30, s * 15, 0.8, 0, "#ffffff"))] }),
  arrow: () => ({ g: [box(11, 0.8, 2.2, 18, 1.2, 0, "#ffffff"), box(7, 0.8, 2.2, 22, 1.2, 2.2, "#ffffff", 0, 0.75), box(7, 0.8, 2.2, 22, 1.2, -2.2, "#ffffff", 0, -0.75)] }),

  // ---------- the land ----------
  tree: () => ({ m: [cyl(2.4, 5, 30, 0, 14, 0, "#54412f", 7, 0.05, 0, 0.06), ...spin(6, (a, k) => cyl(0.6, 1.9, 17, Math.cos(a) * 6.5, 21 + (k % 3) * 5, Math.sin(a) * 6.5, "#604a36", 5, Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9)), ...spin(5, (a) => cyl(1, 2.4, 9, Math.cos(a) * 5, 1.4, Math.sin(a) * 5, "#463527", 5, Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2))] }),
  ruin: () => ({ m: [box(32, 24, 32, 0, 12, 0, "#9a8f7d"), box(32.6, 3, 32.6, 0, 8, 0, "#7d7365"), box(32.6, 3, 32.6, 0, 17, 0, "#857a6a"), box(15, 9, 32, -8.5, 28, 0, "#a89c88"), box(12, 5, 15, 9, 26, -8, "#948874"), gem(5, 13, 2.5, 17, "#7d7365", 0.8, 1), gem(3.4, -14, 2, 18, "#a89c88", 0.8, 2)], s: [cyl(0.9, 0.9, 12, 9, 28, 8, "#6b4a38", 6, 0.2, 0, 0.15), cyl(0.9, 0.9, 9, 4, 27, 11, "#6b4a38", 6, -0.15, 0, 0.1)] }),
  // The town. White parts take the building's colour. Walls are flat on top so a roof sits on them.
  wallblock: () => ({ m: [box(32, 34, 32, 0, 17, 0, "#ffffff"), box(32.8, 6, 32.8, 0, 3, 0, "#8d8577"), box(32.8, 2.4, 32.8, 0, 33, 0, "#d8d2c6")] }),
  window: () => ({ m: [box(32, 13, 32, 0, 6.5, 0, "#ffffff"), box(32, 7, 32, 0, 30.5, 0, "#ffffff"), ...pm.map((s) => box(6, 34, 32, s * 13, 17, 0, "#ffffff")), box(32.8, 6, 32.8, 0, 3, 0, "#8d8577"), box(32.8, 2.4, 32.8, 0, 33, 0, "#d8d2c6"), box(24, 2.4, 34.5, 0, 13, 0, "#e9e2d2"), box(23, 3, 1.6, 1, 20, 15.6, "#7b5836", 0, 0, 0.35)], s: [box(20, 14, 24, 0, 20, 0, "#24363f")] }),
  shelves: () => ({ m: [box(28, 30, 10, 0, 15, -9, "#7a5a3c"), ...[6, 15, 24].map((y) => box(27, 1.6, 14, 0, y, -5, "#a07a50")), ...Array.from({ length: 11 }, (_, k) => box(4.4, 5 + hash(k, 1) * 2, 5, -11 + (k % 4) * 7, 9.4 + Math.floor(k / 4) * 9, -3, ["#d8553f", "#8fbf4d", "#e6b93a", "#5f9fb0"][k % 4]))] }),
  locker: () => ({ s: [box(28, 32, 13, 0, 16, -8, "#4f6b4a"), ...pm.flatMap((s) => [box(12.4, 28, 1.6, s * 6.8, 16, -1, "#6a8a5f"), box(1.4, 4, 1.4, s * 2.4, 16, 0.4, yellow)])], m: [box(12, 6, 9, 5, 3, 8, "#5e6b3a"), box(12.4, 1.4, 9.4, 5, 5, 8, yellow)] }),
  cabinet: () => ({ m: [box(24, 28, 11, 0, 14, -9, "#f1eee6"), box(11, 3.4, 1.4, 0, 19, -3, "#e04b3f"), box(3.4, 11, 1.4, 0, 19, -3, "#e04b3f"), box(20, 1.2, 1.2, 0, 9, -3, "#b9c2c4")] }),
  chest: () => ({ s: [box(27, 17, 15, 0, 8.5, -3, "#c8452f"), ...[4, 9, 14].map((y) => box(24, 1.2, 1.4, 0, y, 5, "#d9dfe2")), box(28, 2, 16, 0, 17.6, -3, "#8f2f20")], m: [box(13, 1.8, 3, 2, 19.6, -2, "#8a5a33", 0, 0.5), box(4, 4, 7, -4, 20.4, 1, "#aeb8bd", 0, 0.5)] }),
  sofa: () => ({ m: [box(28, 8, 15, 0, 5, 2, "#7a4f56"), box(28, 16, 5, 0, 9, -8, "#8c5c64"), ...pm.map((s) => box(4, 12, 16, s * 13, 7, 1, "#8c5c64"))] }),
  table: () => ({ m: [cyl(12, 12, 2, 0, 13, 0, "#9b7348", 16), cyl(1.6, 4, 12, 0, 6, 0, "#5b4630", 8), box(7, 7, 7, 11, 3.5, 9, "#6d4f35", 0, 0.6), box(7, 7, 7, -11, 3.5, -8, "#6d4f35", 0, 0.2)] }),
  pump: () => ({ m: [box(30, 3, 22, 0, 1.5, 0, "#98917f"), box(15, 27, 11, 0, 16, 0, "#d9513c"), box(16, 6, 12, 0, 30, 0, "#b5aa90")], s: [box(10, 7, 11.8, 0, 22, 0, "#1f2b30"), box(2.4, 9, 3, 9, 16, 0, dark)] }),
  fence: () => ({ m: [...[-12, -4, 4, 12].map((x, k) => box(5.4, 19 + (k % 2) * 2, 2.4, x, 9.5, 0, "#c9bda4", 0, 0, k === 2 ? 0.12 : 0)), ...[6, 14].map((y) => box(32, 2.6, 2, 0, y, -2, "#a3967d"))] }),
  streetlamp: () => ({ s: [cyl(1.6, 2.6, 62, 0, 31, 0, "#4c585e", 8), cyl(4.5, 5.5, 5, 0, 2.5, 0, "#3c464b", 8), box(17, 2, 2.4, 7, 62, 0, "#4c585e"), box(9, 3, 6, 14, 61.5, 0, "#3c464b")] }),
  bulb: () => ({ g: [box(6.4, 1.4, 4.4, 0, -0.6, 0, "#ffe2a6")] }),
  watertower: () => ({ m: [cyl(25, 25, 26, 0, 73, 0, "#c9d2cf", 18), fin(new THREE.ConeGeometry(28, 13, 18), 0, 92, 0, "#a8523a"), cyl(25.4, 25.4, 5, 0, 68, 0, "#a8523a", 18)], s: [...pm.flatMap((a) => pm.map((b) => box(3.4, 62, 3.4, a * 12, 31, b * 12, "#59666c"))), ...pm.flatMap((a) => [box(26, 2, 2, 0, 24, a * 12, "#59666c", 0, 0, 0.5), box(2, 2, 26, a * 12, 24, 0, "#59666c", 0.5)]), cyl(27, 27, 2.4, 0, 60, 0, "#4c585e", 18), cyl(2.6, 2.6, 60, 0, 30, 0, "#6f7f86", 8)] }),
  boulder: () => ({ m: [fin(lumpy(new THREE.IcosahedronGeometry(16, 1), 3, 3), 0, 9, 0, "#847e74", 0, 0, 0, 1, 0.85, 0.95), fin(lumpy(new THREE.IcosahedronGeometry(7, 0), 2, 8), 12, 4, 9, "#6e685f")] }),
  wreck: () => ({ m: [box(44, 9, 21, 0, 8, 0, "#ffffff"), box(20, 9, 18, -3, 16, 0, "#e8e8e8"), ...four.map(([a, b]) => cyl(4.6, 4.6, 4, a * 13, 4.6, b * 10, "#1c1a18", 12, H)), box(3, 3, 19, 22.5, 6, 0, "#6d6a66")], s: [box(20.6, 5.5, 14, -3, 16.6, 0, "#1d2a30"), box(14, 5.5, 18.6, -3, 16.6, 0, "#1d2a30")] }),
  crate: () => ({ m: [box(26, 20, 24, 0, 10, 0, "#3f9a8c"), box(4, 20.8, 24.8, 0, 10, 0, cream), box(26.8, 4, 24.8, 0, 12, 0, cream)], g: [ball(2.4, 0, 22, 0, "#7dffe6")] }),
  cache: () => ({ s: [box(20, 11, 15, 0, 32, 0, "#3fa796"), box(21, 3, 16, 0, 38, 0, "#7fe0cf"), box(4, 4, 1.6, 0, 34, 8, yellow)] }),
  dirt: () => ({ m: [fin(lumpy(new THREE.BoxGeometry(32, 30, 32, 3, 2, 3), 3.4, 11), 0, 14, 0, "#ffffff")] }),
  ore: () => ({ s: Array.from({ length: 6 }, (_, k) => box(6 + hash(k, 1) * 6, 4, 4 + hash(k, 2) * 3, hash(k, 3) * 24 - 12, 30, hash(k, 4) * 24 - 12, ["#dd9a5e", "#aebdc4", "#c57f4b"][k % 3], hash(k, 5), hash(k, 6) * 6, hash(k, 7))).concat([box(8, 5, 3, 3, 16, 17, "#dd9a5e", 0, 0, 0.5), box(5, 4, 3, -9, 21, 17, "#aebdc4", 0, 0, 0.9)]) }),
  gold: () => ({ s: Array.from({ length: 7 }, (_, k) => gem(3.4 + hash(k, 1) * 2.6, hash(k, 3) * 24 - 12, 31, hash(k, 4) * 24 - 12, k % 2 ? "#ffcf3d" : "#ffe48a", 1.3, k)).concat([gem(4, -6, 18, 17, "#ffcf3d"), gem(3, 7, 14, 17, "#ffe48a")]), g: [gem(2, 2, 34, 1, "#ffb21f"), gem(1.6, -7, 33, 7, "#ffb21f")] }),
  tuft: () => ({ m: Array.from({ length: 6 }, (_, k) => fin(new THREE.ConeGeometry(1, 8 + hash(k, 1) * 5, 3), hash(k, 2) * 7 - 3.5, 4, hash(k, 3) * 7 - 3.5, k % 2 ? "#8c9150" : "#a29a58", hash(k, 4) - 0.5, 0, hash(k, 5) - 0.5)) }),
  pebble: () => ({ m: [gem(3, 0, 1, 0, "#ffffff", 0.7)] }),

  // ---------- people ----------
  // Clothes are white where they take a colour: the jacket takes the job's cloth, the vest and armband its colour.
  jacket: () => ({ m: [
    loft([[-8, 0.1, 4.1, 5.4], [-7.6, 0.1, 4.3, 5.6], [-4.6, 0.1, 3.6, 4.7], [-1, 0.3, 4, 5.3], [2.6, 0.3, 4.1, 5.9], [4.6, 0, 3.4, 5.6], [6, -0.3, 2.5, 3.6], [6.7, -0.3, 2.1, 2.3]], "#ffffff", 2.7),
    loft([[5.6, -0.4, 2.8, 3], [7.5, -0.7, 2.6, 2.6]], "#d2d2d2", 2.2), ...pm.map((s) => box(0.8, 2.4, 2.8, 4, -6.3, s * 2.9, "#d8d8d8"))] }),
  vest: () => ({ m: [
    loft([[-3.6, 0.1, 4.1, 5.1], [-1, 0.3, 4.6, 5.8], [2.6, 0.3, 4.7, 6.3], [4.7, 0, 3.9, 5.7], [5.9, -0.3, 3, 4]], "#ffffff", 2.7),
    loft([[-1.6, 0.25, 4.65, 5.85], [-0.4, 0.3, 4.8, 6]], "#fffbe8", 2.7), box(0.5, 8.4, 0.7, 4.75, 0.6, 0, "#6b6b6b"),
    ...pm.flatMap((s) => [box(1.3, 2.7, 2.7, 4.8, 2.5, s * 2.7, "#c9c9c9"), box(1.5, 0.8, 2.9, 4.9, 3.6, s * 2.7, "#a9a9a9")])] }),
  belt: () => ({ m: [loft([[-5.6, 0.1, 4, 5.1], [-4, 0.1, 3.9, 5]], "#33291f", 2.7), ...[[2.6, 4.7], [-1.6, 5.4], [2.4, -4.8]].map(([x, z]) => box(2.6, 3.2, 2, x, -5.4, z, "#54422f"))], s: [box(0.7, 1.8, 2.2, 4.1, -4.8, 0, "#9a8f78")] }),
  // What is on your back. White parts take your colour.
  bag: () => ({ m: [loft([[-5.6, -6.2, 2.4, 3.9], [-4.8, -6.3, 2.9, 4.5], [2, -6.2, 2.7, 4.4], [4.4, -5.8, 2, 3.9], [5, -5.6, 1.2, 3]], "#6b5a42", 3), loft([[1.4, -6.3, 3.1, 4.7], [3.6, -6, 2.7, 4.5], [5.3, -5.6, 1.5, 3.4]], "#594a36", 3), box(1.8, 4, 5.4, -9.3, -2.6, 0, "#5d4d38"), ...pm.flatMap((s) => [box(0.5, 5.4, 0.9, -9.2, 0.4, s * 2, "#2f2820"), box(2.6, 3.6, 1.6, -6.2, -2.8, s * 4.9, "#5d4d38")])] }),
  // Shoulder straps, worn with every pack.
  straps: () => ({ m: pm.flatMap((s) => [box(0.8, 7.6, 1.3, 4.9, 1.2, s * 4, "#40362a"), box(7.4, 0.8, 1.3, 0.2, 5.3, s * 4, "#40362a", 0, 0, 0.06)]) }),
  bedroll: () => ({ m: [cyl(2, 2, 10.4, -6.2, 6.6, 0, "#ffffff", 12, H), cyl(1.3, 1.3, 10.7, -6.2, 6.6, 0, "#b5b5b5", 10, H), ...pm.map((s) => cyl(2.15, 2.15, 0.8, -6.2, 6.6, s * 2.9, "#3a2f24", 12, H))] }),
  toolbox: () => ({ s: [box(4, 7.4, 8.8, -6.2, -1, 0, "#ffffff"), box(4.3, 1.8, 9.1, -6.2, 3.2, 0, "#c4c4c4"), ...pm.map((s) => box(0.6, 1.7, 1.2, -8.5, 2.2, s * 2.6, "#8b8b8b"))], m: [box(4.2, 0.5, 9, -6.2, 2.1, 0, "#4a4a4a"), box(1, 0.8, 5, -6.2, 5.2, 0, black), ...pm.map((s) => box(1, 1.3, 0.8, -6.2, 4.6, s * 2.3, black)), ...pm.map((s) => box(4.4, 7.6, 0.8, -6.2, -1, s * 3.4, "#6e6e6e"))] }),
  tank: () => ({ s: [loft([[-5.4, -6.7, 1.3, 1.3], [-4.6, -6.7, 2.5, 2.5], [2.6, -6.7, 2.5, 2.5], [3.7, -6.7, 1.7, 1.7], [4.1, -6.7, 0.7, 0.7]], "#ffffff", 2), cyl(0.6, 0.7, 1.4, -6.7, 4.6, 0, "#8d8468", 8), ring(1.2, 0.25, -6.7, 5.4, 0, "#6d6d6d")], m: [box(1, 9, 5.6, -4.4, -0.8, 0, "#3a342b"), ...[-3, 1.4].map((y) => cyl(2.65, 2.65, 0.8, -6.7, y, 0, "#2c2a28", 14))] }),
  // A tiny bear on a cord, clipped to the pack. Its scarf takes your colour.
  charm: () => ({ m: [box(0.3, 2, 0.3, -9.6, 0.6, 3.4, "#2f2820"), ball(1.15, -9.9, -2.5, 3.4, "#8a6240", 0.9, 1.15, 1), ball(1, -10, -0.7, 3.4, "#94704b"), ball(0.45, -10.9, -0.9, 3.4, "#c9a987"), ...pm.flatMap((s) => [ball(0.42, -9.9, 0.2, 3.4 + s * 0.75, "#8a6240"), ball(0.5, -10.2, -2.1, 3.4 + s * 1.1, "#8a6240", 1, 1.4, 1), ball(0.55, -10.4, -3.5, 3.4 + s * 0.65, "#8a6240")])] }),
  scarf: () => ({ m: [cyl(0.95, 1.05, 0.55, -9.95, -1.5, 3.4, "#ffffff", 10), loft([[4.7, -5.9, 2.3, 4.2], [5.7, -5.5, 1.5, 3.4]], "#ffffff", 3)] }),
  // Skin, with eyes, brows and a mouth set into it. The middle is level with the bridge of the nose.
  head: () => ({ m: [
    loft([[-6.4, -0.9, 1.7, 1.8], [-2.4, -0.9, 1.8, 1.8]], "#dedede", 2),
    loft([[-4, 1.7, 0.9, 1], [-3.3, 1.1, 2, 2], [-1.8, 0.4, 2.9, 2.6], [0, 0, 3.2, 2.8], [1.8, -0.2, 3.3, 2.9], [3.2, -0.4, 2.6, 2.4], [4, -0.5, 1.2, 1.2]], "#ffffff", 2.3, 0, 0, 0, 0, 0, 0, 16),
    fin(new THREE.ConeGeometry(0.75, 1.9, 4), 3.35, -0.7, 0, "#f0f0f0", 0, 0, 0.12), box(0.6, 0.5, 3.9, 2.95, 0.6, 0, "#e2e2e2"), box(0.3, 0.35, 1.7, 3.05, -2.35, 0, "#8d6a62"),
    ...pm.flatMap((s) => [ball(0.8, -0.3, -0.2, s * 2.9, "#ececec", 0.8, 1.2, 0.5), box(0.4, 0.55, 0.85, 3.05, 0, s * 1.25, "#1b1512"), box(0.4, 0.35, 1.3, 3.2, 0.75, s * 1.25, "#4d3b30")])] }),
  helmet: () => ({ m: [loft([[0, -0.2, 4, 3.6], [1.6, -0.3, 4, 3.55], [3.3, -0.5, 3.1, 2.8], [4.4, -0.6, 1.3, 1.2]], "#ffffff", 2.2), loft([[-0.1, 0.2, 4.9, 4.2], [0.4, 0.1, 4.6, 4]], "#d0d0d0", 2.2), box(5.4, 0.7, 1.2, -0.5, 4.2, 0, "#e4e4e4"), loft([[0.6, -0.2, 4.1, 3.7], [1.2, -0.2, 4.1, 3.7]], "#3a332a", 2.2)], s: [cyl(1, 1.1, 1.1, 4, 2.2, 0, dark, 10, 0, 0, H)], g: [ball(0.8, 4.5, 2.2, 0, "#fff0b8", 0.5, 1, 1)] }),
  // Hats sit a little above the middle of the head. White parts take your colour.
  beanie: () => ({ m: [loft([[1.2, -0.4, 3.6, 3.25], [2.8, -0.6, 3.2, 2.9], [4.2, -0.9, 2.1, 1.9], [4.8, -1.1, 0.9, 0.8]], "#ffffff", 2.1), loft([[-0.2, -0.3, 3.75, 3.4], [0.1, -0.3, 3.95, 3.6], [1.3, -0.35, 3.9, 3.55], [1.6, -0.4, 3.6, 3.3]], "#cfcfcf", 2.1)] }),
  cap: () => ({ m: [loft([[0.4, -0.3, 3.7, 3.3], [1.8, -0.3, 3.7, 3.3], [3.4, -0.5, 3, 2.7], [4.4, -0.6, 1.4, 1.3]], "#ffffff", 2.2), loft([[0.3, 3.2, 3.1, 2.7], [0.75, 3, 3.1, 2.8]], "#b4b4b4", 2.4, 0, 0, 0, 0, 0, -0.1), loft([[0.35, -0.3, 3.8, 3.4], [1, -0.3, 3.8, 3.4]], "#8f8f8f", 2.2), ball(0.4, -0.6, 4.5, 0, "#b4b4b4")] }),
  cowboy: () => ({ m: [curled(loft([[0, 0, 6.6, 5.6], [0.45, 0, 6.6, 5.6]], "#e2e2e2", 2, 0, 0, 0, 0, 0, 0, 24)), loft([[0.2, -0.2, 3.7, 3.3], [2.4, -0.3, 3.5, 2.9], [4.2, -0.4, 3.1, 1.9], [4.7, -0.7, 2.3, 0.9]], "#ffffff", 2.2), loft([[0.4, -0.2, 3.8, 3.4], [1.3, -0.22, 3.75, 3.3]], "#3a2a1e", 2.2)] }),
  weld: () => ({ s: [loft([[-5, 2, 1.7, 2.1], [-3.4, 1.7, 2.6, 3], [0, 1.4, 3.2, 3.4], [2.2, 1, 3.1, 3.3], [3.2, 0.6, 2.5, 2.8]], "#ffffff", 3.4), box(0.5, 2.3, 4.6, 4.55, 0, 0, "#3a3d40"), ...pm.map((s) => cyl(0.8, 0.8, 0.6, 0, 0.6, s * 3.5, "#6b6b6b", 10, H))], m: [loft([[0.4, -0.7, 3.2, 3.2], [2.6, -0.8, 2.9, 2.8], [4, -0.8, 1.5, 1.5]], "#4a4038", 2.2)], g: [box(0.3, 1.2, 3.6, 4.72, 0, 0, "#24503f")] }),
  army: () => ({ m: [loft([[0, -0.2, 3.9, 3.7], [0.5, -0.25, 3.95, 3.7], [2.4, -0.5, 3.5, 3.3], [4, -0.7, 2.2, 2], [4.5, -0.8, 0.9, 0.8]], "#ffffff", 2.2), loft([[-2, -2, 2.2, 3.75], [0.3, -1.2, 2.9, 3.75]], "#efefef", 2.5), box(1.4, 0.4, 5, 3.6, 0.2, 0, "#dcdcdc", 0, 0, -0.2), loft([[0.7, -0.25, 4.02, 3.78], [1.4, -0.33, 3.92, 3.68]], "#5a5343", 2.2), ...pm.map((s) => box(0.6, 3.6, 0.35, 0.9, -2.6, s * 2.75, "#3a332a", s * 0.12))] }),
  // Hair and faces are placed on the middle of the head.
  hair: () => ({ m: [loft([[-2.4, -2.1, 1.4, 2.2], [-0.6, -1.4, 2.3, 2.9], [1.4, -0.6, 3.2, 3.15], [2.6, -0.4, 3.6, 3.05], [3.9, -0.5, 2.8, 2.5], [4.7, -0.7, 1.4, 1.3]], "#ffffff", 2.3), ...[-1.7, 0, 1.7].map((z, k) => box(1.6, 1.1, 1.7, 2.3, 3.2 + (k % 2) * 0.3, z, "#ededed", 0, 0, -0.5))] }),
  fringe: () => ({ m: [loft([[-2.4, -2.1, 1.4, 2.2], [-0.6, -1.4, 2.3, 2.9], [1.2, -0.8, 2.9, 3.1]], "#ffffff", 2.3)] }),
  beard: () => ({ m: [loft([[-5, 1.9, 0.9, 1.1], [-4, 1.5, 1.7, 2], [-2.7, 1, 2.35, 2.6], [-1.6, 0.4, 2.6, 2.75], [-0.6, -0.2, 1.6, 2.85]], "#ffffff", 2.3), box(0.6, 0.6, 2.3, 3.4, -1.75, 0, "#ffffff"), box(0.3, 0.3, 1.2, 3.35, -2.35, 0, "#6d4a44")] }),
  glasses: () => ({ s: [...pm.map((s) => ring(0.92, 0.17, 3.42, -0.05, s * 1.25, "#1b1e22", 0, H)), box(0.25, 0.25, 0.7, 3.45, 0.1, 0, "#1b1e22"), ...pm.map((s) => box(3.6, 0.28, 0.25, 1.6, 0.15, s * 2.75, "#1b1e22", 0, s * 0.12))] }),
  bandana: () => ({ m: [loft([[-5.6, 2, 0.8, 0.9], [-4.4, 1.6, 1.9, 2], [-2.6, 0.8, 2.85, 2.85], [-0.9, 0.3, 3.35, 3.05]], "#ffffff", 2.2), ball(0.7, -3.2, -1.4, 0, "#dddddd"), ...pm.map((s) => box(0.4, 2.2, 1, -3.4, -2.7, s * 0.7, "#e6e6e6", s * 0.3))] }),
  // What each job holds on the title screen.
  wrench: () => ({ s: [flat([[1, -0.75], [10.4, -0.6], [11.5, -2], [13.4, -2.6], [15.4, -2.2], [16.2, -1.3], [13.8, -1], [13, 0], [13.8, 1], [16.2, 1.3], [15.4, 2.2], [13.4, 2.6], [11.5, 2], [10.4, 0.6], [1, 0.75]], 1.2, worked), ring(1.2, 0.45, 0, 0, 0, worked), box(6, 0.2, 0.5, 7.6, 0.6, 0, "#5b646a")], m: [bone([[0.8, 0, 0.85, 1], [5, 0, 0.8, 0.95]], "#6b3328", 3)] }),
  pan: () => ({ m: [cyl(4.1, 4.1, 0.3, 12, 0.35, 0, "#5f3324", 18), ...spin(5, (a, k) => box(1.3, 0.7, 1.1, 12 + Math.cos(a + 0.4) * 2.2, 0.6, Math.sin(a + 0.4) * 2.2, k % 2 ? "#8a4a30" : "#a0793f", 0, a))], s: [loft([[-0.9, 12, 3.8, 3.8], [0.7, 12, 4.7, 4.7]], iron, 2, 0, 0, 0, 0, 0, 0, 20), ring(4.6, 0.28, 12, 0.7, 0, "#4c5256"), bone([[-1.6, -0.1, 0.45, 1], [-0.6, -0.1, 0.5, 1.15], [4, -0.2, 0.45, 0.8], [7.8, -0.3, 0.5, 1]], iron, 3)] }),
  basket: () => ({ m: [loft([[-3, 0, 4.7, 4.9], [0, 0, 5.4, 5.7], [3, 0, 5.9, 6.2]], "#80643f", 2.4, 0, 0, 0, 0, 0, 0, 18), ...[-2.2, -0.4, 1.4].map((y) => loft([[y, 0, 5 + (y + 3) * 0.19, 5.25 + (y + 3) * 0.2], [y + 0.7, 0, 5.15 + (y + 3) * 0.19, 5.4 + (y + 3) * 0.2]], "#69502f", 2.4, 0, 0, 0, 0, 0, 0, 18)), loft([[2.6, 0, 6.2, 6.5], [3.5, 0, 6.2, 6.5]], "#59442a", 2.4, 0, 0, 0, 0, 0, 0, 18),
    ...spin(7, (a, k) => ball(1.75, Math.cos(a) * 3.7, 3.8, Math.sin(a) * 3.9, ["#a5382a", "#8d6b43", "#b04a30"][k % 3], 1, 0.9, 1)), ...spin(3, (a, k) => ball(1.8, Math.cos(a) * 1.5, 5, Math.sin(a) * 1.5, k ? "#a5382a" : "#94724a", 1, 0.9, 1)), ...spin(4, (a) => ball(1.5, Math.cos(a + 0.6) * 2.7, 5, Math.sin(a + 0.6) * 2.8, "#56733a", 1.2, 0.3, 0.7))] }),
  step: () => ({ m: [box(28, 5, 26, 0, -2.5, 0, "#a39c8c"), box(27.9, 0.5, 2.4, 0, 0.05, 11.4, "#e9b824")] }),
  // Limbs lie along x from their joint: the upper arm is 6.6 long, the forearm 6.2, the thigh 6.3 and the shin 6.2. See BONES in render.js.
  upperarm: () => ({ m: [bone([[-1.9, 0, 1.2, 1.2], [-1, 0, 2.1, 2.1], [0.6, 0, 2.35, 2.3], [3.6, 0, 1.95, 1.9], [6.9, 0, 1.6, 1.6]], "#ffffff")] }),
  armband: () => ({ m: [bone([[2.4, 0, 2.3, 2.25], [4.4, 0, 2.1, 2.05]], "#ffffff")] }),
  forearm: () => ({ m: [bone([[-1.2, 0, 1.2, 1.2], [0, 0, 1.75, 1.7], [2, 0, 1.75, 1.7], [4.4, 0, 1.35, 1.35]], "#ffffff"), bone([[3.7, 0, 1.65, 1.65], [5, 0, 1.6, 1.6]], "#c9c9c9")] }),
  thigh: () => ({ m: [bone([[-1.6, 0, 2, 2], [0, 0, 2.6, 2.5], [2.6, 0, 2.35, 2.25], [6.6, 0, 1.75, 1.75]], "#ffffff"), box(3, 2.8, 0.7, 2.6, 0, 2.3, "#dcdcdc"), box(3, 2.8, 0.7, 2.6, 0, -2.3, "#dcdcdc")] }),
  shin: () => ({ m: [bone([[-1.2, 0, 1.2, 1.3], [0, 0, 1.85, 1.8], [2, 0.35, 1.85, 1.75], [5, 0, 1.55, 1.5]], "#ffffff"), bone([[-1.3, -1.1, 1, 1.2], [0.2, -1.2, 1.35, 1.6], [1.6, -0.9, 1, 1.2]], "#35322d", 3)] }),
  // Its middle is the ankle, 1.9 above the ground.
  boot: () => ({ m: [loft([[-1.4, 1, 3.3, 1.75], [-0.5, 0.9, 3.1, 1.7], [0.5, 0.1, 2.1, 1.65], [2.8, -0.2, 1.8, 1.7]], "#4b3828", 2.6), loft([[-1.9, 1, 3.5, 1.9], [-1.2, 1, 3.5, 1.9]], "#1c1814", 2.6), loft([[2.3, -0.2, 2, 1.9], [3.1, -0.2, 2, 1.9]], "#6a5038", 2.4)] }),
  // The hand is a closed glove around whatever runs along x through its middle.
  hand: () => ({ m: [box(3.5, 3.5, 3.6, 0, 0, 0, "#594636"), ...[-1.15, 0, 1.15].map((x) => box(0.9, 2.9, 4.1, x, -0.1, 0, "#6b5642")), box(2.6, 1.1, 1.5, 0.5, 1.9, 0, "#6b5642")] }),
  // Each gun comes in the pieces a reload moves (see reload.js). The whole gun is its body with those pieces in place.
  riflebody: () => ({ s: [cut([[0, -1.6], [0, 1], [0.8, 1.6], [8.6, 1.6], [9.2, 1], [9.2, -1.4]], 2.1, blued), cyl(0.5, 0.5, 14, 16, 0.4, 0, gunmetal, 9, 0, 0, H), cyl(0.85, 0.85, 2.4, 23.3, 0.4, 0, blued, 9, 0, 0, H), cut([[19.2, 0.5], [19.7, 3], [20.3, 3], [21, 0.5]], 0.6, blued), box(1.4, 0.8, 1.1, 1.6, 2, 0, blued), box(3, 0.9, 0.3, 5.6, 0.5, 1.1, gunmetal), ring(1.05, 0.2, 4.4, -2.1, 0, blued, 0)], m: [cut([[-5.4, -3.6], [-5.6, 0.8], [-4.8, 1], [0.2, 0.9], [0.2, -1.3], [-1.6, -1.5]], 1.9, stain), cut([[9, -1.7], [9, 1.3], [16.4, 1], [16.4, -1]], 2.3, stain), box(5, 0.4, 2.5, 12.8, 0, 0, "#3d2c1f"), cut([[1.5, -1.2], [3.7, -1.2], [2.8, -5.2], [0.8, -5.2]], 1.7, "#2f2a26")] }),
  riflemag: () => ({ s: [cut([[-1.4, 2.2], [1.4, 2.2], [1.6, -0.6], [2.6, -4], [0.1, -4.6], [-1, -1.2]], 1.5, "#4a5257"), cut([[2.7, -3.8], [2.4, -4.6], [-0.1, -5], [0, -4.3]], 1.8, "#33393d")] }),
  riflebolt: () => ({ s: [box(2.6, 0.8, 1.2, 0, 0, 0, worked), cyl(0.4, 0.5, 2.2, 0.4, 0, -1.6, worked, 8, H)] }),
  rifle: () => whole("riflebody", ["riflemag", 6, -3.4], ["riflebolt", 4.5, 1.5]),
  shotgunbody: () => ({ s: [cut([[-0.4, -1.6], [-0.4, 1.1], [0.6, 1.7], [8, 1.7], [8.6, 1.3], [8.6, -1.7]], 2.3, blued), cyl(0.95, 0.95, 13.4, 14.8, 0.6, 0, gunmetal, 10, 0, 0, H), cyl(0.75, 0.75, 10.4, 13.6, -1.2, 0, blued, 9, 0, 0, H), box(0.8, 2.9, 1.5, 18.4, -0.4, 0, blued), ball(0.35, 20.8, 1.8, 0, "#b59a55"), box(3, 1.1, 0.3, 5, 0.7, 1.2, worked), ring(1.05, 0.2, 5.2, -2.1, 0, blued, 0)], m: [cut([[-5.4, -3.6], [-5.6, 0.8], [-4.8, 1], [0.2, 0.9], [0.2, -1.3], [-1.6, -1.5]], 1.9, stain), cut([[2.3, -1.2], [4.5, -1.2], [3.6, -5.2], [1.6, -5.2]], 1.7, stain)] }),
  shotgunpump: () => ({ m: [bone([[-3, 0, 1.3, 1.5], [-2.6, 0, 1.6, 1.75], [2.6, 0, 1.6, 1.75], [3, 0, 1.3, 1.5]], stain, 3), ...[-1.8, -0.6, 0.6, 1.8].map((x) => box(0.4, 3.3, 3.7, x, 0, 0, "#3d2c1f"))] }),
  cartridge: () => ({ m: [cyl(1.3, 1.3, 4.2, 1, 0, 0, "#94342a", 10, 0, 0, H)], s: [cyl(1.4, 1.4, 1.6, -1.8, 0, 0, "#a5813f", 10, 0, 0, H)] }),
  shotgun: () => whole("shotgunbody", ["shotgunpump", 12, -1.6]),
  smgbody: () => ({ s: [cut([[0.4, -1.6], [0.4, 1.3], [1.2, 1.9], [12.4, 1.9], [13, 1.2], [13, -1.2], [9, -1.7]], 2.5, blued), cyl(1.05, 1.05, 4.4, 14.8, 0.4, 0, gunmetal, 10, 0, 0, H), ...[13.6, 14.8, 16].map((x) => cyl(1.15, 1.15, 0.4, x, 0.4, 0, blued, 10, 0, 0, H)), cyl(0.6, 0.6, 3, 17.5, 0.4, 0, gunmetal, 9, 0, 0, H), box(0.5, 1.2, 0.4, 12, 2.4, 0, blued), box(5, 0.5, 0.5, -2, 0.8, 0, gunmetal), box(4.6, 0.5, 0.5, -2, -1.2, 0, gunmetal, 0, 0, 0.2), box(0.6, 4, 1.6, -4.4, -0.6, 0, gunmetal), ring(1.05, 0.2, 4, -2.1, 0, blued, 0)], m: [cut([[0.9, -1.2], [3.1, -1.2], [2.2, -5.2], [0.2, -5.2]], 1.7, "#2f2a26"), cut([[11.2, -1.2], [13.2, -1.2], [12.9, -5.4], [11.6, -5.4]], 1.6, "#2f2a26")] }),
  smgmag: () => ({ s: [cyl(3.4, 3.4, 2.1, 0, 0, 0, "#41494e", 18, H), cyl(2.6, 2.6, 2.4, 0, 0, 0, "#353c40", 18, H), cyl(0.8, 0.8, 2.7, 0, 0, 0, worked, 8, H), box(1.8, 2, 1.7, 0, 2.8, 0, "#41494e")] }),
  smg: () => whole("smgbody", ["smgmag", 6.5, -3.4], ["riflebolt", 5, 2]),
  sniperbody: () => ({ s: [cut([[0.4, -1], [0.4, 1.3], [1, 1.6], [9.4, 1.6], [10, 1], [10, -1]], 1.9, blued), bone([[9.6, -0.4, 0.95, 0.95], [16, -0.4, 0.7, 0.7], [32, -0.4, 0.55, 0.55]], gunmetal, 2), cyl(0.95, 0.95, 3, 33, 0.4, 0, blued, 9, 0, 0, H), bone([[2.4, -3.3, 1.15, 1.15], [4, -3.3, 1.15, 1.15], [5, -3.3, 0.7, 0.7], [9.6, -3.3, 0.7, 0.7], [11, -3.3, 1.35, 1.35], [13.4, -3.3, 1.35, 1.35]], "#23282b", 2), cyl(1.1, 1.1, 0.2, 13.5, 3.3, 0, "#5d7a86", 12, 0, 0, H), cyl(0.5, 0.5, 1, 7.2, 4.2, 0, "#23282b", 8), ...[5.8, 9].map((x) => box(0.7, 1.6, 1.3, x, 2.2, 0, blued)), ring(1.05, 0.2, 4.4, -2.1, 0, blued, 0)], m: [cut([[-6.4, -3.8], [-6.6, 1], [-5.8, 1.3], [-2, 1.3], [-1, 0.7], [17, 0.3], [17, -1.3], [4, -1.9], [-1.6, -1.6]], 2.1, "#4c523d"), cut([[1.5, -1.2], [3.7, -1.2], [2.8, -5.2], [0.8, -5.2]], 1.7, "#434936"), box(4, 0.6, 1.7, -4, 1.5, 0, "#2f2a26")] }),
  sniperbolt: () => ({ s: [cyl(0.65, 0.65, 5, 0, 0, 0, worked, 9, 0, 0, H), cyl(0.35, 0.35, 2.6, 0, 0, 1.6, worked, 8, H), ball(0.8, 0, 0, 3, "#33393d")] }),
  rounds: () => ({ s: [-2, 0, 2].flatMap((x) => [cyl(0.7, 0.7, 3.6, x, -0.6, 0, "#a5813f", 8), cyl(0.7, 0.15, 1.8, x, -3.3, 0, "#94593a", 8)]) }),
  clip: () => ({ s: [box(6, 1.3, 2, 0, 1.2, 0, steel)] }),
  sniper: () => whole("sniperbody", ["sniperbolt", 1.5, 1.6]),
  flamerbody: () => ({ s: [bone([[1, 0, 1.6, 1.6], [1.8, 0, 2, 2], [12.6, 0, 2, 2], [13.6, 0, 1.4, 1.4]], "#6d4436", 2), ...[3.4, 10.8].map((x) => cyl(2.15, 2.15, 0.7, x, 0, 0, blued, 14, 0, 0, H)), bone([[13, 0, 1, 1], [16.4, 0, 1, 1], [17, 0, 1.5, 1.5], [19.8, 0, 1.8, 1.8]], gunmetal, 2), cyl(0.35, 0.35, 8, 15.6, -1.7, 0, "#8a6a3a", 7, 0, 0, H), box(5, 2.2, 2, -0.6, 0, 0, blued), ring(1.1, 0.25, 6.8, 2.5, 0, "#7a3027", H), cyl(0.3, 0.3, 1.2, 6.8, 2, 0, gunmetal, 7), ring(1.05, 0.2, 0.8, -2.1, 0, blued, 0)], m: [cut([[-2.6, -1.2], [-0.4, -1.2], [-1.3, -5.2], [-3.3, -5.2]], 1.7, "#2f2a26"), cut([[10.6, -1.6], [12.6, -1.6], [12.2, -5.4], [11, -5.4]], 1.7, "#2f2a26")], g: [ball(0.8, 19.9, 0, 0, "#ffa23a")] }),
  flamermag: () => ({ s: [bone([[-4.6, 0, 1.2, 1.2], [-4, 0, 2.4, 2.4], [3.6, 0, 2.4, 2.4], [4.6, 0, 1.3, 1.3]], "#8a7440", 2), ...[-2.4, 2].map((x) => cyl(2.5, 2.5, 0.6, x, 0, 0, "#5b4e30", 14, 0, 0, H)), cyl(0.8, 0.8, 1.8, 5.2, 0, 0, gunmetal, 8, 0, 0, H), ring(0.9, 0.22, -3, 2.9, 0, "#7a3027")] }),
  flamer: () => whole("flamerbody", ["flamermag", 3, -4]),
  rocketbody: () => ({ s: [cyl(2.7, 2.7, 25, 6.5, 2.4, 0, "#4b553d", 18, 0, 0, H), bone([[-10.4, -2.4, 3.7, 3.7], [-7.4, -2.4, 2.8, 2.8], [-5.8, -2.4, 2.8, 2.8]], blued, 2), cyl(3, 3, 1.6, 19.2, 2.4, 0, blued, 18, 0, 0, H), ...[0.4, 13].map((x) => cyl(2.85, 2.85, 1, x, 2.4, 0, "#363e2c", 18, 0, 0, H)), cyl(2.78, 2.78, 0.6, 16, 2.4, 0, "#a08a45", 18, 0, 0, H), box(0.6, 2.2, 0.5, 14, 6, 0, blued), box(1, 1.8, 0.7, 5, 5.8, 0, blued), box(4.4, 1.6, 1.4, 7, 5, -1.6, "#23282b"), ring(1.1, 0.2, 7.2, -1.3, 0, blued, 0)], m: [cut([[4.2, 0], [6.4, 0], [5.8, -4.8], [3.8, -4.8]], 1.8, "#2f2a26"), cut([[10.2, 0], [12, 0], [11.7, -3.6], [10.4, -3.6]], 1.7, "#2f2a26"), box(5, 1.2, 3, -2.4, -0.6, 0, "#2f2a26")] }),
  rocketmag: () => ({ s: [cyl(1.5, 1.5, 9, -6, 0, 0, "#7b8183", 12, 0, 0, H), ...[0, 1].map((k) => box(2.4, 0.3, 4, -9.4, 0, 0, "#5f6668", k * H))], m: [bone([[-1.8, 0, 1.5, 1.5], [0, 0, 2.3, 2.3], [1.6, 0, 2.3, 2.3], [4.6, 0, 1, 1], [5.6, 0, 0.4, 0.4]], "#5a6146", 2), cyl(2.36, 2.36, 0.6, 0.8, 0, 0, "#97352b", 14, 0, 0, H)] }),
  rocket: () => whole("rocketbody", ["rocketmag", 20, 2.4]),
  pistolbody: () => ({ s: [cut([[1.6, -1.4], [1.6, -0.3], [11.6, -0.3], [11.6, -1], [6.4, -1.4]], 1.7, blued), ring(1.05, 0.2, 5.6, -2.1, 0, blued, 0)], m: [cut([[1, -1], [4.2, -1], [3.4, -5.8], [0.4, -5.8]], 2, "#3b2c22")] }),
  pistolmag: () => ({ s: [cut([[-0.8, 2.6], [1.2, 2.6], [0.4, -2.8], [-1.6, -2.8]], 1.3, "#5d666b"), cut([[0.7, -2.7], [0.6, -3.4], [-2.2, -3.4], [-2, -2.7]], 1.8, "#2a2f32")] }),
  pistolslide: () => ({ s: [cut([[-5.4, -1], [-5.6, 0.8], [-5, 1.2], [5, 1.2], [5.6, 0.7], [5.6, -1]], 2, gunmetal), ...[-4.6, -3.8, -3].map((x) => box(0.3, 1.7, 2.15, x, 0, 0, "#2a2f32")), box(2.2, 0.8, 0.3, 0.6, 0.6, 0.95, worked), box(0.6, 0.6, 0.8, -4.6, 1.5, 0, "#2a2f32"), box(0.6, 0.6, 0.4, 4.8, 1.5, 0, "#2a2f32"), cyl(0.6, 0.6, 4, 6, 0.2, 0, "#2a2f32", 9, 0, 0, H)] }),
  pistol: () => whole("pistolbody", ["pistolmag", 2.2, -3.2], ["pistolslide", 7, 0.6]),
  // Only drawn as an icon. In the world your own two arms do the punching.
  fists: () => ({ m: [box(9, 5.4, 5.4, 1, 0, 0, "#c98a4b"), box(7, 7, 7, 9, 0, 0, "#e8b88a"), ...[-2.4, 0, 2.4].map((y) => box(2.4, 2, 6.6, 12.6, y, 0, "#f2c89d")), box(5, 2.4, 2.4, 9.4, 1.4, 4, "#f2c89d")] }),
  // Unturned, its guns face south, toward the camera.
  hammer: () => ({ m: [bone([[0.3, 0, 0.95, 0.8], [2, 0, 0.8, 0.7], [9, 0, 0.6, 0.55], [15, 0, 0.7, 0.6]], ash), bone([[0.1, 0, 1.05, 0.9], [5.4, 0, 0.85, 0.75]], "#2c2a27")], s: [flat([[14, -1.2], [14.2, 1.4], [14, 2.4], [16.2, 2.4], [16, 1.4], [16.3, -1.2], [15.8, -3.2], [14.2, -5], [13.6, -4.7], [14.4, -3]], 1.9, tool), cyl(1.35, 1.35, 1.4, 15.1, 0, 3, worked, 12, H), box(0.7, 2.1, 0.4, 14, 0, -4.6, worked, 0, 0.5)] }),
  pick: () => ({ m: [bone([[-0.5, 0, 1, 0.8], [1, 0, 0.8, 0.65], [11, 0, 0.75, 0.6], [15, 0, 1.05, 0.8], [17.2, 0, 1, 0.75]], ash), bone([[1, 0, 0.9, 0.75], [4, 0, 0.88, 0.73]], "#4a3a2b")], s: [flat([[13.2, -9.2], [15.2, -6], [16.6, -2], [16.6, 2], [15.4, 5.6], [14, 8.4], [13, 8], [14, 5.2], [14.7, 1.8], [14.7, -1.8], [14, -5.6]], 1.5, tool), flat([[13.2, -9.2], [14.4, -7.2], [13.7, -6.6]], 1.1, worked), flat([[13.9, 8.5], [14.5, 7.2], [13.4, 6.8], [12.9, 8.1]], 1.7, worked), box(2.6, 2.3, 2.8, 15.6, 0, 0, "#464e54")] }),
  nade: () => ({ m: [loft([[-3.9, 0, 1.8, 1.8], [-2.4, 0, 3.1, 3.1], [0.4, 0, 3.4, 3.4], [2.6, 0, 2.7, 2.7], [3.7, 0, 1.5, 1.5]], "#4a5436", 2), ...[-1.4, 0.8].map((y) => cyl(3.45, 3.45, 0.35, 0, y, 0, "#39412b", 14))], s: [cyl(1.2, 1.4, 1.8, 0, 4.4, 0, "#767d81", 10), box(2.8, 0.5, 1.3, 1.5, 4.9, 0, "#666d70", 0, 0, -0.2), box(0.5, 4.6, 1.3, 3.2, 2.6, 0, "#666d70", 0, 0, 0.12), ring(1, 0.18, 0, 4.8, 2, "#a8a08a", 0)], g: [ball(0.7, 0, 5.6, 0, "#ff6a3a")] }),
  // What the other jobs hold on Q. Hands go on the sides, at z = 7 and -7.
  toolkit: () => ({ m: [box(8, 6.4, 13.4, 0, 3.2, 0, "#a8432f"), box(8.4, 0.9, 13.8, 0, 6.5, 0, "#7d3023"), bone([[-4.4, 0, 0.7, 0.7], [4.4, 0, 0.7, 0.7]], stain).rotateY(H).translate(0, 10.4, 0), box(1, 1, 9, 2.2, 7.6, -1, ash, 0.12)], s: [...pm.map((s) => box(1.1, 4.4, 0.6, 0, 8.4, s * 4.6, tool)), ...pm.map((s) => box(0.6, 1.6, 1.4, 4.2, 5.4, s * 4, worked)), box(1.8, 2, 3.4, 2.2, 8.2, 3.6, worked, 0.12), box(0.5, 1.4, 9.4, -2.3, 7.6, 0.6, worked)] }),
  drum: () => ({ m: [cyl(5.9, 5.9, 7.6, 0, 5.9, 0, "#4b5340", 22, H), ...pm.map((s) => cyl(4, 4, 0.5, 0, 5.9, s * 4, "#c8502f", 18, H))], s: [...pm.map((s) => ring(5.9, 0.5, 0, 5.9, s * 3.7, "#6a7062", 0)), cyl(1.5, 1.5, 13, 0, 5.9, 0, iron, 12, H), box(5, 1.6, 3.4, 3.4, 11.4, 0, iron), ...[0, 1, 2, 3].map((k) => cyl(0.7, 0.7, 4.6, 5.4 + k * 0.5, 12.6 - k * 1.5, 0, "#b98f45", 8, H))] }),
  dynamite: () => ({ m: [...[[-2.5, 1.9], [0, 1.9], [2.5, 1.9], [-1.25, 4.1], [1.25, 4.1]].map(([x, y]) => cyl(1.35, 1.35, 13, x, y, 0, "#b23a2b", 12, H)), ...pm.map((s) => box(7.8, 5.6, 1.1, 0, 3, s * 3.6, "#cbb991")), cyl(0.28, 0.28, 4.4, 0, 6.8, 5.4, "#d8d0bc", 6, 0.5)], s: pm.flatMap((s) => [[-2.5, 1.9], [0, 1.9], [2.5, 1.9], [-1.25, 4.1], [1.25, 4.1]].map(([x, y]) => cyl(1.1, 1.1, 0.3, x, y, s * 6.6, "#d9a77f", 10, H))), g: [ball(0.8, 0, 8.7, 6.5, "#ffb03a")] }),
  seedbag: () => ({ m: [loft([[0, 0, 4.4, 6], [1.6, 0, 5.2, 6.9], [5.4, 0, 4.9, 6.6], [8.4, 0, 3.6, 5], [9.6, 0, 4.2, 5.7]], "#a98a5a", 2.4, 0, 0, 0, 0, 0, 0, 18), loft([[8, 0, 3.8, 5.2], [8.9, 0, 3.8, 5.2]], "#6d5330", 2.4, 0, 0, 0, 0, 0, 0, 18), loft([[9.2, 0, 3.4, 4.8], [10, 0, 2, 3]], "#4a3524", 2.2, 0, 0, 0, 0, 0, 0, 14), box(0.4, 3.6, 4.6, 5, 4, 0, "#5f8f3a"), ...[[-1, -2.4], [0.6, 0.2], [-0.6, 2.6]].flatMap(([x, z], k) => [cyl(0.25, 0.3, 3, x, 11, z, "#5f8f3a", 6), ...pm.map((s) => ball(1, x + s * 0.8, 12.6 + k * 0.2, z, "#86c04c", 1.3, 0.4, 0.8))])] }),
  battery: () => ({ m: [box(8, 8, 13.4, 0, 4, 0, "#2f3a42"), box(8.4, 1.2, 13.8, 0, 7.8, 0, "#20282e"), box(0.3, 3.6, 7, 4.1, 4, 0, "#d8b23a")], s: [cyl(1, 1.2, 1.9, 0, 9.2, 4, "#b5743c", 10), cyl(1, 1.2, 1.9, 0, 9.2, -4, worked, 10), ...pm.map((s) => box(1.4, 3, 0.6, 0, 6, s * 7, worked))], g: [box(0.4, 0.8, 5, 4.3, 5, 0, "#7fe3ff"), box(0.4, 0.8, 3.4, 4.3, 3.4, -0.8, "#7fe3ff")] }),
  stewpot: () => ({ m: [cyl(5.1, 5.1, 0.5, 0, 7.6, 0, "#8a4527", 20), ...spin(6, (a, k) => box(1.6, 0.9, 1.4, Math.cos(a) * 2.9, 8, Math.sin(a) * 2.9, ["#c9762f", "#7d9a45", "#a45a33"][k % 3], 0, a)), bone([[0, 0, 0.45, 0.5], [7, 0, 0.45, 0.5]], ash).rotateZ(1).translate(1.4, 7, 1)], s: [loft([[0, 0, 4.4, 4.4], [1.4, 0, 5.6, 5.6], [6.6, 0, 5.8, 5.8], [7.4, 0, 5.4, 5.4]], iron, 2, 0, 0, 0, 0, 0, 0, 22), ring(5.6, 0.5, 0, 7.8, 0, "#565d61"), ...pm.map((s) => ring(1.3, 0.4, 0, 5.8, s * 6.5, "#565d61", 0, H))] }),
  ammobox: () => ({ m: [box(8.6, 8.4, 14, 0, 4.2, 0, "#454d39"), box(9, 1.1, 14.4, 0, 7.8, 0, "#39402f"), box(0.3, 1.1, 8, 4.4, 4.4, 0, "#a08a45"), box(0.3, 0.5, 5.4, 4.4, 2.8, 0, "#a08a45")], s: [...pm.map((s) => box(1.2, 3.4, 0.5, 0, 5.6, s * 7.2, "#6a7062")), ...[-2, 2].flatMap((x, j) => [-5, -3, -1, 1, 3, 5].flatMap((z) => [cyl(0.85, 0.85, 3.2, x, 9.6, z, "#a5813f", 8), fin(new THREE.ConeGeometry(0.75, 2.2, 8), x, 12.2, z, j ? "#8a5233" : "#94593a")]))] }),
  band: () => ({ m: [box(8.4, 9.4, 14, 0, 4.7, 0, "#c9c2ae"), box(8.8, 0.5, 14.4, 0, 6.8, 0, "#8d8674"), ...pm.map((s) => box(8.9, 9.7, 1, 0, 4.8, s * 5.4, "#8d8674")), box(0.3, 4.6, 1.5, 4.4, 3.7, 0, "#97352b"), box(0.3, 1.5, 4.6, 4.4, 3.7, 0, "#97352b"), box(4.8, 0.4, 1.6, 0, 9.5, 0, "#97352b"), box(1.6, 0.4, 4.8, 0, 9.5, 0, "#97352b")], s: pm.map((s) => box(0.6, 1.4, 1.2, 4.5, 6.8, s * 5.4, "#6d7073")) }),
  shell: () => ({ s: [ball(4.5, 0, 0, 0, "#33383d"), box(3, 6, 1, -4, 0, 0, red)], g: [ball(1.8, -5, 0, 0, "#ff9a3a")] }),
  missile: () => ({ s: [cyl(2, 2, 10, 0, 0, 0, "#cfd6da", 9, 0, 0, H), fin(new THREE.ConeGeometry(2, 5, 9), 7.5, 0, 0, red, 0, 0, -H)], g: [ball(2, -6, 0, 0, "#ffb14a")] }),
  bullet: () => ({ g: [ball(4.6, 0, 0, 0, "#ff6a8a"), ball(2.4, 0, 2.6, 0, "#ffe6ec")] }),
  chunk: () => ({ m: [new THREE.BoxGeometry(1, 1, 1)].map((g) => fin(g, 0, 0, 0, "#ffffff")) }),

  // ---------- wildlife ----------
  deer: () => ({ m: [ball(8, 0, 17, 0, "#b27a45", 1.5, 0.9, 0.8), ball(5, 0, 14.6, 0, "#e5cda4", 1.7, 0.7, 0.8), cyl(2.5, 3.9, 13, 12.5, 23, 0, "#b27a45", 9, 0, 0, -0.6), ball(4, 17.5, 29, 0, "#bd8650", 1.4, 0.9, 0.85), ball(1.3, 23, 28.4, 0, "#1c1512"), ...pm.flatMap((s) => [ball(2.4, 13.6, 31.5, s * 4.6, "#8d5f34", 0.6, 0.6, 1.4), cyl(0.5, 0.9, 11, 14, 36, s * 3.4, "#e8dcc0", 5, s * 0.5, 0, 0.3), cyl(0.4, 0.7, 7, 15.4, 38, s * 5.6, "#e8dcc0", 5, s * 0.9, 0, -0.6), ball(0.8, 19.6, 30.6, s * 3, "#15110f")]), ball(2.8, -12, 19, 0, "#fffaf0"), ...[-6, -1, 4].map((x) => ball(1.2, x, 23.4, 3, "#ecd9b4"))] }),
  deerleg: () => ({ m: [cyl(1.6, 1, 14, 0, -6, 0, "#9b6838", 6), cyl(1.3, 1.5, 2.4, 0, -13, 0, "#2b2019", 6)] }),
  rabbit: () => ({ m: [ball(5, 0, 5, 0, "#cbbfae", 1.25, 1, 0.9), ball(3.3, 5.6, 8.6, 0, "#d8cdbd"), ball(2, -6, 5.6, 0, "#ffffff"), ...pm.flatMap((s) => [ball(1.2, 3.6, 14, s * 1.7, "#cbbfae", 0.8, 3.2, 1), ball(0.6, 8, 9.4, s * 1.7, "#15110f"), ball(1.8, -2, 1.6, s * 3, "#bdb09d", 1.9, 0.8, 0.8)])] }),
  boar: () => ({ m: [ball(9.5, 0, 12, 0, "#5a4537", 1.45, 0.95, 0.9), box(18, 4, 2.4, -1, 21, 0, "#2f231b"), ball(6.4, 13, 11, 0, "#66503f", 1.2, 0.95, 0.9), cyl(2.7, 3.2, 4, 21, 9.6, 0, "#a57d68", 9, 0, 0, H), ...pm.flatMap((s) => [cyl(0.4, 1.1, 6, 18, 10, s * 4.4, "#f5edd8", 6, 0, 0, -0.4), ball(2, 10, 17, s * 4.6, "#46352a", 0.6, 1.2, 1), ball(0.9, 17.6, 13.6, s * 3.6, "#ff5a3a")])] }),
  boarleg: () => ({ m: [cyl(2.2, 1.6, 9, 0, -3.6, 0, "#46352a", 7)] }),

  // ---------- robots, every one a wind-up toy ----------
  key: () => ({ s: [cyl(0.9, 0.9, 7, -3, 0, 0, "#e8c25a", 7, 0, 0, H), ring(3.1, 1, -7, 3, 0, "#f4d678", 0, H), ring(3.1, 1, -7, -3, 0, "#f4d678", 0, H)] }),
  bugleg: () => ({ s: [box(8, 1.8, 1.8, 3.4, 1.6, 0, dark, 0, 0, 0.5), box(8, 1.5, 1.5, 9, -0.6, 0, black, 0, 0, -0.95)] }),
  foot: () => ({ s: [box(9, 4, 6, 1, 2, 0, dark), cyl(1.5, 1.5, 6, 0, 6, 0, steel, 7)] }),
  tread: () => ({ s: [box(25, 9, 6.5, 0, 5, 0, black), ...[-9, -3, 3, 9].map((x) => cyl(3, 3, 7.4, x, 4.6, 0, steel, 10, H))] }),
  scuttler: () => ({ s: [fin(new THREE.SphereGeometry(10, 18, 9, 0, PI * 2, 0, H), 0, 5, 0, "#d9553f", 0, 0, 0, 1.12, 0.95, 1), cyl(10.6, 9, 3.4, 0, 4.5, 0, dark, 18), box(13, 1, 2.4, -2, 14.4, 0, "#ffb199")], g: pm.map((s) => ball(2.4, 8.6, 8.4, s * 4, "#ffe05a")) }),
  runner: () => ({ s: [fin(new THREE.ConeGeometry(6.4, 19, 6), 2, 13, 0, "#3fb2c2", 0, 0, -H + 0.12), box(5, 7, 2, -6, 18, 0, "#8fe8f2", 0, 0, 0.5)], g: [ball(2.4, 6, 15, 0, "#ff5a4a")] }),
  wheelie: () => ({ s: [cyl(6.5, 6.5, 4.4, 0, 0, 0, black, 18, H), ...spin(3, (a) => box(10, 1.6, 5, 0, 0, 0, steel, 0, 0, a / 2))] }),
  spitter: () => ({ s: [ball(9, 0, 15, 0, "#7fa844"), ring(9, 1.3, 0, 15, 0, dark), cyl(3.6, 2.8, 12, 11, 16, 0, "#34431f", 12, 0, 0, H)], g: [ball(3, 17.5, 16, 0, "#a8ff4a"), ...pm.map((s) => ball(1.8, 6, 20.6, s * 4, "#ffe05a")), ball(4, -4, 22.5, 0, "#7fdc2a", 1, 0.7, 1)] }),
  driller: () => ({ s: [box(23, 14, 19, -2, 13, 0, "#ec8f2f"), box(10, 7, 14, -6, 22, 0, "#c56f1c"), cyl(9.6, 9.6, 4, 10, 13, 0, dark, 16, 0, 0, H)], g: [box(1.4, 3, 9, -0.4, 22.6, 0, "#ffe05a")] }),
  bit: () => ({ s: [fin(new THREE.ConeGeometry(9, 21, 12), 10, 0, 0, "#c3ced5", 0, 0, -H), ...[2, 7, 12].map((x, k) => ring(8 - k * 2.4, 1.2, x, 0, 0, "#5c686f", 0.25, H))] }),
  bomber: () => ({ s: [ball(11, 0, 15, 0, "#30363c"), ring(11, 1.6, 0, 15, 0, yellow, H), cyl(3.4, 3.8, 4, 0, 26, 0, steel, 12)], m: [cyl(0.9, 0.9, 7, 1, 30, 0, "#d9c79a", 6, 0, 0, -0.3)] }),
  brute: () => ({ s: [box(23, 24, 31, -1, 24, 0, "#7186b8"), box(24, 5, 32, -1, 14, 0, "#4a5a85"), box(12, 10, 14, 7, 38, 0, "#cfd6da"), ...pm.map((s) => ball(7.4, 0, 33, s * 18, "#8fa3d2")), ...[-8, 0, 8].map((z) => ball(1.6, 11, 27, z, "#e8edf5"))], g: pm.map((s) => ball(2, 13, 39.6, s * 3.4, "#ff5a4a")) }),
  fist: () => ({ s: [cyl(3, 3, 14, 0, -5, 0, dark, 9), box(13, 12, 11, 3, -13, 0, "#4a5a85")] }),
  drone: () => ({ s: [ball(7.6, 0, 0, 0, "#9a63c7", 1.15, 0.75, 1), ...four.map(([a, b]) => box(15, 1.8, 2, a * 6, 1, b * 6, dark, 0, -a * b * 0.785)), ...four.map(([a, b]) => cyl(1.6, 1.6, 4, a * 11, 2, b * 11, black, 8))], g: [ball(2.7, 7, -0.6, 0, "#ff7ade")] }),
  rotor: () => ({ s: [box(15, 0.5, 1.8, 0, 0, 0, "#e3ebf0"), box(1.8, 0.5, 15, 0, 0, 0, "#e3ebf0")] }),
  saw: () => ({ s: [box(15, 7, 11, -3, 6, 0, "#d9b93a"), ...pm.map((s) => cyl(4, 4, 3, -5, 4, s * 6.6, black, 12, H))], g: [ball(1.9, 3, 10.4, 0, "#ff5a4a")] }),
  blade: () => ({ s: [cyl(10, 10, 1.2, 0, 0, 0, "#dbe4e8", 20), ...spin(10, (a) => box(4, 1.2, 3, Math.cos(a) * 10.4, 0, Math.sin(a) * 10.4, "#f2f6f8", 0, -a + 0.6)), cyl(3, 3, 2, 0, 0, 0, red, 10)] }),
  shield: () => ({ s: [ball(8.6, -2, 15, 0, "#5d8f8a", 1, 1.2, 1), box(3.6, 25, 29, 11, 14, 0, "#a5b6bf"), box(1.4, 17, 4, 13.4, 14, 0, yellow), box(1.4, 4, 17, 13.4, 14, 0, yellow), box(10, 2.4, 2.4, 6, 14, 0, dark)], g: [ball(2.4, 5.5, 24, 0, "#ffe05a")] }),
  splitter: () => ({ s: [...[7, 16, 24].map((y, k) => cyl(12.6 - k * 3, 13 - k * 3, 8.4, 0, y, 0, ["#4c9c62", "#f4e3b0", "#d9553f"][k], 18)), ...[11.3, 20].map((y) => cyl(9, 9, 0.9, 0, y, 0, black, 18))], g: pm.map((s) => ball(1.7, 6, 25, s * 2.6, "#ffe05a")) }),
  mini: () => ({ s: [cyl(5, 6, 8, 0, 6, 0, "#d9553f", 12), ball(5, 0, 10, 0, "#f4e3b0", 1, 0.8, 1)], g: [ball(1.7, 4.4, 10.6, 0, "#ffe05a")] }),
  welder: () => ({ s: [box(15, 15, 15, 0, 14, 0, "#f7f3e8"), cyl(3.4, 3.4, 13, -8, 17, 0, "#53b6d8", 10), box(12, 2.4, 2.4, 10, 18, 5, dark)], m: [box(1, 9, 3, 7.8, 13, -1, red), box(1, 3, 9, 7.8, 13, -1, red)], g: [ball(2.3, 17, 18, 5, "#9fefff")] }),
  mortar: () => ({ s: [box(20, 8, 18, 0, 10, 0, "#7c8a5a"), cyl(6.4, 7.6, 23, 2, 23, 0, "#3f4a37", 14, 0, 0, -0.42), ring(6.6, 1.3, 7, 33, 0, yellow, H, -0.42)], g: [ball(2, 10, 12.6, 0, "#ff5a4a")] }),
  jammer: () => ({ s: [box(14, 12, 14, 0, 12, 0, "#6b4f9c"), cyl(1.4, 2, 20, 0, 27, 0, steel, 8)], g: [ball(3, 0, 38, 0, "#d68aff"), ball(1.8, 7, 14, 0, "#ffe05a")] }),
  // ---------- bosses ----------
  boss: () => ({ s: [box(42, 38, 58, -4, 50, 0, "#c63f30"), box(43, 7, 59, -4, 34, 0, "#7d261c"), box(3, 20, 34, 18, 52, 0, "#ffcf52"), ...[-10, 0, 10].map((z) => cyl(3, 3, 3, 20, 54, z, dark, 10, 0, 0, H)), box(27, 23, 31, 6, 80, 0, "#e3ddca"), box(4, 5, 21, 20, 73, 0, black), ...[-7, -2.3, 2.3, 7].map((z) => box(4.6, 5, 0.9, 20.2, 73, z, "#e3ddca")), ...pm.map((s) => ball(13, -4, 63, s * 35, "#e0574a")), cyl(2, 2, 12, 6, 97, 0, steel, 8)], g: [...pm.map((s) => ball(4.6, 19, 83, s * 7.4, "#ffd23a")), ball(4, 6, 104, 0, "#ff4a36")] }),
  bossfist: () => ({ s: [cyl(6, 7, 26, 0, -13, 0, dark, 12), box(25, 22, 22, 4, -30, 0, "#8f2c21"), ...[-6, 0, 6].map((z) => box(6, 7, 5, 17, -31, z, "#e3ddca"))] }),
  bossfoot: () => ({ s: [cyl(7, 8, 24, 0, 19, 0, dark, 12), box(33, 12, 22, 5, 6, 0, "#7d261c"), box(8, 8, 23, 20, 5, 0, steel)] }),
  watcher: () => ({ s: [fin(new THREE.SphereGeometry(27, 26, 18), 0, 0, 0, "#f1ead8"), ring(27.6, 3, 0, 0, 0, "#59429a", H), ring(17, 3.4, 20, 0, 0, dark, 0, H), ...spin(7, (a) => fin(new THREE.ConeGeometry(4, 16, 7), -Math.abs(Math.cos(a)) * 8 - 4, Math.sin(a) * 31, Math.cos(a) * 31, "#7a5fc4", Math.PI / 2 - a, 0, 0))], g: [ball(13, 17.6, 0, 0, "#ff3f7a", 0.85, 1, 1)] }),
  pupil: () => ({ s: [ball(6.4, 27, 0, 0, "#120a14", 0.5, 1.3, 0.55)] }),
  worm: () => ({ s: [fin(new THREE.SphereGeometry(22, 18, 13), 0, 16, 0, "#b3602b", 0, 0, 0, 1.25, 0.95, 1), ring(19, 4, 14, 16, 0, dark, 0, H), ...spin(8, (a) => fin(new THREE.ConeGeometry(4, 17, 6), 27, 16 + Math.sin(a) * 14, Math.cos(a) * 14, "#e8edf0", 0, Math.cos(a) * 0.5, -H + -Math.sin(a) * 0.5)), ...[-10, 0, 10].map((x) => fin(new THREE.ConeGeometry(4, 13, 5), x, 39 - Math.abs(x) * 0.3, 0, "#5c686f"))], g: [ball(11, 17, 16, 0, "#ff7a2a"), ...pm.map((s) => ball(3.6, 13, 31, s * 11, "#ffe05a"))] }),
  seg: () => ({ s: [fin(new THREE.SphereGeometry(16, 16, 11), 0, 13, 0, "#ffffff"), ring(15.6, 2.6, 0, 13, 0, dark, 0, H), fin(new THREE.ConeGeometry(3.6, 12, 5), 0, 32, 0, "#5c686f"), ...pm.map((s) => fin(new THREE.ConeGeometry(3, 12, 5), 0, 12, s * 20, "#5c686f", s * H, 0, 0))] }),
  queen: () => ({ s: [fin(new THREE.SphereGeometry(27, 24, 16), -12, 0, 0, "#f2b91f", 0, 0, 0, 1.55, 0.85, 1), ...[-34, -20, -6].map((x) => ring(25 - Math.abs(x + 12) * 0.36, 3.2, x, 0, 0, black, 0, H)), ball(16, 30, 5, 0, "#e3ddca"), ...spin(6, (a) => fin(new THREE.ConeGeometry(3.4, 14, 5), 28 + Math.cos(a) * 10, 24, Math.sin(a) * 10, "#ffd95a")), ring(10.5, 2, 28, 18, 0, "#ffd95a"), fin(new THREE.ConeGeometry(6, 24, 9), -62, -3, 0, dark, 0, 0, H), ...pm.map((s) => box(9, 6, 40, 0, 4, s * 32, dark, s * 0.1))], g: [...pm.map((s) => ball(5, 42, 7, s * 8, "#ff4a7a")), ...[-26, -12, 2].map((x) => ball(3.6, x, -21, 0, "#ff9a3a"))] }),
  bigrotor: () => ({ s: [box(52, 1, 5, 0, 0, 0, "#dfe8ee"), box(5, 1, 52, 0, 0, 0, "#dfe8ee"), cyl(4, 4, 6, 0, 0, 0, black, 10)] }),
};
const cache = {};
export function model(name) {
  if (cache[name]) return cache[name];
  const out = {};
  for (const [k, list] of Object.entries(MODELS[name]())) if (list.length) { out[k] = mergeGeometries(list); if (k === "g") { const a = out[k].attributes.color.array; for (let i = 0; i < a.length; i++) a[i] *= 1.9; } }
  return (cache[name] = out);
}
