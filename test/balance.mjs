// Plays whole games with helper bots only: node test/balance.mjs [runs]
import { World } from "../src/sim.js";
import { ROLE_IDS } from "../src/defs.js";
const runs = +process.argv[2] || 3;
for (const n of process.argv[3] ? [+process.argv[3]] : [1, 4, 8, 16]) {
  const waves = [];
  let worst = 0, total = 0, steps = 0, bytes = 0, note = "";
  for (let s = 0; s < runs; s++) {
    const g = new World(s * 77 + n);
    for (let i = 0; i < n; i++) g.addPlayer("b" + i, "Bot " + i, ROLE_IDS[i % ROLE_IDS.length], true);
    g.begin();
    let w = 0;
    while (g.phase !== "over" && g.wave < 25 && g.t < 7200) {
      const a = performance.now();
      g.step(0.05);
      const d = performance.now() - a;
      worst = Math.max(worst, d); total += d; steps++;
      if (steps % 2 === 0) bytes = Math.max(bytes, JSON.stringify(g.delta()).length);
      if (g.wave !== w) { w = g.wave; if (!s) { const c = {}; for (const q of g.structs.values()) if (q.done >= 1) c[q.k] = (c[q.k] || 0) + 1; note += `\n    w${w} scrap ${g.scrap} food ${g.food} pw ${g.supply}/${g.demand} hatch ${g.main.hp | 0} t ${g.t | 0} wrecked ${g.wrecked} queue ${g.queue.length} ${JSON.stringify(c)}`; } }
    }
    waves.push(g.wave);
  }
  console.log(`${n} bots: reached waves ${waves} | step avg ${(total / steps).toFixed(3)}ms worst ${worst.toFixed(1)}ms | biggest packet ${bytes}b${note}`);
}
