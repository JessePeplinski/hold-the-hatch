// Sixteen scripted players in one real room: node test/load.mjs [url] [seconds]
const base = process.argv[2] || "http://localhost:8787", secs = +process.argv[3] || 25;
const { code } = await (await fetch(base + "/api/room", { method: "POST" })).json();
const ws = (i) => new Promise((ok, no) => {
  const s = new WebSocket(`${base.replace("http", "ws")}/api/room/${code}`), c = { s, gaps: [], bytes: 0, last: 0, x: 0, y: 0 };
  s.onopen = () => s.send(JSON.stringify(["hi", `load-${i}-${crypto.randomUUID()}`.slice(0, 40), "Load " + i, ["digger", "builder", "gunner", "sparky", "farmer", "medic", "armorer", "cook"][i % 8]]));
  s.onerror = () => no(new Error("socket failed"));
  s.onmessage = (e) => { const m = JSON.parse(e.data); c.bytes += e.data.length; if (m.k === "room") { c.id = m.you; c.room = m; ok(c); } if (m.k === "err") no(new Error(m.text)); if (m.k === "d") { const t = performance.now(); if (c.last) c.gaps.push(t - c.last); c.last = t; c.d = m; const p = m.P.find((q) => q[0] === c.id); if (p) (c.x = p[1]), (c.y = p[2]); } };
});
const all = []; for (let i = 0; i < 16; i++) all.push(await ws(i));
all[0].s.send('["start"]'); await new Promise((r) => setTimeout(r, 500));
for (const c of all) c.s.send('["r"]');
const t0 = performance.now(); for (const c of all) (c.gaps.length = 0), (c.bytes = 0);
const timer = setInterval(() => all.forEach((c, i) => { const a = performance.now() / 700 + i; c.s.send(JSON.stringify(["i", c.x + Math.cos(a) * 9, c.y + Math.sin(a) * 9, c.x + Math.cos(a) * 99, c.y + Math.sin(a) * 99, 1])); }), 50);
await new Promise((r) => setTimeout(r, secs * 1000)); clearInterval(timer);
const gaps = all.flatMap((c) => c.gaps).sort((a, b) => a - b), q = (f) => gaps[Math.floor(gaps.length * f)].toFixed(0), d = all[3].d;
console.log(`${code}: ${all.filter((c) => c.s.readyState === 1).length}/16 connected, wave ${d.w} (${d.ph}), ${d.P.length} players, ${d.E.length} robots`);
console.log(`updates every ${q(0.5)}ms median, ${q(0.95)}ms p95, ${q(0.99)}ms p99 | ${(all.reduce((a, c) => a + c.bytes, 0) / 16 / (performance.now() - t0)).toFixed(1)} KB/s per player`);
for (const c of all) c.s.close();
process.exit(d.P.length === 16 && d.w >= 1 && +q(0.95) < 250 ? 0 : 1);
