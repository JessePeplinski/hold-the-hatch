// The abandoned town around the shelter. Every map has one. Where things go is worked out here from the seed;
// what you walk into is terrain codes, so the browser only needs the list of buildings to draw floors and roofs.
import { W, MID } from "./defs.js";

// w and h are the outside size in tiles. `inside` are terrain codes, placed along the walls.
// 13 shelves, 14 ammo locker, 15 medicine cabinet, 16 tool chest, 17 furniture, 8 a wreck.
export const PLACES = {
  house: { name: "House", w: [6, 7], h: [5, 6], inside: [13, 17, 17], find: "a bit of food" },
  diner: { name: "Diner", sign: "DINER", w: [7, 7], h: [5, 5], inside: [13, 13, 17, 17], find: "food" },
  market: { name: "Market", sign: "MARKET", w: [7, 7], h: [6, 6], inside: [13, 13, 13, 17], find: "food" },
  clinic: { name: "Clinic", sign: "CLINIC", w: [6, 7], h: [5, 5], inside: [15, 15, 17], find: "bandages" },
  tools: { name: "Hardware store", sign: "TOOLS", w: [6, 7], h: [5, 6], inside: [16, 16, 13], find: "scrap" },
  police: { name: "Police station", sign: "POLICE", w: [7, 7], h: [5, 5], inside: [14, 14, 17], find: "ammo and maybe a gun" },
  garage: { name: "Garage", sign: "GARAGE", w: [7, 7], h: [6, 6], inside: [16, 8], find: "scrap" },
  // The old buildings that come with the Ruins and Second hatch maps. sim.js puts them up, with broken walls.
  ruin: { name: "Old ruin", w: [7, 9], h: [7, 7], inside: [], find: "scrap, food and ammo", flat: true },
  bunker: { name: "Old bunker", sign: "HATCH", w: [7, 7], h: [7, 7], inside: [], find: "ammo and scrap. The hatch inside still works" },
  gas: { name: "Gas station", sign: "GAS", w: [5, 6], h: [5, 5], inside: [13, 16], find: "food and scrap", pumps: true },
};
export const SUPPLIES = [13, 14, 15, 16]; // worth a trip
export const STREET = 19.5; // the side streets run this many tiles either side of The Hatch, two wide

// Lots in one quarter of the map, by the middle of each. Between the main roads and the side streets, then beyond them.
const INNER = [[6, 14], [14, 6], [14, 14]], OUTER = [[6, 23], [23, 6], [14, 23], [23, 14], [23, 23]];

// g needs terr, map, bridges and grid. rand is its own, so the ground under the town stays the same.
export function addTown(g, rand) {
  const top = g.terr[0], pick = (a) => a.splice(Math.floor(rand() * a.length), 1)[0], places = [];
  const at = (x, y) => y * W + x, wild = (t) => t === 6 || t === 7;
  for (let a = 1; a < W - 1; a++) for (const s of [-20, -19, 19, 20]) for (const i of [at(MID + s, a), at(a, MID + s)]) if (wild(top[i])) top[i] = 0;
  const kinds = ["police", "clinic", "tools", "diner", "gas", "market", "garage"], deck = [];
  while (kinds.length) deck.push(pick(kinds));
  // Closer lots first, so every kind of building is somewhere worth walking to. The rest are houses.
  const near = [], far = [], spare = [];
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const put = (from, n, to) => { const lots = from.map(([x, y]) => [x * sx, y * sy]); while (n--) to.push(pick(lots)); return lots; };
    spare.push(...put(INNER, 2, near)); spare.push(...put(OUTER, 2, far));
  }
  const fits = (x0, y0, w, h) => {
    for (let y = y0 - 1; y <= y0 + h; y++) for (let x = x0 - 1; x <= x0 + w; x++) { const i = at(x, y); if (x < 2 || y < 2 || x > W - 3 || y > W - 3 || top[i] >= 10 || g.grid[0][i] || g.bridges.includes(i)) return false; }
    return true;
  };
  const clear = (x0, y0, w, h) => { for (let y = y0 - 1; y <= y0 + h; y++) for (let x = x0 - 1; x <= x0 + w; x++) top[at(x, y)] = 0; };
  const build = ([lx, ly]) => {
    const k = deck[0] || "house", d = PLACES[k], size = ([a, b]) => a + Math.floor(rand() * (b - a + 1)), w = size(d.w), h = Math.min(size(d.h), Math.abs(ly) > 20 ? 5 : 6);
    const x0 = MID + lx - (w >> 1), y0 = MID + ly - (h >> 1);
    if (!fits(x0, y0, w, h)) return;
    deck.shift(); clear(x0, y0, w, h);
    // Two ways in, each two tiles wide: one toward the shelter and one round the side. Nobody gets cornered.
    const px = x0 + 1 + Math.floor((w - 3) / 2), py = y0 + 1 + Math.floor((h - 3) / 2), dy = ly > 0 ? y0 : y0 + h - 1, dx = lx > 0 ? x0 : x0 + w - 1;
    const doors = new Set([at(px, dy), at(px + 1, dy), at(dx, py), at(dx, py + 1)]), inner = [], n0 = [];
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      const i = at(x, y), side = x === x0 || y === y0 || x === x0 + w - 1 || y === y0 + h - 1, corner = (x === x0 || x === x0 + w - 1) && (y === y0 || y === y0 + h - 1);
      if (!side) { inner.push(i); continue; }
      if (!doors.has(i) && (corner || rand() > 0.07)) { top[i] = 12; n0.push(i); }
    }
    const beside = (i) => [i + 1, i - 1, i + W, i - W], whole = () => { // everywhere still open inside joins up
      const open = inner.filter((i) => !top[i]), seen = new Set(open.slice(0, 1)); for (const i of seen) for (const j of beside(i)) if (!top[j] && inner.includes(j)) seen.add(j); return seen.size === open.length;
    };
    const spots = inner.filter((i) => beside(i).some((j) => top[j] === 12) && !beside(i).some((j) => doors.has(j)));
    for (const code of d.inside) while (spots.length) { const i = pick(spots); top[i] = code; if (whole() && inner.every((q) => !top[q] || beside(q).some((j) => inner.includes(j) && !top[j]))) break; top[i] = 0; }
    if (d.pumps) for (const y of [y0 + 1, y0 + 3]) { const i = at(lx > 0 ? x0 + w + 1 : x0 - 2, y); if (top[i] < 9 && !g.grid[0][i] && !g.bridges.includes(i)) top[i] = 21; }
    places.push([k, x0, y0, w, h, n0.length, px, dy, dx, py]); // and where its two doors are
  };
  while (near.length) build(near.shift());
  while (far.length) build(pick(far));
  // Rivers and ruins take up lots, so try the ones left over until there is a town.
  const tower = spare.slice(); while (places.length < 12 && spare.length) build(pick(spare));
  // The water tower stands on a lot nobody built on, so you can find your way by it.
  while (tower.length) { const [x, y] = pick(tower), cx = MID + x, cy = MID + y; if (fits(cx - 1, cy - 1, 3, 3)) { clear(cx - 1, cy - 1, 3, 3); top[at(cx, cy)] = 18; break; } }
  // Street lamps along the main roads, and bits of fence behind the houses.
  for (const d of [12, 17, 23]) for (const [n, [x, y]] of [[d, -2], [-d, 2], [2, d], [-2, -d]].entries()) { const i = at(MID + x, MID + y); if (!top[i] && !g.grid[0][i] && !g.bridges.includes(i) && rand() > 0.15 * (n % 2)) top[i] = 19; }
  for (const [k, x0, y0, w, h] of places) if (k === "house") {
    const y = y0 + h / 2 > MID ? y0 + h : y0 - 1, from = Math.floor(rand() * 2);
    for (let x = x0 + from; x < x0 + from + 4; x++) { const i = at(x, y); if (!top[i] && !g.grid[0][i] && !g.bridges.includes(i)) top[i] = 20; }
  }
  // Nothing may be sealed off. If anything is, open it up.
  const seen = new Set([at(MID, MID + 3)]), flood = () => { for (const i of seen) for (const j of [i + 1, i - 1, i + W, i - W]) if (j >= 0 && j < W * W && Math.abs((j % W) - (i % W)) <= 1 && !top[j]) seen.add(j); };
  flood();
  for (const [, x0, y0, w, h] of places) for (let y = y0 - 1; y <= y0 + h; y++) for (let x = x0 - 1; x <= x0 + w; x++) { const i = at(x, y); if (!top[i] && !seen.has(i)) for (const j of [i + 1, i - 1, i + W, i - W]) if (top[j] === 20 || wild(top[j])) { top[j] = 0; seen.add(j); flood(); } }
  return places;
}
