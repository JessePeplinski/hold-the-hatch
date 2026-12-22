// Close-up art check: fast-forwards the title-screen game to busy moments. node test/shots.mjs [url]
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
await mkdir("shots", { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const shot = async (name, wave, robots, layer = 0, size = [1440, 810]) => {
  const p = await b.newPage({ viewport: { width: size[0], height: size[1] } });
  await p.goto(process.argv[2] || "http://localhost:8787");
  await p.addStyleTag({ content: "#home{display:none!important}" });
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
await Promise.all([shot("w4", 4, 7), shot("w7", 7, 14), shot("w10", 10, 14), shot("low", 4, 1, 1)]);
await b.close();
