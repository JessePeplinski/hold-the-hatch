// Your best results, kept in this browser. One for each size of crew, counting only real people.
const KEY = "hatch-records";
export const SIZES = [[1, "playing solo"], [2, "as a duo"], [4, "with 3 or 4 people"], [8, "with 5 to 8 people"], [16, "with 9 or more people"]];
export const sizeOf = (people) => SIZES.findIndex(([most]) => people <= most) + 1 || SIZES.length;
const whole = (v) => Number.isInteger(v) && v >= 0;

export function load(store) {
  let r;
  try { r = JSON.parse(store.get(KEY)); } catch {}
  const best = {};
  for (let k = 1; k <= SIZES.length; k++) { const b = r?.best?.[k]; if (b && whole(b.held) && whole(b.kills)) best[k] = b; }
  return { best, wins: whole(r?.wins) ? r.wins : 0, lastWin: r?.lastWin ?? null };
}
const beats = (a, b) => !b || a.held > b.held || (a.held === b.held && a.kills > b.kills);

// Saves a result. The same game can come by more than once: at the win, when it ends, and after a reload.
// `run` names the game, `from` is the wave you joined on. Only people who were there from the start set records.
export function save(store, m, run, from) {
  const all = load(store), size = sizeOf(m.people || 1), old = all.best[size], late = from > 0;
  if (late) return { size, late, best: old, isNew: false, was: null, wins: all.wins };
  const mine = { held: m.held, kills: m.kills, map: m.map, run };
  if (beats(mine, old)) all.best[size] = { ...mine, was: old ? (old.run === run ? old.was : old.held) : null };
  if (m.won && all.lastWin !== run) { all.wins++; all.lastWin = run; }
  store.set(KEY, JSON.stringify(all));
  const best = all.best[size];
  return { size, late, best, isNew: best.run === run && m.held > 0, was: best.run === run ? best.was : null, wins: all.wins };
}
export const waves = (n) => `${n} wave${n === 1 ? "" : "s"}`;
