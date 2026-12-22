// Regenerates public/og.jpg, the picture shown when an invite link is pasted in chat.
import { chromium } from "playwright";
const b = await chromium.launch({ channel: "chrome" });
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.goto(process.argv[2] || "http://localhost:8787");
await p.addStyleTag({ content: "#join,#stage{display:none!important}#home{grid-template-columns:1fr!important;grid-template-rows:1fr auto!important;margin:0;padding:0 0 40px 54px;max-width:none}#home::before{background:linear-gradient(0deg,rgba(20,23,31,.92),transparent 62%)!important}#home h1{font-size:104px;align-self:end!important}#home{grid-template-areas:'t' 'p'!important}.pitch{max-width:none!important;font-size:30px!important}" });
await p.evaluate(() => { document.querySelector('#home h1').textContent = 'Hold the Hatch'; const { demo: g } = window.__hatch(); g.wave = 9; g.phase = "rest"; g.timer = 0.01; g.event = null; g.dirs = [0]; g.scrap = 3000; g.step(0.05); for (let i = 0; i < 1500 && [...g.robots.values()].filter((e) => Math.hypot(e.x - 912, e.y - 912) < 270).length < 12; i++) g.step(0.05); });
await p.waitForTimeout(900);
await p.screenshot({ path: "public/og.jpg", type: "jpeg", quality: 86 });
await b.close();
