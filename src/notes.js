// What the server writes down about finished games and browser errors. No names, shelter codes, chat or addresses.
import { ROLE_IDS } from "./defs.js";

const OOPS = ["error", "promise", "graphics", "vanished", "lost"];
const text = (v, max) => (typeof v === "string" ? v.slice(0, max) : undefined);
const num = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : undefined);
const word = (v) => (typeof v === "string" && /^[a-z]{1,12}$/.test(v) ? v : undefined);

// One line for a game. how: "fell", "won" (reached dawn, endless may follow) or "left" (everybody disconnected mid-game).
export function gameNote(g, how) {
  const all = [...g.players.values()], jobs = {};
  for (const r of ROLE_IDS) { const n = all.filter((p) => !p.bot && p.role === r).length; if (n) jobs[r] = n; }
  const hits = Object.entries(g.foes).sort((a, b) => b[1] - a[1]);
  return {
    note: "game", how, run: g.seed, map: g.map, wave: g.wave, phase: how === "left" ? g.phase : undefined, dawn: g.won,
    people: g.peak, helpers: all.filter((p) => p.bot).length, jobs, minutes: num(g.t / 60), event: g.event || undefined,
    // What hurt The Hatch most since the last wave began.
    killer: how === "fell" ? hits[0]?.[0] : undefined, foes: Object.fromEntries(hits.slice(0, 4).map(([k, v]) => [k, Math.round(v)])),
    hatch: Math.round((g.main.hp / g.main.max) * 100), scrap: g.scrap, food: g.food, ammo: g.ammo, power: [g.supply, g.demand], kills: g.kills, wrecked: g.wrecked,
  };
}

// "Safari 19 on iPhone" is all that is kept of the browser's description of itself.
export function device(ua = "") {
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Macintosh/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "other";
  for (const [name, find] of [["Edge", /Edg\w*\/(\d+)/], ["Samsung", /SamsungBrowser\/(\d+)/], ["Firefox", /(?:Firefox|FxiOS)\/(\d+)/], ["Chrome", /(?:Chrome|CriOS)\/(\d+)/], ["Safari", /Version\/(\d+).*Safari/]]) {
    const m = ua.match(find);
    if (m) return `${name} ${m[1]} on ${os}`;
  }
  return `other on ${os}`;
}

// A browser's error report, or null if it isn't one. Anybody can post here, so only known fields get through, cut to size.
export function oopsNote(raw, ua) {
  let m;
  try { m = JSON.parse(raw); } catch { return null; }
  if (!m || !OOPS.includes(m.kind)) return null;
  return {
    note: "oops", kind: m.kind, message: text(m.message, 300), stack: text(m.stack, 1500), build: text(m.build, 16), device: device(ua),
    screen: word(m.screen), map: word(m.map), wave: num(m.wave), layer: num(m.layer), touch: m.touch === true, size: text(m.size, 20), minutes: num(m.minutes),
  };
}
