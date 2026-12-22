// Close-up art check: fast-forwards the title-screen game to busy moments. node test/shots.mjs [url]
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
await mkdir("shots", { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const shot = async (name, wave, robots, layer = 0, size = [1440, 810]) => {
  const p = await b.newPage({ viewport: { width: size[0], height: size[1] } });
  await p.goto(process.argv[2] || "http://localhost:8787");
  await p.addStyleTag({ content: "#home{display:none!important}" });
  await p.evaluate(() => { const { R } = window.__hatch(); R.pace = () => {}; });
  await p.evaluate(([wave, robots, layer]) => {
    const { demo: g } = window.__hatch();
    g.wave = wave - 1; g.phase = "rest"; g.timer = 0.01; g.event = null;
    g.scrap = 3000;
    if (layer) for (const q of g.players.values()) if (q.role === "digger") q.stats.dug++;
    for (let i = 0; i < 1500 && !(g.phase === "wave" && [...g.robots.values()].filter((e) => Math.hypot(e.x - 912, e.y - 912) < 330).length >= robots); i++) g.step(0.05);
  }, [wave, robots, layer]);
  if (layer) await p.evaluate(() => { const { R } = window.__hatch(); Object.defineProperty(R.cam, "l", { get: () => 1, set() {} }); });
  await p.waitForTimeout(900);
  await p.screenshot({ path: `shots/${name}.png` });
  await p.close();
};
// Every robot, boss, animal and weapon side by side.
const lineup = async () => {
  const p = await b.newPage({ viewport: { width: 1440, height: 810 } });
  await p.goto(process.argv[2] || "http://localhost:8787");
  await p.addStyleTag({ content: "#home{display:none!important}" });
  await p.evaluate(async () => {
    const { demo: g, R } = window.__hatch(); R.pace = () => {};
    g.step = () => {}; g.robots.clear(); g.animals.clear(); g.phase = "build"; g.timer = 99;
    const kinds = ["scuttler", "runner", "mini", "saw", "bomber", "spitter", "shield", "welder", "driller", "splitter", "jammer", "mortar", "drone", "brute"], y0 = 912 + 190;
    kinds.forEach((k, i) => { const e = g.spawnRobot(k, 0, 912 - 400 + i * 62, y0); e.x = 912 - 400 + i * 62; e.y = y0; });
    ["watcher", "boss", "queen"].forEach((k, i) => { const e = g.spawnRobot(k, 0, 0, 0); e.x = 912 - 330 + i * 290; e.y = y0 + 105; });
    ["rabbit", "deer", "boar"].forEach((k, i) => g.addAnimal(k, 912 + 350 + i * 40, y0 + 90));
    g.robots.forEach((e) => { e.hp = e.max; }); g.delta(); g.fx = [];
    Object.defineProperty(R.cam, "y", { get: () => 912 + 200, set() {} });
  });
  await p.waitForTimeout(900); await p.screenshot({ path: "shots/lineup.png" }); await p.close();
};
await Promise.all([lineup(), shot("w3", 3, 5), shot("w6", 6, 12), shot("w9", 9, 10), shot("w10", 10, 14), shot("w12", 12, 9), shot("low", 4, 1, 1)]);
await b.close();
