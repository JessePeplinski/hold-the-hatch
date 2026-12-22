// Suggests who should do each thing on the "Needs doing" list. Every browser works this out for itself from the
// same facts, so it must not depend on who is looking: no distances, no "me".

// Jobs best suited to each task, best first. Helper bots mostly pick their work the same way.
export const SUITS = {
  rack: ["builder", "armorer"], frames0: ["builder", "gunner", "armorer"], broken0: ["builder", "armorer", "gunner"], hurt0: ["builder", "armorer", "gunner"], weld: ["builder", "sparky"],
  frames1: ["sparky", "builder", "farmer"], broken1: ["sparky", "builder", "farmer"], hurt1: ["builder", "sparky", "farmer"],
  gen: ["sparky", "builder"], spark: ["sparky", "builder", "farmer"], guns: ["sparky", "builder"],
  press: ["armorer", "sparky", "builder"], ammo: ["armorer", "sparky", "medic"],
  beds: ["farmer", "medic"], harvest: ["farmer", "medic"], grow: ["farmer", "medic"], cook: ["farmer", "medic", "sparky"], hunt: ["gunner", "medic", "armorer"],
  dig: ["digger", "farmer", "sparky"], salvage: ["digger", "gunner", "armorer", "medic"], drop: ["gunner", "armorer", "medic"],
  breach: ["digger", "farmer", "builder"], tunnels: ["gunner", "digger", "armorer"], down0: ["medic", "armorer", "gunner"], down1: ["medic", "farmer", "digger"],
};
const fit = (key, role) => { const i = (SUITS[key] || []).indexOf(role); return i < 0 ? 9 : i; };
const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

// keys: tasks, most important first. crew: [{ id, role, bot }], only those able to work. Returns Map(key -> player id).
export function suggest(keys, crew) {
  const out = new Map(), all = [...crew].sort((a, b) => (a.id < b.id ? -1 : 1));
  if (!all.length) return out;
  for (const key of keys) {
    // The best-suited job gets it. Within a job, people come before bots, and each task sticks to one person.
    const best = Math.min(...all.map((p) => fit(key, p.role)));
    let able = all.filter((p) => fit(key, p.role) === best);
    if (able.some((p) => !p.bot)) able = able.filter((p) => !p.bot);
    out.set(key, able[hash(key) % able.length].id);
  }
  // Nobody real is left without a suggestion while a bot has one, or somebody else has two.
  const people = all.filter((p) => !p.bot), load = (id) => [...out.values()].filter((v) => v === id).length;
  for (const p of people) {
    if (load(p.id)) continue;
    const spare = keys.filter((k) => { const o = out.get(k); return !people.some((q) => q.id === o) || load(o) > 1; });
    if (spare.length) out.set(spare.reduce((a, k) => (fit(k, p.role) < fit(a, p.role) ? k : a)), p.id);
  }
  return out;
}
