// The picture of a result that people share. Drawn by hand, so it looks the same everywhere.
import { ROLES, MAPS, WIN_WAVE } from "../defs.js";
import { waves } from "./records.js";
const BIG = '"Saira Stencil One", Impact, sans-serif', TEXT = '"Barlow Semi Condensed", system-ui, sans-serif';

export const headline = (m) => (m.won ? (m.held > WIN_WAVE ? `Made it to dawn, then held to wave ${m.held}` : "Made it to dawn") : m.held ? `Held for ${waves(m.held)}` : "The Hatch fell on wave 1");
export function drawCard(m, link) {
  const el = Object.assign(document.createElement("canvas"), { width: 1200, height: 630 }), c = el.getContext("2d");
  const say = (s, x, y, font, color, most) => { c.font = font; c.fillStyle = color; c.fillText(s, x, y, most); };
  c.fillStyle = "#14171f"; c.fillRect(0, 0, 1200, 630);
  // Hazard tape, like the ring round The Hatch.
  c.save(); c.beginPath(); c.rect(0, 0, 1200, 26); c.clip(); c.fillStyle = "#e9b824"; c.fillRect(0, 0, 1200, 26); c.fillStyle = "#2a2722";
  for (let x = -40; x < 1220; x += 52) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 26, 0); c.lineTo(x + 52, 26); c.lineTo(x + 26, 26); c.fill(); }
  c.restore();
  say("Hold the Hatch", 60, 92, `400 36px ${BIG}`, "#b9b19c");
  say(headline(m), 60, 182, `400 72px ${BIG}`, "#f7c12d", 1080);
  say(`${MAPS[m.map]?.name || MAPS.field.name}, ${m.kills} robots scrapped`, 60, 234, `500 32px ${TEXT}`, "#f3e7c9", 1080);
  // Real people first. Up to sixteen fit, in two columns.
  const crew = [...m.rows].sort((a, b) => !!a.bot - !!b.bot || b.kills - a.kills), people = crew.filter((r) => !r.bot).length, two = people > 6, helpers = crew.length - people, step = two ? 34 : 42;
  say("Crew", 60, 296, `700 26px ${TEXT}`, "#b9b19c");
  crew.slice(0, people).forEach((r, i) => {
    const x = 60 + (two && i > 7 ? 290 : 0), y = 336 + (two ? i % 8 : i) * step * (two ? 0.88 : 1);
    c.fillStyle = ROLES[r.role].color; c.beginPath(); c.arc(x + 8, y - 9, 8, 0, 7); c.fill();
    say(r.name, x + 28, y, `700 ${two ? 26 : 32}px ${TEXT}`, "#f3e7c9", two ? 240 : 480);
  });
  if (helpers) say(`and ${helpers} helper bot${helpers === 1 ? "" : "s"}`, 140, 296, `500 26px ${TEXT}`, "#b9b19c");
  m.awards.slice(0, 5).forEach((a, i) => {
    const y = 296 + i * 54;
    say(a.title, 660, y, `700 26px ${TEXT}`, "#f7c12d", 220);
    say(`${a.name}, ${a.value} ${a.unit}`, 890, y, `500 26px ${TEXT}`, "#f3e7c9", 250);
  });
  say(link, 60, 602, `700 28px ${TEXT}`, "#4fb7a8", 1080);
  return el;
}
