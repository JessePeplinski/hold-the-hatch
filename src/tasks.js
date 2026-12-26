// Suggests who should do each thing on the "Needs doing" lists. Every browser works this out for itself from the
// same facts, so it must not depend on who is looking: no distances, no "me".

// Jobs best suited to each task, best first. This follows up and down in ROLES: whoever is fastest at it leads.
// A digit is the layer. Of the things people build, e is electrical (Sparky), g is a garden bed (Farmer) and k is a cookfire (Cook).
const BUILDS = ["builder", "armorer", "gunner"], BELOW = ["builder", "digger", "sparky"], WIRES = ["sparky", "builder"], BEDS = ["farmer", "builder", "cook"], FIRES = ["cook", "builder", "farmer"];
export const SUITS = {
  weld: ["builder", "sparky"],
  frames0: BUILDS, broken0: BUILDS, hurt0: BUILDS, frames1: BELOW, broken1: BELOW, hurt1: BELOW,
  frames0e: WIRES, broken0e: WIRES, hurt0e: WIRES, frames1e: WIRES, broken1e: WIRES, hurt1e: WIRES,
  frames1g: BEDS, broken1g: BEDS, hurt1g: BEDS, frames1k: FIRES, broken1k: FIRES, hurt1k: FIRES,
  gen: WIRES, spark: ["sparky", "builder", "farmer"], guns: WIRES,
  press: ["armorer", "builder", "sparky"], ammo: ["armorer", "sparky", "medic"],
  beds: ["farmer", "cook", "medic"], harvest: ["farmer", "cook", "medic"], grow: ["farmer", "cook", "medic"], cook: ["cook", "farmer", "medic"], hunt: ["cook", "gunner", "medic", "armorer"],
  dig: ["digger", "farmer", "sparky"], town: ["farmer", "gunner", "medic", "armorer"], salvage: ["digger", "gunner", "armorer", "medic"], drop: ["gunner", "armorer", "medic", "farmer"],
  breach: ["digger", "builder", "farmer"], tunnels: ["gunner", "digger", "armorer"], down0: ["medic", "armorer", "gunner"], down1: ["medic", "farmer", "digger"],
};
const PEOPLE = ["town"]; // helper bots never do these, so any person suited to it comes before a better suited bot
// What each job does when nothing else needs it, so nobody is ever without a task. Everyone in the job can share it.
export const DUTY = { builder: "fort", gunner: "guard", digger: "seam", farmer: "tend", sparky: "wire", medic: "heal", armorer: "arm", cook: "feed" };

const fit = (key, role) => { const i = (SUITS[key] || []).indexOf(role); return i < 0 ? 9 : i; };
const hash = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

// keys: tasks, most important first. crew: [{ id, role, bot }], only those able to work.
// Returns Map(key -> [player ids]), with a DUTY key for each job that would otherwise be idle.
export function suggest(keys, crew) {
  const out = new Map(), all = [...crew].sort((a, b) => (a.id < b.id ? -1 : 1)), roleOf = new Map(all.map((p) => [p.id, p.role]));
  if (!all.length) return out;
  for (const key of keys) {
    // The best-suited job gets it. Within a job, people come before bots, and each task sticks to one person.
    const real = PEOPLE.includes(key) ? all.filter((p) => !p.bot && fit(key, p.role) < 9) : [], from = real.length ? real : all;
    const best = Math.min(...from.map((p) => fit(key, p.role)));
    let able = from.filter((p) => fit(key, p.role) === best);
    if (able.some((p) => !p.bot)) able = able.filter((p) => !p.bot);
    out.set(key, [able[hash(key) % able.length].id]);
  }
  // Anyone left over takes a task off somebody busy, but never from a job that is better at it. Otherwise they do their own duty.
  const load = (id) => [...out.values()].filter((v) => v.includes(id)).length;
  for (const p of [...all.filter((q) => !q.bot), ...all.filter((q) => q.bot)]) {
    if (load(p.id)) continue;
    const spare = keys.filter((k) => { const [o] = out.get(k); return !(p.bot && PEOPLE.includes(k)) && load(o) > 1 && fit(k, p.role) <= fit(k, roleOf.get(o)); });
    if (spare.length) { out.set(spare.reduce((a, k) => (fit(k, p.role) < fit(a, p.role) ? k : a)), [p.id]); continue; }
    const duty = DUTY[p.role];
    if (duty) out.set(duty, [...(out.get(duty) || []), p.id]);
  }
  return out;
}

// The one task to show in the corner: trouble anywhere, then whatever is on your layer, then the rest.
export const topTask = (tasks, here) => tasks.find((t) => t.hot) || tasks.find((t) => t.l === here) || tasks[0];

// Sorts your tasks for the menu. tasks: [{ l, hot }]. Trouble first, but a layer with something for you
// always shows it. Returns [surface, underground].
export function shortlist(tasks, cap) {
  const rank = [...tasks.filter((t) => t.hot), ...tasks.filter((t) => !t.hot)], first = [0, 1].map((l) => rank.find((t) => t.l === l)).filter(Boolean);
  const keep = [...new Set([...first, ...rank])].slice(0, cap);
  return [0, 1].map((l) => rank.filter((t) => t.l === l && keep.includes(t)));
}
