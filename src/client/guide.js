// What newcomers are told: a one-minute overview before the game, then first steps in it. Words and targets only; main.js runs them.
import { W, T, ROLES, SKILLS, BUILD, WIN_WAVE, BUILD_TIME, FOOD } from "../defs.js";

// The overview. Six cards of about ten seconds, each with the live shelter behind it. `look` picks what the camera shows.
const kind = (V, ...ks) => [...V.structs.values()].find((s) => ks.includes(s.k) && s.done >= 1);
export const CARD_TIME = 10;
export const CARDS = [
  { title: "Keep The Hatch standing", pics: ["tower", "turret", "wall"], look: (V) => V.main,
    text: () => `Robots attack in waves, and each one is bigger. If The Hatch falls, the game is over. Hold through wave ${WIN_WAVE} and your crew wins. You get ${BUILD_TIME / 60} minutes to get ready first.` },
  { title: "Two levels, one shelter", pics: ["ladder", "garden", "gen"], look: (V) => V.main && { x: V.main.x, y: V.main.y, l: 1 },
    text: (touch) => `Up top is where you fight and build walls. Down below is where scrap, food and power come from. ${touch ? "Tap Go down" : "Press F"} beside The Hatch to switch.` },
  { title: "Scrap builds everything", pics: ["wall", "steel", "gate"], look: (V) => [...V.players.values()].find((p) => p.l === 1 && p.act) || kind(V, "press", "gen", "garden"),
    text: (touch) => `Dig underground for scrap. The whole crew shares it. ${touch ? "Tap Build, place something, then hold Work" : "Press B, place something, then hold E"} beside it to finish it.` },
  { title: "Find yourself a gun", pics: ["pistol", "rifle", "rack"], look: (V) => V.rackUp() || V.main,
    text: (touch) => `You start with only your fists. ${touch ? "Hold Work" : "Hold E"} by a glowing gun to take it, or build a weapon rack for ${BUILD.rack.cost} scrap. Every gun but the pistol reloads from the crew's shared ammo.` },
  { title: "Power and food", pics: ["gen", "tesla", "garden"], look: (V) => kind(V, "garden") || kind(V, "gen"),
    text: () => `Turrets and tesla coils need generators, and those go underground. Everyone eats ${FOOD.each} food when a wave starts, so keep the garden growing and search the town for more.` },
  { title: "Stick together", pics: ["band", "nade", "medbay"], look: (V) => V.main,
    text: (touch, role) => `You're the ${ROLES[role].name}. Your ability is ${SKILLS[role].name}${touch ? "" : ", on Q"}. Your tasks are at the top left. ${touch ? "Tap Ping, then the ground," : "Point and press V"} to show the crew something, and ${touch ? "hold Work" : "hold E"} to help up anyone who is down.` },
];

// First steps, in the order that suits your job. `done` is checked against what the game says you did.
const THING = { builder: "wall", gunner: "tower", digger: "wall", farmer: "garden", sparky: "gen", medic: "wall", armorer: "wall", cook: "stove" };
const near = (list, m) => list.reduce((a, o) => (!a || Math.hypot(o.x - m.x, o.y - m.y) < Math.hypot(a.x - m.x, a.y - m.y) ? o : a), null);
export const stepsFor = (role) => (ROLES[role].below ? ["move", "gun", "down", "dig", "build", "ping"] : ["move", "gun", "build", "down", "dig", "ping"]);
export const NAMES = { move: "Look around", gun: "Get a gun", down: "Go underground", dig: "Dig up some scrap", build: "Build something", ping: "Ping the map" };

// me: { x, y, l, role, own }, s: { moved, below, dug, built, pinged }. Returns the step's words and where to go for it.
export function help(step, V, me, touch, canLoot) {
  const work = touch ? "Hold Work" : "Hold E", then = touch ? "hold Work" : "hold E", hatch = V.main && { x: V.main.x, y: V.main.y, s: touch ? "Tap Go down here" : "F to go down" }, up = hatch && { ...hatch, s: touch ? "Tap Go up here" : "F to go up" };
  if (step === "move") return { text: touch ? "Drag the left stick to walk." : "Walk with WASD or the arrow keys." };
  if (step === "gun") {
    const rack = V.rackUp(), guns = V.strays.filter(canLoot), here = near(rack?.l === me.l ? [rack] : guns.filter((g) => g.l === me.l), me);
    if (here) return { text: here === rack ? `${touch ? "Tap Work" : "Press E"} at the weapon rack to take one.` : `Follow the arrow to a glowing gun, then ${then}.`, at: { x: here.x, y: here.y, s: "Gun" } };
    if (rack || guns.length) return { text: me.l ? "There is one up top. Go up at The Hatch." : "There is one buried below. Go down at The Hatch.", at: me.l ? up : hatch };
    return { text: `None left lying around. ${touch ? "Tap Build" : "Press B"} and place a weapon rack.` };
  }
  if (step === "down") return { text: `Go to The Hatch and ${touch ? "tap Go down" : "press F"}. Scrap, food and power are down there.`, at: hatch };
  if (step === "dig") {
    if (!me.l) return { text: "The scrap is below. Go down at The Hatch.", at: hatch };
    const cx = Math.floor(me.x / T), cy = Math.floor(me.y / T), seams = [];
    for (let y = Math.max(0, cy - 9); y <= Math.min(W - 1, cy + 9); y++) for (let x = Math.max(0, cx - 9); x <= Math.min(W - 1, cx + 9); x++) if ([2, 4].includes(V.terr[1][y * W + x])) seams.push({ x: (x + 0.5) * T, y: (y + 0.5) * T, s: "Scrap" });
    return { text: `${work} against the dirt to dig. Orange seams hold the most scrap.`, at: near(seams, me) };
  }
  if (step === "build") {
    const mine = near([...V.structs.values()].filter((s) => s.done < 1 && !s.ruin && s.k !== "breach" && s.l === me.l), me);
    if (mine && Math.hypot(mine.x - me.x, mine.y - me.y) < T * 7) return { text: `${work} beside the blueprint until it is finished.`, at: { x: mine.x, y: mine.y, s: work } };
    const k = THING[me.role], d = BUILD[k], name = d.name.toLowerCase();
    if (d.on === 1 && !me.l) return { text: `A ${name} goes underground. Go down at The Hatch first.`, at: hatch };
    if (d.on === 0 && me.l) return { text: `A ${name} goes up top. Go up at The Hatch first.`, at: up };
    return { text: `${touch ? "Tap Build" : "Press B"}, pick the ${name} and place it. Then ${then} beside it.` };
  }
  return { text: touch ? "Tap Ping, then tap the ground. Everyone sees the mark." : "Point at something and press V. Hold V to choose what to say." };
}
