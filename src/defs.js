// Shared constants. The server, the bots and the browser all read these.
export const W = 57; // tiles per side, both layers
export const T = 32; // world units per tile
export const MID = 28; // centre tile of the bunker
export const SIZE = W * T;
export const MAX_PLAYERS = 16;
export const BUILD_TIME = 120;
export const REST_TIME = 45;
export const VOTE_TIME = 18;
export const WIN_WAVE = 10; // hold through this one, Titan and all, and the crew has won. After that it is endless.

// Every game is the same field with The Hatch in the middle and an abandoned town around it (town.js). A map adds one thing on top.
export const MAPS = {
  field: { name: "Crossroads", text: "An abandoned town stands around the shelter. Search the buildings for supplies." },
  river: { name: "River", text: "A river cuts off one side. Robots on foot can only cross at the three bridges." },
  ruins: { name: "Ruins", text: "The oldest part of town, with four broken buildings close to the shelter. Robots have to go around the walls." },
  outpost: { name: "Second hatch", text: "An old escape hatch still works, out past your walls, with rich scrap under it." },
};
export const MAP_IDS = Object.keys(MAPS);
// Garden beds: food per harvest, seconds to grow alone, and seconds of tending that does the same job.
export const CROP = { food: 6, grow: 160, tend: 80 };
// Crew meal: cook one raw meat for every two people and the whole crew gets this for the next wave.
// Food is for the whole crew. Everyone eats `each` when a wave starts. With `goal` in stock they are well fed, and eat all of
// it but one plain meal, so the bonus never leaves them hungry next time. One or two people need double. Bigger crews grow far
// more than that, so they need four meals each, and two more every wave.
export const FOOD = { each: 2, hp: 25, goal: (crew, wave) => crew * 2 * (crew > 2 ? 2 + 2 * wave : 2) };
export const MEAL = { per: 0.5, min: 2, dmg: 1.2, hurt: 0.85, text: "+20% weapon damage, 15% less damage taken" };
// How waves ramp up. Wave 1 is the same as ever, then every wave adds more robots, tougher ones and faster ones.
export const RAMP = {
  count: (n, crew) => 1 + Math.min(1.5, 0.14 * (n - 1)) * Math.min(1, (crew + 1) / 4), // times as many robots, easing in for one or two people
  health: (n) => 1.1 ** (n - 1),
  speed: (n) => 1 + Math.min(0.35, 0.035 * (n - 1)), // not bosses
  // Wave 10 is mostly its Titan. Wave 11 brings about as many as wave 8 did, and waves 13 and 14 build back up from there.
  ease: (n) => ({ 11: 0.58, 12: 0.6, 13: 0.55, 14: 0.65 })[n] || 1,
  swarm: 1.3, // a swarm is at most this many times the robots the wave would have had. Runners are cheap, so the budget alone buys far more
};
export const BREACH_WAVE = 2; // the first time robots dig in, before drillers turn up
export const REACH = 1.9 * T;
export const PLACE_REACH = 7 * T;
export const PLAYER_R = 9;
export const PLAYER_SPEED = 152;

// up and down: what each job is best at on the surface and underground. Everyone has both, and nothing is lost by switching layers.
// below: a newcomer in this job is shown the underground first. Everyone starts on the surface.
export const ROLES = {
  builder: { name: "Builder", color: "#f2a33a", up: "Builds and repairs twice as fast", down: "Seals breaches twice as fast", below: 0 },
  gunner: { name: "Gunner", color: "#e8604c", up: "50% more weapon damage", down: "Hits slow robots in the tunnels", below: 0 },
  digger: { name: "Digger", color: "#b98cf0", up: "Salvages wrecks, trees and walls 2.5x faster", down: "Digs 2.5x faster", below: 1 },
  farmer: { name: "Farmer", color: "#8fce5a", up: "Double food from shelves and supply drops", down: "Double harvests, tends beds twice as fast", below: 1 },
  sparky: { name: "Sparky", color: "#4fc4e8", up: "Wires turrets, coils and solar 2.5x faster", down: "Builds and fixes generators 2.5x faster", below: 1 },
  medic: { name: "Medic", color: "#f4f0e4", up: "Revives 3x faster, slowly heals nearby friends", down: "Med bays heal twice as fast beside them", below: 0 },
  armorer: { name: "Armorer", color: "#f27fb2", up: "Nearby crew reload 30% faster, finds 50% more ammo", down: "Runs the ammo press twice as fast", below: 0 },
  cook: { name: "Cook", color: "#6d8dff", up: "Butchers faster, with extra meat", down: "Cooks twice as fast, 50% more food from meat", below: 1 },
};
export const ROLE_IDS = Object.keys(ROLES);
// One thing each job can do, then wait for. Q takes the item out (hold is its model) and a click uses it. The numbers are in SKILL.
export const SKILLS = {
  builder: { name: "Toolbox", cd: 45, hold: "toolkit", text: "Mend one thing, or set it down to mend all near it" },
  gunner: { name: "Ammo drum", cd: 45, hold: "drum", text: "Double fire rate and free ammo, for one person" },
  digger: { name: "Dynamite", cd: 40, hold: "dynamite", text: "Throw it to hurt and stun robots, and fill tunnels" },
  farmer: { name: "Seed bag", cd: 40, hold: "seedbag", text: "Throw it to grow thorns that slow and cut robots" },
  sparky: { name: "Battery", cd: 45, hold: "battery", text: "One turret or coil fires far faster, even with no power" },
  medic: { name: "Med bag", cd: 50, hold: "band", text: "Give it to a friend, or set it down to heal everyone near" },
  armorer: { name: "Ammo crate", cd: 50, hold: "ammobox", text: "25% more damage for a friend, or for all near it" },
  cook: { name: "Stew pot", cd: 60, hold: "stewpot", text: "Heals and halves damage, for a friend or all near it" },
};
export const SKILL = {
  // near, share, main and time: a toolbox on the ground mends that share of everything near it, spread over that long. one: what mending a single thing by hand gives it.
  patch: { near: 4 * T, share: 0.4, main: 0.05, time: 10, one: 0.5 }, rapid: { time: 6, cd: 0.5 },
  cave: { reach: 6 * T, wait: 0.7, r: 2.3 * T, fill: 1.6 * T, dmg: 110, stun: 3 },
  bramble: { reach: 7 * T, wait: 0.35, r: 2.4 * T, time: 9, dps: 20, slow: 0.4 },
  charge: { time: 10, speed: 2.5 },
  // What people hold: reach to a friend, how close to them you have to point, how far it can be set down, and the shorter wait for giving it to one person.
  kit: { reach: 3 * T, aim: 30, drop: 3 * T, cd: 20 },
  // supply: how much health is in a bag for a crew of n. Getting somebody up uses `up` of it. give and stand: health for a friend you treat yourself, hurt or down. aura: what a Medic heals a second just by being near.
  heal: { r: 2.6 * T, time: 30, hps: 10, raise: 4, supply: (n) => 120 + 20 * n, up: 50, give: 70, stand: 50, below: 0.9, aura: 2 },
  // dmg: how much harder guns hit within r of a crate, for as long as it stays. gift: how long it lasts for a friend you hand it to.
  hot: { r: 2.6 * T, stay: 30, gift: 15, dmg: 1.25 },
  // One bowl for each person who comes by while the pot is there.
  stew: { r: 2.6 * T, stay: 30, time: 8, heal: 40, hurt: 0.5 },
};
// How far each job's item goes from your hands, and how wide it works there.
export const KIT_REACH = { digger: SKILL.cave.reach, farmer: SKILL.bramble.reach };
export const KIT_AREA = { builder: SKILL.patch.near, digger: SKILL.cave.r, farmer: SKILL.bramble.r, medic: SKILL.heal.r, armorer: SKILL.hot.r, cook: SKILL.stew.r };
export const ZONES = ["heal", "bramble", "crate", "tools", "stew"];
export const BUFFS = ["rapid", "hot", "tough"]; // sent as bits, in this order
// Cook: speed is how fast they work a cookfire, food is how much more they get out of each piece of meat. cut and meat are for butchering: how fast, and how much extra.
export const COOK = { speed: 2, food: 1.5, cut: 1.6, meat: 1 };
// Gunner: robots they hit underground move at `slow` speed for `time` seconds. Bosses don't.
export const GUNNER = { slow: 0.6, time: 1.5 };
export const FARMER = { loot: 2 }; // times the food from anything they open
export const MEDIC = { bay: 2 }; // times the healing from a med bay they stand beside
// Armorer: load speeds up reloading for them and anyone within near, press is their speed there, cost is what grenades cost them, and loot is how much more ammo they get out of whatever they open.
export const ARMORER = { load: 1.3, near: 4 * T, press: 2, cost: 0.75, loot: 1.5 };

// How a survivor looks. Purely cosmetic: the job owns the shirt colour, so a medic always reads as a medic.
// A look travels as one index per row, in this order. Only ever add to the end of a list, or saved looks change.
export const LOOK = {
  hat: [["helmet", "Miner helmet"], ["beanie", "Beanie"], ["cap", "Ball cap"], ["cowboy", "Cowboy hat"], ["weld", "Welding mask"], ["army", "Army helmet"], ["hair", "No hat"]],
  face: [["plain", "Plain"], ["beard", "Beard"], ["glasses", "Glasses"], ["bandana", "Bandana"]],
  pack: [["bedroll", "Bedroll"], ["toolbox", "Toolbox"], ["tank", "Propane tank"], ["charm", "Lucky charm"]],
  color: [["#e5483a", "Red"], ["#f2913a", "Orange"], ["#f7c12d", "Yellow"], ["#6fae45", "Green"], ["#3fb2b0", "Teal"], ["#4a7fd6", "Blue"], ["#d86aa8", "Pink"], ["#ece5d3", "White"]],
  skin: [["#f6d3b3", "Lightest"], ["#f0c49a", "Light"], ["#d9a06f", "Medium"], ["#a86f45", "Tan"], ["#7a4c30", "Dark"], ["#54331f", "Darkest"]],
  hair: [["#241b17", "Black"], ["#5b3820", "Brown"], ["#a8502a", "Red"], ["#dfb35c", "Blond"], ["#b9b6b0", "Gray"], ["#5a78d8", "Blue"]],
};
export const LOOK_KEYS = Object.keys(LOOK);
export const cleanLook = (v) => (Array.isArray(v) && v.length === LOOK_KEYS.length && v.every((n, i) => Number.isInteger(n) && n >= 0 && n < LOOK[LOOK_KEYS[i]].length) ? v : null);
export const randomLook = (rand = Math.random) => LOOK_KEYS.map((k) => Math.floor(rand() * LOOK[k].length));
// The same name always gets the same look, so helper bots keep theirs without sending it.
const looks = new Map();
export function lookFor(name) {
  if (!looks.has(name)) {
    let h = 2166136261;
    for (const c of name) h = Math.imul(h ^ c.codePointAt(0), 16777619);
    looks.set(name, randomLook(() => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }));
  }
  return looks.get(name);
}

// Solar panels: power each makes, seconds of daylight that fill its battery, and seconds a full one lasts at night with
// everything it makes in use. Day is any time there is no wave on.
export const SOLAR = { make: 4, fill: 35, last: 60 };

// solid: 2 blocks everyone, 1 blocks robots only, 0 blocks nobody
// on: 0 surface, 1 underground, 2 either, 3 occupies both layers at once
export const BUILD = {
  main: { name: "The Hatch", hp: 2400, solid: 2, on: 3 },
  wall: { name: "Barricade", cost: 6, hp: 150, time: 1.1, solid: 2, on: 2, tip: "Blocks robots, but breaks fast. Drag to place a line. Hold E at a finished one to upgrade it." },
  steel: { name: "Steel wall", cost: 18, hp: 460, time: 2.4, solid: 2, on: 2, from: "wall", tip: "Three times tougher. Upgraded from a finished barricade." },
  blast: { name: "Blast wall", cost: 45, hp: 1100, time: 4.5, solid: 2, on: 2, from: "steel", tip: "The toughest wall there is. Upgraded from a finished steel wall." },
  gate: { name: "Gate", cost: 14, hp: 260, time: 2, solid: 1, on: 0, tip: "A door in your wall. The crew walks through, robots can't." },
  // post: what standing in it multiplies, your reach, the damage you do and the damage you take.
  tower: { name: "Guard tower", cost: 30, hp: 320, time: 4, solid: 1, on: 0, post: { reach: 1.6, dmg: 1.6, hurt: 0.5 }, tip: "Climb in to shoot much further and hit harder. Hold E at a finished one to upgrade it." },
  tower2: { name: "Steel tower", cost: 50, hp: 560, time: 5, solid: 1, on: 0, from: "tower", post: { reach: 1.7, dmg: 1.8, hurt: 0.4 }, tip: "Tougher, with better cover. Upgraded from a finished guard tower." },
  tower3: { name: "Fortress tower", cost: 90, hp: 950, time: 7, solid: 1, on: 0, from: "tower2", post: { reach: 1.8, dmg: 2, hurt: 0.3 }, tip: "The best cover and the best view there is. Upgraded from a finished steel tower." },
  // gun: damage a shot, seconds between shots, and reach in tiles out the front and everywhere else.
  turret: { name: "Turret", cost: 45, hp: 170, time: 5, solid: 2, on: 2, power: 2, gun: { dmg: 7, every: 0.5, far: 8.5, near: 5.5 }, tip: "Shoots robots by itself, furthest the way it faces, and further on a wall or tower. Hold E at a finished one to upgrade it." },
  turret2: { name: "Twin turret", cost: 70, hp: 240, time: 6, solid: 2, on: 2, power: 2, from: "turret", gun: { dmg: 8, every: 0.38, far: 9, near: 6 }, tip: "Two barrels, more damage and more reach. Upgraded from a finished turret." },
  turret3: { name: "Heavy turret", cost: 120, hp: 340, time: 8, solid: 2, on: 2, power: 2, from: "turret2", gun: { dmg: 11, every: 0.36, far: 10, near: 7 }, tip: "The best turret there is. Upgraded from a finished twin turret." },
  // zap: damage to each robot, seconds between zaps, robots hit, and reach in tiles to the first one and from each to the next.
  tesla: { name: "Tesla coil", cost: 95, hp: 200, time: 8, solid: 2, on: 0, power: 4, zap: { dmg: 23, every: 1.4, hits: 4, reach: 5.2, jump: 2.8 }, tip: "Zaps a few robots at once by itself, and reaches further on a wall or tower. Hold E at a finished one to upgrade it." },
  tesla2: { name: "Chain coil", cost: 100, hp: 280, time: 9, solid: 2, on: 0, power: 4, from: "tesla", zap: { dmg: 27, every: 1.3, hits: 5, reach: 5.6, jump: 2.9 }, tip: "Hits harder and jumps to one more robot. Upgraded from a finished tesla coil." },
  tesla3: { name: "Thunder coil", cost: 140, hp: 380, time: 11, solid: 2, on: 0, power: 4, from: "tesla2", zap: { dmg: 32, every: 1.2, hits: 6, reach: 6, jump: 3 }, tip: "Jumps through a whole crowd. Upgraded from a finished chain coil." },
  mine: { name: "Mine", cost: 9, hp: 20, time: 0.7, solid: 0, on: 2, tip: "Blows up once when a robot steps on it." },
  garden: { name: "Garden bed", cost: 18, hp: 90, time: 3, solid: 0, on: 1, tip: "Grows food. The crew eats when each wave starts. Save up extra and everyone gets +25 health for the wave. Run short and everyone is slower and stops healing by themselves. Hold E at it to speed it up and pick it." },
  gen: { name: "Generator", cost: 40, hp: 160, time: 5, solid: 2, on: 1, tip: "Powers turrets, tesla coils, med bays and workshops. If it sparks, hold E at it to fix it." },
  solar: { name: "Solar panel", cost: 25, hp: 90, time: 3, solid: 2, on: 0, tip: "Makes power by day and charges its own battery. At night the battery covers what your generators can't, until it runs flat. It never sparks, but robots can reach it." },
  stove: { name: "Cookfire", cost: 15, hp: 110, time: 2, solid: 2, on: 1, tip: "Cooks the raw meat hunters bring to The Hatch. Cook enough and the whole crew is stronger for a wave." },
  press: { name: "Ammo press", cost: 30, hp: 150, time: 4, solid: 2, on: 1, tip: "Turns scrap into ammo for the whole crew, so your guns don't run dry. It works slowly by itself. Hold E at it to go five times faster." },
  medbay: { name: "Med bay", cost: 35, hp: 140, time: 5, solid: 0, on: 1, power: 1, tip: "Heals anyone who stands close to it. Twice as fast with a Medic there." },
  shop: { name: "Workshop", cost: 70, hp: 200, time: 7, solid: 2, on: 1, power: 2, tip: "Makes everyone's guns hit 15% harder. You can stack up to 3. Craft bandages and grenades here too." },
  ladder: { name: "Escape hatch", cost: 35, hp: 260, time: 5, solid: 1, on: 3, tip: "Another way up and down, besides The Hatch. Dig out the spot underneath first." },
  breach: { name: "Breach", hp: 100, solid: 0, on: 3 },
};
export const KINDS = Object.keys(BUILD);
// Tiers: a build with a "from" is an upgrade of that one, and only costs the difference.
export const NEXT = Object.fromEntries(KINDS.filter((k) => BUILD[k].from).map((k) => [BUILD[k].from, k]));
export const rootOf = (k) => (BUILD[k]?.from ? rootOf(BUILD[k].from) : k); // what it started as: "turret3" is a "turret"
export const worth = (k) => BUILD[k].cost + (BUILD[k].from ? worth(BUILD[k].from) : 0); // all the scrap that went into it
export const isWall = (k) => rootOf(k) === "wall" || k === "gate";

// Terrain codes. 0 is open floor on either layer.
export const TERR = {
  1: { name: "dirt", time: 0.75, scrap: 0.34 },
  2: { name: "scrap seam", time: 1.6, scrap: 4 },
  3: { name: "bedrock" },
  4: { name: "rich seam", time: 2.8, scrap: 12 },
  5: { name: "old-world cache", time: 2.5, scrap: 35, food: 8, ammo: 30 },
  6: { name: "dead tree", time: 1.4, scrap: 3 },
  7: { name: "rock", time: 2, scrap: 5 },
  8: { name: "wreck", time: 2.6, scrap: 14 },
  10: { name: "water" },
  11: { name: "ruin wall", time: 2.4, scrap: 3 },
  // The town
  12: { name: "wall", time: 2.4, scrap: 3 },
  13: { name: "shelves", time: 1.2, scrap: 2, food: 4 },
  14: { name: "ammo locker", time: 1.6, scrap: 4, ammo: 25 },
  15: { name: "medicine cabinet", time: 1.2, scrap: 2, band: 1 },
  16: { name: "tool chest", time: 1.6, scrap: 16 },
  17: { name: "old furniture", time: 0.9, scrap: 4 },
  18: { name: "water tower", time: 5, scrap: 30 },
  19: { name: "street lamp", time: 1, scrap: 4 },
  20: { name: "fence", time: 0.6, scrap: 2 },
  21: { name: "fuel pump", time: 1.6, scrap: 10 },
  9: { name: "supply drop", time: 1.2, scrap: 60, food: 10, ammo: 40 },
};

export const BOTS = {
  scuttler: { hp: 34, speed: 54, dmg: 9, rate: 0.8, r: 9, cost: 1, from: 1, scrap: 1 },
  runner: { hp: 20, speed: 98, dmg: 6, rate: 0.6, r: 7, cost: 1.1, from: 2, scrap: 1 },
  spitter: { hp: 46, speed: 44, dmg: 13, rate: 1.5, r: 10, cost: 2, from: 4, scrap: 2, range: 7.8 },
  driller: { hp: 95, speed: 48, dmg: 14, rate: 0.8, r: 12, cost: 4, from: 4, scrap: 4 },
  bomber: { hp: 58, speed: 74, dmg: 95, rate: 1, r: 10, cost: 2.2, from: 3, scrap: 2 },
  brute: { hp: 270, speed: 33, dmg: 42, rate: 1.3, r: 16, cost: 7, from: 5, scrap: 7 },
  drone: { hp: 38, speed: 72, dmg: 8, rate: 1, r: 9, cost: 2.6, from: 6, scrap: 2, range: 3.4, fly: true },
  boss: { name: "The Colossus", hp: 1400, speed: 26, dmg: 85, rate: 1.6, r: 34, cost: 0, from: 99, scrap: 60, boss: true },
  saw: { hp: 42, speed: 76, dmg: 13, rate: 0.35, r: 10, cost: 2.2, from: 4, scrap: 2 },
  shield: { hp: 80, speed: 40, dmg: 16, rate: 1, r: 12, cost: 3, from: 5, scrap: 3 },
  splitter: { hp: 85, speed: 46, dmg: 14, rate: 1, r: 13, cost: 3.4, from: 5, scrap: 2 },
  mini: { hp: 14, speed: 104, dmg: 5, rate: 0.6, r: 6, cost: 1, from: 99, scrap: 1 },
  welder: { hp: 60, speed: 46, dmg: 6, rate: 1, r: 10, cost: 3, from: 6, scrap: 4 },
  mortar: { hp: 75, speed: 34, dmg: 55, rate: 4.2, r: 12, cost: 4, from: 7, scrap: 4 },
  jammer: { hp: 70, speed: 42, dmg: 6, rate: 1, r: 11, cost: 4, from: 7, scrap: 5 },
  watcher: { name: "The Watcher", hp: 760, speed: 105, dmg: 16, rate: 0.7, r: 30, cost: 0, from: 99, scrap: 50, boss: true, fly: true },
  worm: { name: "The Scrapworm", hp: 1500, speed: 112, dmg: 20, rate: 0.5, r: 19, cost: 0, from: 99, scrap: 80, boss: true, fly: true },
  seg: { hp: 9999, speed: 0, dmg: 11, rate: 0.8, r: 15, cost: 0, from: 99, scrap: 0, fly: true },
  queen: { name: "The Tin Queen", hp: 1900, speed: 80, dmg: 14, rate: 0.7, r: 36, cost: 0, from: 99, scrap: 100, boss: true, fly: true },
};
export const BOT_KINDS = Object.keys(BOTS);

// What the crew votes on after each wave. The ones marked `once` change how the crew plays and can only be taken one time.
// Every vote has at least one of those while any are left. The rest add up, three times at most.
export const UPGRADES = [
  { id: "live", once: true, name: "Live wire", text: "Upgraded walls near a powered coil shock robots" },
  { id: "rats", once: true, name: "Tunnel rats", text: "Hit 60% harder underground, but part of every wave tunnels in" },
  { id: "slugs", once: true, name: "Scrap rounds", text: "Out of ammo? Guns load scrap and hit 40% harder" },
  { id: "stand", once: true, name: "Last stand", text: "Turrets and coils fire faster as The Hatch gets hurt" },
  { id: "mines", once: true, name: "Pop-up mines", text: "Mines come back 25 seconds after going off" },
  { id: "turret", name: "Overclocked turrets", text: "Turrets and coils +25% damage" },
  { id: "wall", name: "Rebar", text: "New and standing defenses +25% health" },
  { id: "gen", name: "Fat fuses", text: "Generators +3 power, fewer sparks" },
  { id: "salvage", name: "Scrap magnets", text: "+30% scrap from everything" },
  { id: "patch", name: "Emergency weld", text: "The Hatch is repaired by 50% right now" },
];
export const PLAN = {
  live: { near: 6, every: 0.4, jump: 1.5 }, // tiles from the coil, seconds between shocks from one wall, and tiles it jumps to the next robot
  rats: { dmg: 1.6, share: 0.2, most: 14, kinds: ["scuttler", "runner", "brute", "bomber", "splitter"] }, // share of a wave that digs in, and who can
  slugs: { per: 3, floor: 40, dmg: 1.4 }, // ammo from one scrap, and the scrap it never touches
  stand: { most: 1 }, // extra fire rate with The Hatch nearly gone
  mines: { back: 25 },
};

export const EVENTS = {
  fog: { name: "Ash fog", text: "You can barely see past your lantern." },
  storm: { name: "Static storm", text: "All power output is halved this wave." },
  swarm: { name: "Swarm", text: "Nothing but runners. So many runners." },
  acid: { name: "Acid rain", text: "Surface defenses corrode all wave." },
};

export const CHAT_MAX = 120; // longest typed chat message
export const CALLOUTS = ["Help here!", "Need scrap!", "Need food!", "Fix the power!", "They're underground!", "Nice work!", "Need ammo!"];
// Marks people put on the map for the crew. `look` is what you get when you point at nothing in particular.
export const PINGS = {
  look: { text: "Look here", color: "#f3e7c9" },
  robots: { text: "Robots here", color: "#ff6a58" },
  build: { text: "Build here", color: "#f7c12d" },
  fix: { text: "Fix this", color: "#ffa64a" },
  scrap: { text: "Scrap here", color: "#dd9a5e" },
  gun: { text: "Gun here", color: "#8fe8ff" },
  help: { text: "Help here", color: "#a6e06b" },
};
export const PING_LIFE = 8; // seconds. Each person has one mark at a time
// What the leaderboard counts, in the order the server sends it.
export const SCORES = [["kills", "Kills"], ["dug", "Scrap mined"], ["built", "Built"], ["fixed", "Repaired"], ["food", "Food"], ["revived", "Revives"]];
export const DIRS = ["NORTH", "EAST", "SOUTH", "WEST"];

// Mini bosses come every third wave, in this order, then around again. After wave 15 they come in pairs.
// Every fifth wave is a Titan: a boss the crew has already met, three times the size. When both land on one wave, the Titan brings one along.
export const BOSSES = ["watcher", "boss", "worm", "queen"];
export const BOSS_EVERY = 3, TITAN_EVERY = 5;
// hp, dmg and speed multiply the boss's own, and a small crew faces less of the extra health, but never under twice. body: how much of its size hurts to touch. rest: extra seconds to get ready.
// limit: a wave never ends by the clock before this many seconds while a Titan stands.
export const TITAN = { size: 3, hp: { watcher: 16, boss: 9, worm: 3.2, queen: 2.4 }, crew: (n) => Math.min(1, (n * n) / 36), crowd: (n) => 60 + 30 * n, dmg: 1.7, speed: 0.75, body: 0.6, stages: 4, rest: 30, limit: 480, health: 20, weld: 0.25 };
export function bossesFor(n) {
  const titan = n > 0 && n % TITAN_EVERY === 0 ? BOSSES[(n / TITAN_EVERY - 1) % 4] : null;
  if (n < 1 || n % BOSS_EVERY) return { titan, minis: [] };
  const turn = n / BOSS_EVERY - 1, minis = [BOSSES[turn % 4], BOSSES[(turn + 1) % 4]];
  return { titan, minis: titan ? [minis.find((k) => k !== titan)] : minis.slice(0, n > 15 ? 2 : 1) };
}
export const bossName = (k, titan) => (titan ? BOTS[k].name.replace("The ", "Titan ") : BOTS[k].name);

// One shared pool feeds every gun. The press underground turns scrap into ammo by itself, and much faster with someone working it.
// start: per person when the game begins. scrap buys make rounds, in auto seconds alone or time seconds with a hand.
// Alone it stops at idle rounds a person and never takes the last floor scrap. A person can fill it to cap each.
export const AMMO = { start: 25, scrap: 4, make: 30, auto: 8, time: 2, idle: 50, floor: 40, cap: 100, late: 25 };
// look: how many tiles right click slides the view, and how much it zooms in.
// pierce: robots one shot goes through. chill: seconds a hit slows a robot for, bosses aside. walk: your speed with it in your hands.
// chain: how many robots one bolt can jump between, and how many tiles each jump reaches. It ignores shields.
// blast: how wide it explodes. lob: thrown in an arc, at this speed.
// mag: shots before a reload. use: pool ammo each shot costs. load: seconds to reload.
export const WEAPONS = {
  rifle: { name: "Rifle", dmg: 16, cd: 0.22, mag: 24, use: 1, load: 1.5, range: 9, look: [4, 1.15], tip: "Reliable at any range." },
  shotgun: { name: "Shotgun", dmg: 11, cd: 0.75, mag: 6, use: 2, load: 1.8, range: 5.5, look: [1, 1.1], pellets: 7, spread: 0.4, tip: "Brutal up close." },
  smg: { name: "Buzzgun", dmg: 9.5, cd: 0.1, mag: 40, use: 1, load: 1.7, range: 7.5, look: [2.5, 1.1], spread: 0.12, tip: "Sprays fast. Good for crowds." },
  sniper: { name: "Long rifle", dmg: 92, cd: 1, mag: 5, use: 3, load: 2.2, range: 15, look: [9, 1.25], pierce: 4, tip: "Punches through a line of robots." },
  flamer: { name: "Flamethrower", dmg: 7, cd: 0.1, mag: 60, use: 1, load: 2.4, range: 4.2, look: [1, 1.1], cone: 0.38, tip: "Burns everything in front of you." },
  rocket: { name: "Rocket tube", dmg: 120, cd: 1.6, mag: 1, use: 10, load: 2, range: 11, look: [5, 1], blast: 64, tip: "Slow, loud, solves problems." },
  revolver: { name: "Revolver", dmg: 44, cd: 0.55, mag: 6, use: 2, load: 1.9, range: 8.5, look: [3.5, 1.15], pierce: 2, tip: "Six heavy shots. Each goes through two robots." },
  nailer: { name: "Nail gun", dmg: 9, cd: 0.14, mag: 30, use: 1, load: 1.5, range: 6.5, look: [2, 1.1], spread: 0.06, chill: 1.2, tip: "Nails robots' feet down. Every hit slows them." },
  lmg: { name: "Machine gun", dmg: 14, cd: 0.11, mag: 100, use: 1, load: 3.6, range: 9, look: [4, 1.1], spread: 0.14, walk: 0.85, tip: "A hundred rounds. Heavy, so you walk slower." },
  launcher: { name: "Grenade launcher", dmg: 60, cd: 0.7, mag: 6, use: 4, load: 2.8, range: 9, look: [4, 1.05], blast: 50, lob: 330, tip: "Six small blasts, one after another." },
  arc: { name: "Tesla gun", dmg: 13, cd: 0.28, mag: 24, use: 2, load: 2, range: 6.5, look: [2, 1.1], chain: [4, 2.6], tip: "Lightning jumps between robots and ignores shields." },
  // Everyone starts with a pistol, and hits things by hand when their gun is out of ammo.
  pistol: { name: "Pistol", dmg: 13, cd: 0.32, mag: 12, use: 1, load: 1.1, range: 7.5, look: [2.5, 1.1], tip: "Everybody starts with one." },
  fists: { name: "Fists", dmg: 9, cd: 0.4, range: 1.5, cone: 0.8, melee: true, tip: "All you have when the ammo runs out." },
};
export const GUNS = Object.keys(WEAPONS);
// Better guns can only be found. Heavy ones are rarer.
const BASIC = ["rifle", "shotgun", "smg", "sniper", "revolver", "nailer"], HEAVY = ["flamer", "rocket", "lmg", "launcher", "arc"];
export const BETTER = [...BASIC, ...HEAVY];
export const SLOTS = ["pistol", ...BETTER]; // the order they sit in your hands
export const HANDS = 2; // guns one person can carry: one in hand, one on their back
// Better guns lying about when the game starts, one for every `per` people and at least `min`. Every second one is in a town
// building. The rest are close by, on the surface or buried around the shelter, `out` tiles away.
// wait: seconds a gun lies there before a helper bot may take it. max: how many can lie about at once.
export const LOOT = { per: 1, min: 4, out: [[9, 15], [7, 10]], near: ["rifle", "shotgun", "smg", "revolver", "nailer"], town: ["sniper", "smg", "revolver", "nailer", "flamer", "rocket", "lmg", "launcher", "arc"], wait: 30, max: 40 };
// Guns hidden in the world, by terrain code: how likely, whether it can be a heavy one, and one for every `per` people.
export const FINDS = { 5: { odds: 0.35, heavy: true }, 8: { odds: 0.15 }, 9: { odds: 1, heavy: true, per: 4 }, 14: { odds: 0.35 } };
export const GUN_POOLS = { basic: BASIC, heavy: HEAVY };
export const heavyOdds = (wave) => Math.min(0.6, 0.1 + 0.06 * wave); // more and more likely
export const GEAR = {
  nade: { name: "Grenade", cost: 12, max: 6, tip: "Throw with G." },
  band: { name: "Bandage", cost: 8, max: 6, free: 2, tip: "Heal with H, or speed up a revive." },
};
// What a grenade or bandage costs somebody in this job.
export const priceOf = (k, role) => Math.ceil(GEAR[k].cost * (role === "armorer" && k !== "band" ? ARMORER.cost : 1));
export const NADE = { reach: 8 * T, r: 78, dmg: 115, fuse: 0.75 };

export const ANIMALS = {
  rabbit: { name: "rabbit", hp: 8, meat: 1, speed: 128, r: 6 },
  deer: { name: "deer", hp: 40, meat: 3, speed: 124, r: 11 },
  boar: { name: "boar", hp: 95, meat: 4, speed: 118, r: 11, dmg: 15 },
};
export const ANIMAL_KINDS = Object.keys(ANIMALS);
export const MEAT_MAX = 8;
export const JUMP = 0.55; // seconds in the air
