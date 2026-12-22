// Tile queries and collision shared by the server and the browser's own-player prediction.
// `g` is anything with terr: [Uint8Array, Uint8Array], grid: [Int32Array, Int32Array], structs: Map.
import { W, T, BUILD } from "./defs.js";
export const at = (x, y) => {
  const cx = Math.floor(x / T), cy = Math.floor(y / T);
  return cx < 0 || cy < 0 || cx >= W || cy >= W ? -1 : cy * W + cx;
};
export function solid(g, l, i, robot) {
  if (i < 0) return true;
  if (g.terr[l][i]) return true;
  const s = g.structs.get(g.grid[l][i]);
  if (!s || s.done < 1) return false;
  const k = BUILD[s.k].solid;
  return k === 2 || (k === 1 && !!robot);
}
// Slides a circle by (dx, dy). Tiles the body already overlaps never block, so nobody is
// ever trapped inside a wall that was finished on top of them. Returns the blocking tile or -1.
// `hop` lets a jumping (or wall-standing) player pass over anything built, except the hatch itself.
export const onTop = (g, o) => { const s = g.structs.get(g.grid[o.l][at(o.x, o.y)]); return !!s && s.done >= 1 && s.k !== "main" && BUILD[s.k].solid === 2; };
const vaults = (g, l, i) => { const s = i >= 0 && !g.terr[l][i] && g.structs.get(g.grid[l][i]); return !!s && s.k !== "main"; };
export function slide(g, o, dx, dy, r, robot, hop) {
  let hit = -1;
  const over = new Set();
  for (const a of [-r, r]) for (const b of [-r, r]) over.add(at(o.x + a, o.y + b));
  const free = (x, y) => {
    let best = Infinity, tile = -1, ok = true;
    for (const a of [-r, r]) for (const b of [-r, r]) {
      const i = at(x + a, y + b);
      if ((i < 0 || !over.has(i)) && solid(g, o.l, i, robot) && !(hop && vaults(g, o.l, i))) {
        ok = false;
        if (i < 0) continue;
        const d = Math.hypot(((i % W) + 0.5) * T - x, (Math.floor(i / W) + 0.5) * T - y);
        if (d < best) (best = d), (tile = i);
      }
    }
    if (!ok) hit = tile;
    return ok;
  };
  if (dx && free(o.x + dx, o.y)) o.x += dx;
  if (dy && free(o.x, o.y + dy)) o.y += dy;
  return hit;
}
// Which way something faces so it looks away from the bunker: 0 east, 1 south, 2 west, 3 north.
export const outward = (x, y) => (Math.abs(x) > Math.abs(y) ? (x > 0 ? 0 : 2) : y > 0 ? 1 : 3);
