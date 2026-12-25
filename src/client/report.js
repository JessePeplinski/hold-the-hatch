// Tells the server when something breaks in this browser. Imported first, so it also hears errors while the game loads.
// No names or shelter codes go out: src/notes.js has the full list of what is kept.
const BUILD = typeof __BUILD__ === "string" ? __BUILD__ : "dev";
const URL_ = new URL("./api/oops", import.meta.url).href, KEY = "hatch-alive", MOST = 5;
const sent = new Set();
let where = () => ({}), secret = () => null;
const place = () => { try { return where(); } catch { return {}; } }; // the game may have broken before it got far enough to say

const clean = (s) => {
  const t = String(s ?? "").replace(/(?:https?|blob):\/*[^\s()]*\//g, ""), code = secret();
  return code ? t.replaceAll(code, "****") : t;
};
export function report(kind, message, stack, extra) {
  try {
    message = clean(message).slice(0, 300);
    const key = kind + message;
    if (sent.size >= MOST || sent.has(key)) return;
    sent.add(key);
    const body = JSON.stringify({ size: `${innerWidth}x${innerHeight}@${Math.round(devicePixelRatio * 10) / 10}`, touch: matchMedia("(pointer: coarse)").matches, minutes: performance.now() / 60000, ...place(), ...extra, kind, message, stack: clean(stack).slice(0, 1500), build: BUILD });
    if (!navigator.sendBeacon?.(URL_, body)) fetch(URL_, { method: "POST", body, keepalive: true }).catch(() => {});
  } catch {} // reporting must never be the thing that breaks the game
}
// getWhere: what is on screen right now. getCode: the shelter code, so it can be blanked out.
export function watch(getWhere, getCode) { where = getWhere; secret = getCode; }

const foreign = (s) => /-extension:\/\//.test(s || "");
addEventListener("error", (e) => { if (e.message && e.message !== "Script error." && !foreign(e.error?.stack) && !foreign(e.filename)) report("error", e.message, e.error?.stack || `${e.filename}:${e.lineno}:${e.colno}`); });
addEventListener("unhandledrejection", (e) => { const r = e.reason; if (!foreign(r?.stack)) report("promise", r?.message ?? r, r?.stack); });

// Phones kill a page that uses too much memory without telling it. A mark left behind by a game that never said goodbye gives that away.
const mark = { get() { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; } }, set(v) { try { v ? sessionStorage.setItem(KEY, JSON.stringify(v)) : sessionStorage.removeItem(KEY); } catch {} } };
const before = mark.get();
mark.set(null);
if (before) report("vanished", "The page died during a game", "", before);
const beat = () => { const w = place(); mark.set(!document.hidden && w.screen === "play" ? { ...w, minutes: performance.now() / 60000 } : null); };
setInterval(beat, 5000);
document.addEventListener("visibilitychange", beat);
addEventListener("pagehide", () => mark.set(null));
