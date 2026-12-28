import { addTown, SUPPLIES } from "./town.js";
import {
  W, T, MID, SIZE, ROLES, SKILLS, KIT_REACH, KIT_AREA, SKILL, ZONES, BUFFS, BUILD, SOLAR, KINDS, NEXT, rootOf, worth, isWall, TERR, BOTS, BOT_KINDS, UPGRADES, PLAN, EVENTS, DIRS,
  SCORES, RAMP, TITAN, bossesFor, bossName, WEAPONS, GUNS, BETTER, HANDS, LOOT, GUN_POOLS, heavyOdds, FINDS, GEAR, NADE, ANIMALS, ANIMAL_KINDS, MEAT_MAX, AMMO, ARMORER, COOK, GUNNER, FARMER, MEDIC, priceOf, JUMP, CROP, BREACH_WAVE, MEAL, FOOD,
  BUILD_TIME, REST_TIME, VOTE_TIME, WIN_WAVE, MAPS, REACH, PLACE_REACH, PLAYER_R, PLAYER_SPEED,
} from "./defs.js";
import { at, solid, slide, onTop } from "./grid.js";
import { updateBoss } from "./bosses.js";
import { think } from "./bots.js";

const mid = (c) => (c + 0.5) * T;
const CENTER = mid(MID);
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const r1 = (v) => Math.round(v * 10) / 10;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class World {
  constructor(seed = 1, map = "field") {
    this.rand = rng(seed);
    this.seed = seed;
    this.map = Object.hasOwn(MAPS, map) ? map : "field";
    this.places = []; // the town: [kind, x, y, w, h, walls it started with, then its doors]
    this.bridges = []; // tiles where the river can be crossed
    this.won = false; // the crew held through WIN_WAVE
    this.peak = 0; // the most real people here at once
    this.t = 0;
    this.players = new Map();
    this.structs = new Map();
    this.robots = new Map();
    this.animals = new Map();
    this.bullets = [];
    this.zones = []; // med bags, ammo crates and brambles
    this.later = []; // things in flight: grenades, shells, rockets
    this.herd = 0;
    this.fielded = 1;
    this.nextId = 1;
    this.terr = [new Uint8Array(W * W), new Uint8Array(W * W)];
    this.dug = [new Float32Array(W * W), new Float32Array(W * W)];
    this.grid = [new Int32Array(W * W), new Int32Array(W * W)];
    this.over = [new Int32Array(W * W), new Int32Array(W * W)]; // turrets and coils bolted on top of a wall or tower
    this.flow = [new Float32Array(W * W), new Float32Array(W * W)];
    this.flowDirty = true;
    this.flowAt = -1;
    this.dirtyS = new Set();
    this.gone = [];
    this.dirtyT = [];
    this.fx = [];
    this.news = [];
    this.scrap = 0;
    this.food = 0;
    this.ammo = 0; // shared by every gun
    this.stew = 0; // meat cooked toward the next crew meal
    this.feast = false; // the crew ate one for this wave
    this.wellFed = false; // plenty of food when this wave started
    this.meat = 0; // raw meat the hunters have handed over, waiting to be cooked
    this.supply = 0; // what generators and solar panels make right now
    this.firm = 0; // the part of it that comes from generators, so it lasts all night
    this.demand = 0;
    this.phase = "build";
    this.timer = BUILD_TIME;
    this.wave = 0;
    this.kills = 0;
    this.wrecked = 0;
    this.foes = {}; // damage to The Hatch since the last wave began, by who did it
    this.foe = null; // the robot acting right now
    this.queue = [];
    this.dirs = [];
    this.event = null;
    this.vote = null;
    this.taken = {}; // upgrades so far: id -> how many times
    this.strays = []; // guns lying in the world, some still under dirt
    this.mods = { turret: 1, wall: 1, gen: 0, salvage: 1 };
    this.jam = []; // the jammers about
    this.repairDebt = 0;
    this.generate();
    this.planWave();
  }

  pick(a) { return a[Math.floor(this.rand() * a.length)]; }

  // ---------- map ----------
  generate() {
    const [top, low] = this.terr;
    for (let cy = 0; cy < W; cy++) for (let cx = 0; cx < W; cx++) {
      const i = cy * W + cx, d = Math.max(Math.abs(cx - MID), Math.abs(cy - MID));
      const edge = cx < 1 || cy < 1 || cx > W - 2 || cy > W - 2;
      low[i] = edge ? 3 : d <= 4 ? 0 : 1;
      if (d > 8 && !edge) {
        const v = this.rand();
        top[i] = v < 0.028 ? 6 : v < 0.04 ? 7 : v < 0.048 ? 8 : 0;
      }
    }
    const blob = (code, n, min, size) => {
      for (let k = 0; k < n; k++) {
        let cx, cy;
        do {
          cx = 3 + Math.floor(this.rand() * (W - 6));
          cy = 3 + Math.floor(this.rand() * (W - 6));
        } while (Math.max(Math.abs(cx - MID), Math.abs(cy - MID)) < min);
        for (let j = 0; j < size; j++) {
          const i = cy * W + cx;
          if (low[i] === 1) low[i] = code;
          cx = clamp(cx + Math.floor(this.rand() * 3) - 1, 2, W - 3);
          cy = clamp(cy + Math.floor(this.rand() * 3) - 1, 2, W - 3);
        }
      }
    };
    blob(3, 16, 9, 9);
    blob(2, 46, 6, 6);
    blob(4, 16, 11, 3);
    blob(5, 12, 9, 1);
    // A few wrecks close to home so the first minute on the surface has something to do.
    for (let k = 0; k < 7; k++) {
      const a = this.rand() * 6.28, d = 7 + this.rand() * 4;
      top[Math.round(MID + Math.sin(a) * d) * W + Math.round(MID + Math.cos(a) * d)] = 8;
    }
    this.main = this.addStruct("main", 2, MID, MID, true);
    if (this.map === "river") this.addRiver();
    else if (this.map === "ruins") this.addRuins();
    else if (this.map === "outpost") this.addOutpost();
    this.places.push(...addTown(this, rng(this.seed ^ 0x70747))); // its own dice
  }
  addPlace(k, x0, y0, w, h, doors) {
    let walls = 0; for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (this.terr[0][y * W + x] === 11) walls++;
    this.places.push([k, x0, y0, w, h, walls, ...doors]);
  }
  // Three tiles wide, winding past one side of the shelter, always outside a normal ring of walls.
  addRiver() {
    const top = this.terr[0], side = Math.floor(this.rand() * 4), bend = this.rand() * 6.28, spread = 13 + Math.floor(this.rand() * 4);
    for (let a = 0; a < W; a++) {
      const off = 15 + Math.round(2 * Math.sin(a * 0.16 + bend)), bridge = [0, -spread, spread].some((b) => Math.abs(a - MID - b) <= 1);
      for (let d = off - 3; d <= off + 3; d++) {
        const [cx, cy] = side === 0 ? [a, MID - d] : side === 1 ? [MID + d, a] : side === 2 ? [a, MID + d] : [MID - d, a], i = cy * W + cx, wet = Math.abs(d - off) <= 1;
        if (bridge) { top[i] = 0; if (wet) this.bridges.push(i); } // and nothing in the way at either end
        else if (wet) top[i] = 10;
      }
    }
  }
  // One broken building in each corner, clear of the roads, with a way in on two sides.
  addRuins() {
    const top = this.terr[0];
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const w = 3 + Math.floor(this.rand() * 2), h = 3, x0 = MID + sx * (12 + Math.floor(this.rand() * 4)), y0 = MID + sy * (12 + Math.floor(this.rand() * 4));
      for (let y = -h; y <= h; y++) for (let x = -w; x <= w; x++) {
        const side = Math.abs(x) === w || Math.abs(y) === h, corner = Math.abs(x) === w && Math.abs(y) === h;
        const door = (Math.abs(x) <= 1 && y === -sy * h) || (Math.abs(y) <= 1 && x === -sx * w);
        top[(y0 + y) * W + x0 + x] = side && !door && (corner || this.rand() > 0.22) ? 11 : 0;
      }
      for (const [x, y] of [[-1, 1], [1, -1]]) top[(y0 + y) * W + x0 + x] = 8;
      // Whole walls by the corners, so nothing found there seals off a gap.
      for (const a of [-1, 1]) for (const b of [-1, 1]) top[(y0 + b * (h - 1)) * W + x0 + a * w] = top[(y0 + b * h) * W + x0 + a * (w - 1)] = 11;
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]], turn = Math.floor(this.rand() * 4);
      [13, 14, 16].forEach((code, n) => { const [x, y] = corners[(n + turn) % 4]; top[(y0 + y * (h - 1)) * W + x0 + x * (w - 1)] = code; });
      this.addPlace("ruin", x0 - w, y0 - h, w * 2 + 1, h * 2 + 1, [x0 - 0.5, y0 - sy * h, x0 - sx * w, y0 - 0.5]);
    }
  }
  // A working escape hatch in the corner of a broken building, over a small room dug into rich ground.
  addOutpost() {
    const [top, low] = this.terr, sx = this.rand() < 0.5 ? -1 : 1, sy = this.rand() < 0.5 ? -1 : 1;
    const x0 = MID + sx * (11 + Math.floor(this.rand() * 4)), y0 = MID + sy * (11 + Math.floor(this.rand() * 4));
    for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) {
      const i = (y0 + y) * W + x0 + x, far = Math.max(Math.abs(x), Math.abs(y));
      const door = (Math.abs(x) <= 1 && y === -3 * sy) || (Math.abs(y) <= 1 && x === -3 * sx);
      top[i] = far === 3 && !door ? 11 : 0;
      low[i] = far <= 1 ? 0 : far === 2 ? ((x * 2 + y * 3) % 3 ? 2 : 4) : 1;
    }
    low[(y0 + 3 * sy) * W + x0] = 5;
    top[(y0 + 2 * sy) * W + x0 + 2 * sx] = 14; top[(y0 + 2 * sy) * W + x0 - 2 * sx] = 16;
    this.addStruct("ladder", 2, x0, y0, true);
    this.addPlace("bunker", x0 - 3, y0 - 3, 7, 7, [x0 - 0.5, y0 - 3 * sy, x0 - 3 * sx, y0 - 0.5]);
  }

  setTerr(l, i, v) {
    this.terr[l][i] = v;
    this.dug[l][i] = 0;
    this.dirtyT.push([l, i, v]);
    this.flowDirty = true;
  }

  cellsOf(s) {
    if (s.k !== "main") return [s.cy * W + s.cx];
    const out = [];
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) out.push((s.cy + y) * W + s.cx + x);
    return out;
  }
  layersOf(s) { return s.l === 2 ? [0, 1] : [s.l]; }
  addStruct(k, l, cx, cy, built, by, rot = 0, mnt = false) {
    const max = Math.round(BUILD[k].hp * (k === "main" || k === "breach" ? 1 : this.mods.wall));
    const s = { id: this.nextId++, k, l, cx, cy, x: mid(cx), y: mid(cy), max, hp: built ? max : 1, done: built ? 1 : 0, grow: 0, spark: 0, cd: this.rand(), ruin: 0, up: 0, by, rot, mnt };
    this.structs.set(s.id, s);
    if (mnt) this.over[l][cy * W + cx] = s.id;
    else for (const ly of this.layersOf(s)) for (const i of this.cellsOf(s)) this.grid[ly][i] = s.id;
    this.dirtyS.add(s);
    this.flowDirty = true;
    return s;
  }
  mountOn(s) { return !s.mnt && s.l !== 2 ? this.structs.get(this.over[s.l][s.cy * W + s.cx]) : undefined; }
  removeStruct(s) {
    const up = this.mountOn(s);
    if (up) this.removeStruct(up);
    if (s.mnt) this.over[s.l][s.cy * W + s.cx] = 0;
    else for (const ly of this.layersOf(s)) for (const i of this.cellsOf(s)) if (this.grid[ly][i] === s.id) this.grid[ly][i] = 0;
    this.structs.delete(s.id);
    this.dirtyS.delete(s);
    this.gone.push(s.id);
    this.flowDirty = true;
  }

  // ---------- players ----------
  addPlayer(id, name, role, bot = false) {
    const p = {
      id, name, role: ROLES[role] ? role : "builder", bot, l: 0, x: 0, y: 0, aim: 0, hp: 100, max: 100, warp: 0,
      down: 0, bleed: 0, rev: 0, cd: 0, well: 0, fed: true, gun: "pistol", mag: {}, slugs: new Set(), load: 0, loading: null, own: new Set(["pistol"]), nade: 2, band: 2, meat: 0, heal: 0, air: 0, jumped: 0, tossed: 0, hop: 0, fresh: false, charge: 0, act: null, prog: 0, hurt: 0, away: false, ready: false,
      inp: { x: 0, y: 0, ax: 0, ay: 0, fire: false, work: false }, rest: 0, kit: false, buff: { rapid: 0, hot: 0, tough: 0 }, // rest: seconds until Q works again. kit: holding their job's item instead of a gun
      stats: { kills: 0, built: 0, fixed: 0, dug: 0, food: 0, revived: 0, damage: 0 },
    };
    p.from = this.wave; // the wave they joined on
    this.players.set(id, p);
    if (!bot) this.peak = Math.max(this.peak, [...this.players.values()].filter((q) => !q.bot && !q.away).length);
    if (this.wellFed) this.feed(p, FOOD.hp);
    this.spawn(p, 0);
    return p;
  }
  spawn(p, layer) {
    for (let k = 0; k < 40; k++) {
      const a = this.rand() * 6.28;
      p.l = layer;
      p.x = CENTER + Math.cos(a) * T * 2.9;
      p.y = CENTER + Math.sin(a) * T * 2.9;
      if (!solid(this, layer, at(p.x, p.y))) break;
    }
    p.inp.x = p.x;
    p.inp.y = p.y;
    p.hp = p.max;
    p.heal = 0;
    p.down = 0;
    p.rev = 0;
    p.warp++;
  }
  get crew() { let n = 0; for (const p of this.players.values()) if (!p.away) n++; return n; }

  speedOf(p) { return PLAYER_SPEED * (p.fed ? 1 : 0.82) * (p.down || p.kit ? 1 : WEAPONS[p.gun].walk || 1); }

  command(p, m) {
    const [c, a, b, d] = m;
    if (c === "i") {
      const n = m.slice(1, 6);
      if (n.length < 5 || !n.every(Number.isFinite)) return;
      p.inp.x = clamp(n[0], 0, SIZE);
      p.inp.y = clamp(n[1], 0, SIZE);
      p.inp.ax = clamp(n[2], -SIZE, SIZE * 2);
      p.inp.ay = clamp(n[3], -SIZE, SIZE * 2);
      p.inp.fire = !!(n[4] & 1);
      p.inp.work = !!(n[4] & 2);
      return;
    }
    if (this.phase === "over" || this.phase === "won") return;
    if (c === "v" && this.vote && this.vote.cards[a]) { this.vote.by.set(p.id, a); this.vote.dirty = true; return; }
    if (c === "r" && this.phase !== "wave") { p.ready = !p.ready; return; }
    if (p.down) return;
    if (["b", "w", "l", "n", "h", "g", "k"].includes(c)) p.kit = false; // anything else that takes hands puts it away
    if (c === "b") this.place(p, a, b, d, m[4]);
    else if (c === "o") this.rotate(p, a, b);
    else if (c === "j") this.jump(p);
    else if (c === "q") this.skill(p, a);
    else if (c === "u") this.useKit(p, a, b);
    else if (c === "l") this.reload(p, true);
    else if (c === "n") this.toss(p);
    else if (c === "h") this.bandage(p);
    else if (c === "w") { if (p.own.has(a)) p.gun = a; }
    else if (c === "g") this.craft(p, a);
    else if (c === "x") this.dismantle(p, a, b);
    else if (c === "f") {
      // The browser is a step ahead of us, so someone just reaching the hatch gets a moment to arrive.
      p.hop = this.t + 0.3;
      this.useHatch(p);
    }
  }

  canPlace(p, k, cx, cy) {
    const def = Object.hasOwn(BUILD, k) && BUILD[k];
    if (!def || !def.cost || !Number.isInteger(cx) || !Number.isInteger(cy)) return "Can't build that";
    if (cx < 1 || cy < 1 || cx > W - 2 || cy > W - 2) return "Out of bounds";
    if (dist(p.x, p.y, mid(cx), mid(cy)) > PLACE_REACH) return "Too far away";
    if (def.on === 0 && p.l !== 0) return "Surface only";
    if (def.on === 1 && p.l !== 1) return "Underground only";
    const i = cy * W + cx;
    for (const l of def.on === 3 ? [0, 1] : [p.l]) {
      if (this.terr[l][i] === 10) return "Can't build on water";
      if (k === "solar" && this.places.some(([, x, y, w, h]) => cx >= x && cx < x + w && cy >= y && cy < y + h)) return "Needs open sky";
      if (this.terr[l][i]) return def.on === 3 ? (l ? "Dig out the spot below first" : "Something is in the way up top") : "Clear the spot first";
      const s = this.structs.get(this.grid[l][i]);
      if (def.from) {
        const t = this.tierSpot(k, l, i);
        if (!t) return `Needs a finished ${BUILD[def.from].name.toLowerCase()}`;
        if (t.up) return "Already being upgraded";
        continue;
      }
      if (s && this.mountable(k, l, i)) continue;
      if ([this.structs.get(this.over[l][i]), s].some((q) => q && q.done >= 1 && rootOf(q.k) === k && !NEXT[q.k] && BUILD[q.k].from)) return "Already fully upgraded";
      if (s && !s.ruin) return "Something is already there";
    }
    if (this.scrap < def.cost) return "Not enough scrap";
    return null;
  }
  // Turrets and coils can sit on a finished wall or tower that has nothing on it yet.
  mountable(k, l, i) {
    const s = this.structs.get(this.grid[l][i]);
    return (k === "turret" || k === "tesla") && !!s && s.done >= 1 && (rootOf(s.k) === "wall" || !!BUILD[s.k].post) && !this.over[l][i];
  }
  // The finished thing on this tile that k is the next tier of, whether it stands on the ground or on a wall.
  tierSpot(k, l, i) {
    return [this.over[l][i], this.grid[l][i]].map((id) => this.structs.get(id)).find((s) => s && s.k === BUILD[k].from && s.done >= 1) || null;
  }
  place(p, k, cx, cy, rot) {
    const no = this.canPlace(p, k, cx, cy);
    if (no) { this.fx.push(["no", p.id, no]); return null; }
    const def = BUILD[k], i = cy * W + cx, mnt = def.on !== 3 && this.mountable(k, p.l, i);
    if (def.from) {
      // An upgrade never opens a gap: the old wall stands, and the old turret shoots, until it is finished. Progress lives in grow.
      const s = this.tierSpot(k, p.l, i);
      s.up = 1; s.grow = 0;
      this.scrap -= def.cost;
      this.dirtyS.add(s);
      this.fx.push(["put", p.l, s.x, s.y]);
      return s;
    }
    if (![0, 1, 2, 3].includes(rot)) {
      const wall = (n) => isWall(this.structs.get(this.grid[p.l][n])?.k);
      rot = k === "gate" && (wall(i - W) || wall(i + W)) ? 1 : 0;
    }
    for (const l of def.on === 3 ? [0, 1] : [p.l]) {
      const s = this.structs.get(this.grid[l][i]);
      if (s && !mnt) this.removeStruct(s);
    }
    this.scrap -= def.cost;
    this.fx.push(["put", p.l, mid(cx), mid(cy)]);
    return this.addStruct(k, def.on === 3 ? 2 : p.l, cx, cy, false, p.id, rot, mnt);
  }
  rotate(p, cx, cy) {
    if (!Number.isInteger(cx) || !Number.isInteger(cy) || cx < 0 || cy < 0 || cx >= W || cy >= W) return;
    const i = cy * W + cx, s = this.structs.get(this.over[p.l][i]) || this.structs.get(this.grid[p.l][i]);
    if (!s || !BUILD[s.k].cost || dist(p.x, p.y, s.x, s.y) > PLACE_REACH) return;
    s.rot = (s.rot + 1) % 4;
    this.dirtyS.add(s);
  }
  jump(p) {
    if (p.air > 0 || this.t < p.jumped) return;
    p.air = JUMP + 0.06; // a touch longer than the browser shows, to absorb network jitter
    p.jumped = this.t + JUMP + 0.12;
    this.fx.push(["jump", p.l, r1(p.x), r1(p.y), p.id]);
  }
  // Where a throw lands: capped by range, and by the tunnel wall underground.
  aimSpot(p, max) {
    const a = Math.atan2(p.inp.ay - p.y, p.inp.ax - p.x), want = Math.min(max, dist(p.inp.ax, p.inp.ay, p.x, p.y));
    let d = want;
    if (p.l === 1) for (let k = 12; k < want; k += 10) if (this.terr[1][at(p.x + Math.cos(a) * k, p.y + Math.sin(a) * k)]) { d = Math.max(0, k - 10); break; }
    return [clamp(p.x + Math.cos(a) * d, 0, SIZE), clamp(p.y + Math.sin(a) * d, 0, SIZE)];
  }
  get mealNeed() { return Math.max(MEAL.min, Math.ceil(this.crew * MEAL.per)); }
  power(p) { return (this.taken.rats && p.l === 1 ? PLAN.rats.dmg : 1) * (this.feast ? MEAL.dmg : 1) * (p.buff.hot > this.t ? SKILL.hot.dmg : 1) * (p.role === "gunner" ? 1.5 : 1) * (1 + 0.15 * (this.shops || 0)); }
  // ---------- job abilities ----------
  // Q takes their job's item out, or puts it away at no cost. A click uses it.
  skill(p, on) {
    if (p.down || p.away || p.rest > 0) return false;
    p.kit = on === undefined ? !p.kit : !!on; p.kitFor = p.role;
    if (p.kit) p.load = 0;
    return p.kit;
  }
  spent(p, wait, x = p.x, y = p.y) { p.rest = wait; this.fx.push(["skill", p.l, r1(x), r1(y), p.id, p.role]); }
  // Who or what somebody holding their item is pointing at, if it would do them any good. The browser asks this too.
  kitFriend(p, ax, ay) {
    const { role } = p;
    let best = null, bd = role === "sparky" ? 1e9 : SKILL.kit.aim;
    const see = (o, far = 0) => { const d = dist(ax, ay, o.x, o.y) + far; if (d < bd) (bd = d), (best = o); };
    if (role === "digger" || role === "farmer") return null;
    // The gun nearest your cursor. Down below with none around, the wires carry it to one up top.
    if (role === "sparky") { for (const s of this.structs.values()) if ((BUILD[s.k].gun || BUILD[s.k].zap) && s.done >= 1 && !s.hot) see(s, s.l === p.l ? 0 : 1e5); return best; }
    if (role === "builder") { for (const s of this.structs.values()) if (s.k !== "main" && this.worn(s, p.l) && s.hp < s.max * 0.95 && dist(p.x, p.y, s.x, s.y) <= SKILL.kit.reach) see(s); return best; }
    for (const q of this.players.values()) {
      if (q.id === p.id || q.l !== p.l || q.away || dist(p.x, p.y, q.x, q.y) > SKILL.kit.reach) continue;
      if (role === "medic" ? !q.down && q.hp >= q.max * SKILL.heal.below : q.down || (role !== "cook" && !WEAPONS[q.gun].mag)) continue;
      see(q);
    }
    return best;
  }
  // Where it would land. Things that are set down never end up inside something solid.
  kitSpot(p) {
    const [x, y] = this.aimSpot(p, KIT_REACH[p.role] || SKILL.kit.drop), d = dist(p.x, p.y, x, y);
    if (KIT_REACH[p.role]) return [x, y];
    for (let k = d; k > 0; k -= 6) { const sx = p.x + ((x - p.x) * k) / d, sy = p.y + ((y - p.y) * k) / d; if (!solid(this, p.l, at(sx, sy))) return [sx, sy]; }
    return [p.x, p.y];
  }
  // Says why not, when using it there would be a waste. The browser asks this too.
  kitNo(p, who, x, y) {
    if (p.role === "sparky" && !who) return "Build a turret or tesla coil first";
    if (p.role === "builder" && !who && ![...this.structs.values()].some((s) => this.mends(s, p.l, x, y))) return "Nothing there needs mending";
    return null;
  }
  useKit(p, ax, ay) {
    if (!p.kit || p.down || p.away || p.rest > 0 || !Number.isFinite(ax) || !Number.isFinite(ay)) return false;
    p.inp.ax = clamp(ax, -SIZE, SIZE * 2); p.inp.ay = clamp(ay, -SIZE, SIZE * 2);
    const who = this.kitFriend(p, p.inp.ax, p.inp.ay), [x, y] = this.kitSpot(p), no = this.kitNo(p, who, x, y);
    if (no) { if (p.bot) p.kit = false; else this.fx.push(["no", p.id, no]); return false; } // still in their hands
    p.kit = false;
    this[`use_${p.role}`](p, who, x, y);
    return true;
  }
  // Something set down that works on whoever or whatever is near it.
  setDown(p, k, x, y, time, more) { this.zones.push({ k, l: p.l, x, y, r: KIT_AREA[p.role], t: time, time, by: p, ...more }); this.spent(p, SKILLS[p.role].cd, x, y); }
  use_medic(p, q, x, y) {
    if (!q) { const full = SKILL.heal.supply(this.crew); return this.setDown(p, "heal", x, y, SKILL.heal.time, { left: full, full }); }
    if (q.down) this.raise(q, p, SKILL.heal.stand);
    else { q.hp = Math.min(q.max, q.hp + SKILL.heal.give); this.fx.push(["+", q.l, r1(q.x), r1(q.y), "PATCHED UP", "heal"]); }
    this.spent(p, SKILL.kit.cd, q.x, q.y);
  }
  use_armorer(p, q, x, y) {
    if (!q) return this.setDown(p, "crate", x, y, SKILL.hot.stay);
    this.loadUp(q, SKILL.hot.gift);
    this.spent(p, SKILL.kit.cd, q.x, q.y);
  }
  // Their guns hit harder for a while. It never stacks, and adds no ammo.
  loadUp(q, time) {
    if (q.buff.hot <= this.t) this.fx.push(["+", q.l, r1(q.x), r1(q.y), "HOT LOADS", "scrap"]);
    q.buff.hot = Math.max(q.buff.hot, this.t + time);
  }
  use_cook(p, q, x, y) {
    if (!q) return this.setDown(p, "stew", x, y, SKILL.stew.stay, { fed: new Set() });
    this.serve(q);
    this.spent(p, SKILL.kit.cd, q.x, q.y);
  }
  serve(q) {
    q.buff.tough = this.t + SKILL.stew.time;
    if (q.hp < q.max) q.heal = Math.max(q.heal, SKILL.stew.heal);
    this.fx.push(["+", q.l, r1(q.x), r1(q.y), "STEW!", "food"]);
  }
  // Standing, on that layer, and not at full health.
  worn(s, l) { return (s.l === 2 || s.l === l) && s.done >= 1 && s.k !== "breach" && s.hp < s.max; }
  mends(s, l, x, y) { return this.worn(s, l) && dist(s.x, s.y, x, y) <= SKILL.patch.near + (s.k === "main" ? T : 0); }
  mend(s, share, by) {
    const add = Math.min(s.max - s.hp, s.max * share);
    s.hp += add; by.stats.fixed += add;
    this.dirtyS.add(s);
  }
  use_builder(p, s, x, y) {
    if (!s) return this.setDown(p, "tools", x, y, SKILL.patch.time, { beats: 0 });
    this.mend(s, SKILL.patch.one, p);
    this.fx.push(["done", p.l, s.x, s.y]);
    this.spent(p, SKILL.kit.cd, s.x, s.y);
  }
  // For a friend, or for yourself when you point at nobody.
  use_gunner(p, q) {
    const who = q || p, w = WEAPONS[who.gun];
    who.buff.rapid = this.t + SKILL.rapid.time;
    who.load = 0; who.cd = 0;
    if (w.mag) who.mag[who.gun] = w.mag;
    this.spent(p, SKILLS.gunner.cd, who.x, who.y);
  }
  throwKit(p, x, y, time) { this.fx.push(["toss", p.l, r1(p.x), r1(p.y), r1(x), r1(y), time, p.role]); }
  use_digger(p, _, x, y) {
    const o = SKILL.cave, l = p.l;
    this.throwKit(p, x, y, o.wait);
    this.fx.push(["shake", l, r1(x), r1(y), o.r, o.wait]);
    this.later.push({ t: o.wait, go: () => {
      for (const e of this.robots.values()) if (e.l === l && this.holds(e) && dist(e.x, e.y, x, y) < o.r + e.r) e.stun = this.t + o.stun;
      this.blast(l, x, y, o.r, o.dmg * this.power(p), true, p);
      this.fx.push(["burst", l, r1(x), r1(y)]);
      if (l) this.fillIn(x, y, o.fill);
    } });
    this.spent(p, SKILLS.digger.cd);
  }
  // Puts dirt back in a tunnel, but never on somebody, on anything built or dropped, or where people live and come out.
  fillIn(x, y, r) {
    for (let cy = Math.floor((y - r) / T); cy <= (y + r) / T; cy++) for (let cx = Math.floor((x - r) / T); cx <= (x + r) / T; cx++) {
      const i = cy * W + cx;
      if (cx < 1 || cy < 1 || cx > W - 2 || cy > W - 2 || dist(mid(cx), mid(cy), x, y) > r || this.terr[1][i] || this.grid[1][i]) continue;
      if (Math.max(Math.abs(cx - MID), Math.abs(cy - MID)) <= 5 || this.strays.some((o) => o.l === 1 && o.i === i)) continue;
      if ([...this.structs.values()].some((s) => s.k === "ladder" && Math.max(Math.abs(s.cx - cx), Math.abs(s.cy - cy)) < 2)) continue;
      if ([...this.players.values(), ...this.robots.values()].some((q) => q.l === 1 && Math.abs(q.x - mid(cx)) < T && Math.abs(q.y - mid(cy)) < T)) continue;
      this.setTerr(1, i, 1);
    }
  }
  use_farmer(p, _, x, y) {
    const o = SKILL.bramble, l = p.l;
    this.throwKit(p, x, y, o.wait);
    this.later.push({ t: o.wait, go: () => this.zones.push({ k: "bramble", l, x, y, r: o.r, t: o.time, by: p }) });
    this.spent(p, SKILLS.farmer.cd);
  }
  use_sparky(p, s) {
    s.hot = this.t + SKILL.charge.time; s.cd = 0;
    this.dirtyS.add(s);
    this.fx.push(["+", s.l, s.x, s.y, "OVERCHARGED", "power"]);
    this.spent(p, SKILLS.sparky.cd);
  }
  holds(e) { return !e.big && !e.of && !BOTS[e.k].boss; } // bosses shrug off stuns and thorns
  updateZones(dt) {
    for (const z of this.zones) {
      z.t -= dt;
      if (z.k === "heal") for (const q of this.players.values()) {
        if (z.left <= 0) { z.left = 0; z.t = Math.min(z.t, 0.6); break; } // used up
        if (q.l !== z.l || q.away || dist(q.x, q.y, z.x, z.y) > z.r) continue;
        if (!q.down) { const add = clamp(q.max - q.hp, 0, Math.min(z.left, SKILL.heal.hps * dt)); q.hp += add; z.left -= add; }
        else if ((q.rev += dt / SKILL.heal.raise) >= 1) { this.raise(q, z.by, 55); z.left -= SKILL.heal.up; }
      } else if (z.k === "crate") for (const q of this.players.values()) {
        // Only while they stand by it.
        if (WEAPONS[q.gun].mag && q.l === z.l && !q.down && !q.away && dist(q.x, q.y, z.x, z.y) <= z.r) this.loadUp(q, 0.3);
      } else if (z.k === "stew") {
        for (const q of this.players.values()) if (!z.fed.has(q.id) && q.l === z.l && !q.down && !q.away && dist(q.x, q.y, z.x, z.y) <= z.r) { z.fed.add(q.id); this.serve(q); }
      } else if (z.k === "tools") {
        // A tenth of the work every second.
        const o = SKILL.patch;
        if (z.beats < o.time && o.time - z.t >= z.beats) {
          z.beats++;
          for (const s of this.structs.values()) if (this.mends(s, z.l, z.x, z.y)) { this.mend(s, (s === this.main ? o.main : o.share) / o.time, z.by); this.fx.push(["mend", z.l, r1(z.x), r1(z.y), s.x, s.y]); }
        }
      } else for (const e of [...this.robots.values()]) {
        if (e.l !== z.l || BOTS[e.k].fly || dist(e.x, e.y, z.x, z.y) > z.r + e.r) continue;
        if (this.holds(e)) e.snare = this.t + 0.15;
        this.hurtRobot(e, SKILL.bramble.dps * this.power(z.by) * dt, z.by);
      }
    }
    this.zones = this.zones.filter((z) => z.t > 0);
  }
  // Gets somebody back on their feet.
  raise(q, by, hp) {
    q.down = 0; q.rev = 0; q.hp = hp; q.warp++;
    q.inp.x = q.x; q.inp.y = q.y;
    by.stats.revived++;
    this.news.push(`${by.name} got ${q.name} back up`);
    this.fx.push(["+", q.l, q.x, q.y, "UP!", "heal"]);
  }
  toss(p) {
    if (p.nade < 1 || this.t < p.tossed) return;
    p.nade--;
    p.tossed = this.t + 0.6;
    const [x, y] = this.aimSpot(p, NADE.reach), l = p.l;
    this.fx.push(["nade", l, r1(p.x), r1(p.y), r1(x), r1(y), NADE.fuse]);
    this.later.push({ t: NADE.fuse, go: () => this.blast(l, x, y, NADE.r, NADE.dmg * this.power(p), true, p) });
  }
  bandage(p) {
    if (p.band < 1) return void this.fx.push(["no", p.id, "No bandages. Craft some at The Hatch"]);
    let who = p.hp < p.max && p.heal <= 0 ? p : null;
    for (const q of this.players.values()) if (q !== p && q.l === p.l && !q.down && q.heal <= 0 && q.hp < q.max && dist(p.x, p.y, q.x, q.y) < T * 2.6 && dist(p.inp.ax, p.inp.ay, q.x, q.y) < 44) who = q;
    if (!who) return;
    p.band--;
    who.heal = p.role === "medic" ? 80 : 55;
    this.fx.push(["+", who.l, who.x, who.y, "BANDAGED", "heal"]);
  }
  canCraft(p) {
    if (dist(p.x, p.y, CENTER, CENTER) < T * 3.4) return true;
    for (const s of this.structs.values()) if (s.k === "shop" && s.done >= 1 && s.l === p.l && dist(p.x, p.y, s.x, s.y) < T * 2.5) return true;
    return false;
  }
  // ---------- ammo ----------
  get ammoMax() { return AMMO.cap * Math.max(1, this.crew); }
  // Shots left in the gun in hand. A gun you have never held comes loaded.
  clip(p) { const w = WEAPONS[p.gun]; return w.mag ? p.mag[p.gun] ?? w.mag : 0; }
  // What guns can load from: the shared ammo, then with Scrap rounds, spare scrap.
  rounds() { return this.ammo + (this.taken.slugs ? Math.max(0, this.scrap - PLAN.slugs.floor) * PLAN.slugs.per : 0); }
  canLoad(p) { const w = WEAPONS[p.gun]; return !!w.mag && this.clip(p) < w.mag && this.rounds() >= w.use; }
  // Empty, and nothing in the pool to load: the gun is only good for hitting things with.
  dry(p) { return !!WEAPONS[p.gun].mag && this.clip(p) < 1 && !this.canLoad(p); }
  reload(p, asked) {
    const w = WEAPONS[p.gun];
    if (p.load > 0 || !w.mag || this.clip(p) >= w.mag) return;
    if (this.canLoad(p)) { p.load = w.load; p.loading = p.gun; }
    else if (asked) this.fx.push(["no", p.id, "Out of ammo. Speed up the ammo press underground"]);
  }
  // An armorer on their feet speeds up reloading for everybody close by, themselves included.
  quick(p) { for (const q of this.players.values()) if (q.role === "armorer" && !q.down && !q.away && q.l === p.l && dist(p.x, p.y, q.x, q.y) < ARMORER.near) return true; return false; }
  updateLoad(p, dt) {
    if (p.load > 0 && this.quick(p)) dt *= ARMORER.load;
    if (p.load > 0) {
      if (p.loading !== p.gun) p.load = 0; // switched guns halfway
      else if ((p.load -= dt) <= 0) {
        const w = WEAPONS[p.gun], n = Math.min(w.mag - this.clip(p), Math.floor(this.rounds() / w.use)), short = Math.max(0, n * w.use - this.ammo);
        p.load = 0;
        this.ammo -= n * w.use - short;
        this.scrap -= Math.ceil(short / PLAN.slugs.per);
        if (short) p.slugs.add(p.gun); else p.slugs.delete(p.gun);
        p.mag[p.gun] = this.clip(p) + n;
      }
    } else if (WEAPONS[p.gun].mag && this.clip(p) < 1) this.reload(p);
  }
  // ---------- guns ----------
  // Puts a gun in somebody's hand. The one they held goes on their back, or if that is taken, comes back from here
  // so it can be put down somewhere.
  arm(p, k) {
    const old = this.handsFull(p) && !p.own.has(k) ? p.gun : null;
    p.own.delete(old);
    p.own.add(k);
    p.gun = k;
    return old;
  }
  handsFull(p) { return p.own.size >= HANDS; }
  get people() { for (const p of this.players.values()) if (!p.bot && !p.away) return true; return false; }
  // With a place free, a gun on the ground goes in your hand and the one you held goes on your back.
  // If real people are playing, helper bots only take what nobody has wanted for a while, and nothing before the first wave.
  canLoot(p, o) { return !p.own.has(o.k) && !this.handsFull(p) && (!p.bot || !this.people || (this.wave > 0 && this.t - o.t > LOOT.wait)); }
  // With both places taken, it trades with the one in your hand.
  canSwap(p, o) { return !p.bot && !p.own.has(o.k) && this.handsFull(p); }
  // One gun to a tile, so each can be seen and picked. Too many, and the oldest pistol goes, or else the oldest gun.
  dropGun(k, l, i) {
    const taken = (j) => this.strays.some((o) => o.l === l && o.i === j);
    if (taken(i)) for (const j of [1, -1, W, -W, W + 1, W - 1, -W + 1, -W - 1, 2, -2, 2 * W, -2 * W].map((n) => i + n)) if (j >= 0 && j < W * W && !solid(this, l, j) && !taken(j)) { i = j; break; }
    if (this.strays.length >= LOOT.max) this.strays.splice(Math.max(0, this.strays.findIndex((o) => o.k === "pistol")), 1);
    this.strays.push({ k, l, i, t: this.t, x: mid(i % W), y: mid(Math.floor(i / W)) });
  }
  scatter(n) {
    const count = Math.max(LOOT.min, Math.ceil(n / LOOT.per)), bags = {};
    const draw = (from) => { const bag = bags[from]?.length ? bags[from] : (bags[from] = [...LOOT[from]]); return bag.splice(Math.floor(this.rand() * bag.length), 1)[0]; };
    // Only use spots somebody can walk or dig to.
    const open = [0, 1].map((l) => {
      const start = (MID + 3) * W + MID, seen = new Set([start]);
      for (const i of seen) for (const j of [i + 1, i - 1, i + W, i - W]) if (j >= 0 && j < W * W && (!this.terr[l][j] || TERR[this.terr[l][j]].time)) seen.add(j);
      return seen;
    });
    // The closer buildings, in no order, one gun each until they run out.
    const far = ([, x, y, w, h]) => dist(x + w / 2, y + h / 2, MID + 0.5, MID + 0.5), inTown = Math.floor(count / 2), close = count - inTown;
    const homes = [...this.places].sort((a, b) => far(a) - far(b)).slice(0, Math.max(8, inTown)); for (let n = homes.length - 1; n > 0; n--) { const j = Math.floor(this.rand() * (n + 1)); [homes[n], homes[j]] = [homes[j], homes[n]]; }
    for (let n = 0, left = inTown; left > 0 && n < homes.length; n++) {
      const [, x0, y0, w, h] = homes[n], floor = [];
      for (let y = y0 + 1; y < y0 + h - 1; y++) for (let x = x0 + 1; x < x0 + w - 1; x++) { const i = y * W + x; if (!this.terr[0][i] && open[0].has(i)) floor.push(i); }
      if (floor.length) { this.dropGun(draw("town"), 0, this.pick(floor)); left--; }
    }
    const turn = [this.rand() * 6.28, this.rand() * 6.28];
    for (let n = 0; n < close; n++) {
      const l = n % 2, each = Math.ceil((close - l) / 2), [near, out] = LOOT.out[l];
      for (let t = 0; t < 200; t++) {
        // Spread them around the compass, loosening up if a spot is hard to find.
        const a = turn[l] + ((n >> 1) / each) * 6.28 + (this.rand() - 0.5) * (0.6 + t * 0.05), d = near + this.rand() * (out - near);
        const i = Math.round(MID + Math.sin(a) * d) * W + Math.round(MID + Math.cos(a) * d);
        if (this.terr[l][i] !== l || this.grid[l][i] || !open[l].has(i) || this.strays.some((o) => o.l === l && o.i === i)) continue;
        this.dropGun(draw("near"), l, i);
        break;
      }
    }
  }
  // Wrecks, caches and lockers sometimes hide a gun, and supply drops always do. One goes to whoever opened it, if they
  // have a hand free. The rest stay on the ground for the crew, and so does anything a helper bot finds while real people are playing.
  find(p, code, i = at(p.x, p.y)) {
    const def = FINDS[code];
    if (!def || this.rand() >= def.odds) return;
    const said = [], bags = { basic: [...GUN_POOLS.basic], heavy: [...GUN_POOLS.heavy] };
    let kept = false;
    for (let n = def.per ? Math.ceil(this.crew / def.per) : 1; n > 0; n--) {
      let from = def.heavy && this.rand() < heavyOdds(this.wave) ? "heavy" : "basic";
      if (!bags[from].length) from = from === "heavy" ? "basic" : "heavy"; // all different
      const k = bags[from].splice(Math.floor(this.rand() * bags[from].length), 1)[0];
      if (!k) break;
      if (kept || p.own.has(k) || this.handsFull(p) || (p.bot && this.people)) this.dropGun(k, p.l, i); else { this.arm(p, k); kept = true; }
      said.push(WEAPONS[k].name);
    }
    const all = said.map((s) => "a " + s.toLowerCase()), list = all.length > 1 ? all.slice(0, -1).join(", ") + " and " + all.at(-1) : all[0];
    this.news.push(`${p.name} found ${list}${kept ? "!" : " and left " + (all.length > 1 ? "them" : "it") + " for the crew"}`);
    this.fx.push(["+", p.l, p.x, p.y, said.map((s) => s.toUpperCase()).join(", ") + "!", "scrap"]);
  }
  // Grenades and bandages. Guns can only be found.
  craft(p, k) {
    const item = Object.hasOwn(GEAR, k) && GEAR[k];
    if (!item) return;
    const no = !this.canCraft(p) ? "Craft beside The Hatch or a workshop" : this.scrap < priceOf(k, p.role) ? "Not enough scrap" : p[k] >= item.max ? "You can't carry more" : null;
    if (no) return void this.fx.push(["no", p.id, no]);
    this.scrap -= priceOf(k, p.role);
    p[k]++;
    this.fx.push(["done", p.l, r1(p.x), r1(p.y)]);
  }
  // Adds scrap and says so where it came from.
  gain(n, l, x, y) {
    this.scrap += n;
    if (n > 0) this.fx.push(["+", l, r1(x), r1(y), `+${n} scrap`, "scrap"]);
  }
  dismantle(p, cx, cy) {
    if (!Number.isInteger(cx) || !Number.isInteger(cy) || cx < 0 || cy < 0 || cx >= W || cy >= W) return;
    const s = this.structs.get(this.over[p.l][cy * W + cx]) || this.structs.get(this.grid[p.l][cy * W + cx]);
    if (!s || !BUILD[s.k].cost || dist(p.x, p.y, s.x, s.y) > PLACE_REACH) return;
    this.gain((s.ruin || (s.back && s.done < 1) ? 0 : Math.floor(worth(s.k) * (s.done < 1 ? 1 : 0.5 * (s.hp / s.max)))) + (s.up ? BUILD[NEXT[s.k]].cost : 0), p.l, s.x, s.y);
    this.fx.push(["put", p.l, s.x, s.y]);
    this.removeStruct(s);
  }
  // slack: positions reach us rounded, so somebody the browser puts just inside can look just outside from here.
  hatchNear(p, slack = 0) {
    if (dist(p.x, p.y, CENTER, CENTER) < T * 2.9 + slack) return this.main;
    for (const s of this.structs.values()) if (s.k === "ladder" && s.done >= 1 && dist(p.x, p.y, s.x, s.y) < T * 1.3 + slack) return s;
    return null;
  }
  useHatch(p) {
    const s = this.hatchNear(p, 0.5);
    if (!s) return;
    const l = 1 - p.l;
    let x = p.x, y = p.y;
    if (s !== this.main) (x = s.x), (y = s.y);
    else if (solid(this, l, at(x, y))) {
      // The matching spot on the other side is blocked, so step out beside the hatch instead.
      let best = null, bd = 1e9;
      for (let cy = MID - 4; cy <= MID + 4; cy++) for (let cx = MID - 4; cx <= MID + 4; cx++) {
        const d = dist(mid(cx), mid(cy), x, y);
        if (d < bd && !solid(this, l, cy * W + cx)) (bd = d), (best = [mid(cx), mid(cy)]);
      }
      if (!best) return;
      [x, y] = best;
    }
    p.hop = 0;
    p.l = l; p.x = p.inp.x = x; p.y = p.inp.y = y;
    p.warp++;
    this.fx.push(["hatch", l, x, y]);
  }
  // Hunters hand meat over just by reaching The Hatch or an escape hatch. The crew below cooks it.
  dropMeat(p) {
    if (!p.meat || !this.hatchNear(p)) return;
    this.meat += p.meat;
    this.fx.push(["+", p.l, r1(p.x), r1(p.y), `${p.meat} meat handed over`, "food"]);
    this.news.push(`${p.name} brought in ${p.meat} raw meat`);
    p.meat = 0;
  }
  // Extra health for one wave. Taking it away again never hurts more than the bonus itself.
  feed(p, hp) {
    p.max += hp - p.well;
    if (!p.down) p.hp = hp > p.well ? p.hp + hp - p.well : Math.min(p.hp, p.max);
    p.well = hp;
  }

  // Everything a held work button can do, picked by what is closest to the player and their aim.
  findWork(p) {
    const ax = p.inp.ax, ay = p.inp.ay;
    let best = null, bs = 1e9;
    const consider = (s, x, y, reach, bias) => {
      const d = dist(p.x, p.y, x, y);
      if (d > reach) return;
      const v = d * 0.5 + Math.min(80, dist(ax, ay, x, y)) + bias;
      if (v < bs) (bs = v), (best = s);
    };
    for (const q of this.players.values()) if (q.down && q !== p && q.l === p.l) consider({ q }, q.x, q.y, REACH, -120);
    if (p.l === 0) for (const a of this.animals.values()) if (a.dead) consider({ a }, a.x, a.y, REACH, -20);
    for (const o of this.strays) if (o.l === p.l && !this.terr[o.l][o.i]) {
      // Trading takes a fresh press, or holding E would pass two guns back and forth.
      if (this.canSwap(p, o)) p.fresh && consider({ g: o, swap: true }, o.x, o.y, REACH, dist(p.x, p.y, o.x, o.y) < T * 1.2 ? -10 : 10); // at your feet it beats the tree next to it, unless you point at the tree
      else if (this.canLoot(p, o)) consider({ g: o }, o.x, o.y, REACH, -60);
    }
    const cx0 = Math.floor(p.x / T), cy0 = Math.floor(p.y / T), seen = new Set();
    for (let cy = cy0 - 2; cy <= cy0 + 2; cy++) for (let cx = cx0 - 2; cx <= cx0 + 2; cx++) {
      if (cx < 0 || cy < 0 || cx >= W || cy >= W) continue;
      const i = cy * W + cx, pair = [this.structs.get(this.grid[p.l][i]), this.structs.get(this.over[p.l][i])];
      if (pair[0]) for (const s of pair) {
        if (!s || seen.has(s.id)) continue;
        seen.add(s.id);
        const reach = s.k === "main" ? T * 2.9 : REACH;
        if (s.k === "breach") consider({ s }, s.x, s.y, REACH, -100);
        else if (s.spark) consider({ s }, s.x, s.y, REACH, -80);
        else if (s.done < 1 || s.up) consider({ s }, s.x, s.y, reach, -30);
        else if (s.hp < s.max) consider({ s }, s.x, s.y, reach, -10 + 20 * (s.hp / s.max));
        else if (s.k === "stove") { if (this.meat > 0) consider({ s }, s.x, s.y, REACH, -25); }
        else if (s.k === "press") { if (this.ammo < this.ammoMax) consider({ s }, s.x, s.y, REACH, -25); }
        else if (s.k === "garden") consider({ s }, s.x, s.y, REACH, s.grow >= 1 ? -25 : 25);
        else if (NEXT[s.k] && p.fresh) {
          // Mid-fight you have to point at it, so nobody spends the scrap by accident.
          const off = dist(ax, ay, s.x, s.y);
          if (this.phase !== "wave" || off <= T) consider({ s, up: true }, s.x, s.y, REACH, off < T / 2 ? 5 : 15);
        }
      } else if (TERR[this.terr[p.l][i]]?.time) {
        const t = this.terr[p.l][i], plain = t === 12 || t === 19 || t === 20; // walls, lamps and fences, only if you point right at them
        if (!plain || dist(ax, ay, mid(cx), mid(cy)) < T * 0.8) consider({ i }, mid(cx), mid(cy), REACH, plain ? 30 : SUPPLIES.includes(t) ? -20 : 5);
      }
    }
    return best;
  }
  toolSpeed(p) { return p.fed ? 1 : 0.8; }

  work(p, dt) {
    const w = this.findWork(p);
    if (!w) { p.act = null; p.prog = 0; return; }
    if (w.up) {
      // Holding E on something finished buys its next tier. The short wait, and one per press, stop accidental spending.
      p.act = [w.s.x, w.s.y]; p.prog = 0;
      if ((p.charge += dt) < 0.35) return;
      p.fresh = false;
      this.place(p, NEXT[w.s.k], w.s.cx, w.s.cy);
      return;
    }
    if (w.g) {
      this.strays.splice(this.strays.indexOf(w.g), 1);
      const old = this.arm(p, w.g.k);
      if (old) this.dropGun(old, w.g.l, w.g.i);
      else this.news.push(`${p.name} picked up a ${WEAPONS[w.g.k].name.toLowerCase()}`);
      this.fx.push(["+", p.l, w.g.x, w.g.y, WEAPONS[w.g.k].name.toUpperCase() + "!", "scrap"]);
      p.act = null; p.prog = 0; p.fresh = false;
      return;
    }
    p.fresh = false;
    const v = this.toolSpeed(p) * dt, role = p.role;
    if (w.q) {
      p.act = [w.q.x, w.q.y];
      w.q.rev += (v / 2.4) * (role === "medic" ? 3 : 1) * (p.band ? 1.8 : 1);
      p.prog = w.q.rev;
      if (w.q.rev >= 1) {
        this.raise(w.q, p, p.band ? 85 : 55);
        if (p.band) p.band--;
      }
      return;
    }
    if (w.s) return this.workStruct(p, w.s, v);
    if (w.a) {
      p.act = [w.a.x, w.a.y];
      if (p.meat >= MEAT_MAX) { p.prog = 0; if (!p.bot && this.rand() < 0.04) this.fx.push(["no", p.id, "Your pack is full. Drop that meat at The Hatch"]); return; }
      w.a.cut += v / 1.3 * (role === "cook" ? COOK.cut : 1);
      p.prog = w.a.cut;
      if (w.a.cut >= 1) {
        const got = Math.min(MEAT_MAX - p.meat, ANIMALS[w.a.k].meat + (role === "cook" ? COOK.meat : 0));
        p.meat += got;
        this.animals.delete(w.a.id);
        this.fx.push(["+", 0, w.a.x, w.a.y, `+${got} raw meat`, "food"]);
      }
      return;
    }
    const i = w.i, code = this.terr[p.l][i], def = TERR[code];
    p.act = [mid(i % W), mid(Math.floor(i / W))];
    this.dug[p.l][i] += (v / def.time) * (role === "digger" ? 2.5 : 1);
    p.prog = this.dug[p.l][i];
    if (this.dug[p.l][i] >= 1) {
      this.setTerr(p.l, i, 0);
      const raw = def.scrap * this.mods.salvage, got = Math.floor(raw) + (this.rand() < raw % 1 ? 1 : 0);
      this.gain(got, p.l, p.act[0], p.act[1]);
      p.stats.dug += got;
      const food = (def.food || 0) * (role === "farmer" ? FARMER.loot : 1);
      this.food += food;
      const ammo = Math.round((def.ammo || 0) * (role === "armorer" ? ARMORER.loot : 1));
      this.ammo += ammo;
      if (def.band) p.band = Math.min(GEAR.band.max, p.band + def.band);
      const extra = code < 12 ? "" : food ? `+${food} food` : ammo ? `+${ammo} ammo` : def.band ? "+1 bandage" : "";
      if (extra) this.fx.push(["+", p.l, p.act[0], p.act[1] - 14, extra, food ? "food" : def.band ? "heal" : "scrap"]);
      this.fx.push(["dig", p.l, p.act[0], p.act[1], code]);
      if (code === 5) this.news.push(`${p.name} dug up an old-world cache! +${got} scrap, +${food} food, +${ammo} ammo`);
      if (code === 9) this.news.push(`${p.name} grabbed the supply drop! +${got} scrap, +${food} food, +${ammo} ammo`);
      this.find(p, code, i);
    }
  }
  workStruct(p, s, v) {
    const role = p.role, def = BUILD[s.k];
    p.act = [s.x, s.y];
    if (s.k === "breach") {
      s.done -= v / 3.5 * (role === "digger" || role === "builder" ? 2 : 1);
      p.prog = 1 - s.done;
      this.dirtyS.add(s);
      if (s.done <= 0) { this.removeStruct(s); p.stats.fixed += 60; this.news.push(`${p.name} sealed a breach`); }
      return;
    }
    if (s.spark) {
      s.spark -= (v / 2.2) * (role === "sparky" ? 2.5 : 1);
      p.prog = 1 - s.spark;
      if (s.spark <= 0) { s.spark = 0; p.stats.fixed += 40; this.fx.push(["+", s.l, s.x, s.y, "FIXED", "power"]); }
      this.dirtyS.add(s);
      return;
    }
    const electric = s.k === "gen" || s.k === "solar" || !!def.gun || !!def.zap;
    const skill = role === "builder" ? 2 : role === "sparky" && electric ? 2.5 : (role === "farmer" && s.k === "garden") || (role === "cook" && s.k === "stove") ? 2 : 1;
    if (s.done < 1) {
      if (s.ruin) {
        const cost = Math.ceil(worth(s.k) * 0.5);
        if (this.scrap < cost) { p.prog = 0; if (!p.bot && this.rand() < 0.05) this.fx.push(["no", p.id, `Needs ${cost} scrap to rebuild`]); return; }
        this.scrap -= cost;
        s.ruin = 0;
      }
      s.done += (v / def.time) * skill;
      s.hp = Math.max(1, Math.round(s.max * Math.min(1, s.done)));
      p.prog = s.done;
      if (s.done >= 1) {
        s.done = 1; s.hp = s.max;
        p.stats.built++;
        this.flowDirty = true;
        this.fx.push(["done", s.l === 2 ? p.l : s.l, s.x, s.y]);
      }
      this.dirtyS.add(s);
      return;
    }
    if (s.up) {
      const k = NEXT[s.k];
      s.grow = Math.min(1, s.grow + (v / BUILD[k].time) * skill);
      p.prog = s.grow;
      if (s.grow >= 1) {
        s.k = k; s.up = 0; s.grow = 0;
        s.hp = s.max = Math.round(BUILD[k].hp * this.mods.wall);
        p.stats.built++;
        this.flowDirty = true;
        this.fx.push(["done", s.l, s.x, s.y]);
      }
      this.dirtyS.add(s);
      return;
    }
    if (s.hp < s.max) {
      const broke = this.scrap < 1;
      const add = Math.min(s.max - s.hp, 46 * v * skill * (broke ? 0.3 : 1));
      s.hp += add;
      p.stats.fixed += add;
      p.prog = s.hp / s.max;
      this.repairDebt += add / 16;
      if (this.repairDebt >= 1 && !broke) { this.repairDebt--; this.scrap--; }
      this.dirtyS.add(s);
      return;
    }
    if (s.k === "stove" && this.meat > 0) {
      s.grow += (v / 1.7) * (role === "cook" ? COOK.speed : 1);
      p.prog = s.grow;
      if (s.grow >= 1) {
        const got = Math.round(4 * (role === "cook" ? COOK.food : 1));
        s.grow = 0;
        this.meat--;
        if (++this.stew === this.mealNeed) this.news.push("Crew meal ready! Everyone fights stronger next wave");
        this.food += got;
        p.stats.food += got;
        this.fx.push(["+", s.l, s.x, s.y, `+${got}`, "food"], ["cook", s.l, s.x, s.y]);
      }
      this.dirtyS.add(s);
      return;
    }
    if (s.k === "press" && this.ammo < this.ammoMax) {
      if (this.scrap < AMMO.scrap) { p.prog = 0; if (!p.bot && this.rand() < 0.05) this.fx.push(["no", p.id, `Needs ${AMMO.scrap} scrap to make ammo`]); return; }
      s.grow += (v / AMMO.time) * (role === "armorer" ? ARMORER.press : 1);
      p.prog = s.grow;
      this.pressed(s);
      this.dirtyS.add(s);
      return;
    }
    if (s.k === "garden") {
      if (s.grow >= 1) {
        const got = Math.round(CROP.food * (role === "farmer" ? 2 : 1));
        s.grow = 0;
        this.food += got;
        p.stats.food += got;
        this.fx.push(["+", s.l, s.x, s.y, `+${got}`, "food"]);
      } else s.grow = Math.min(1, s.grow + (v / CROP.tend) * skill);
      p.prog = s.grow;
      this.dirtyS.add(s);
    }
  }

  // A batch is paid for when it comes out.
  pressed(s) {
    if (s.grow < 1) return;
    s.grow = 0;
    this.scrap -= AMMO.scrap;
    this.ammo += AMMO.make;
    this.fx.push(["+", s.l, s.x, s.y, `+${AMMO.make} ammo`, "scrap"]);
  }
  towerOf(p) {
    const s = this.structs.get(this.grid[p.l][at(p.x, p.y)]);
    return s && BUILD[s.k].post && s.done >= 1 ? s : null;
  }
  // Everything a trigger pull can do, by weapon. Terrain stops shots underground.
  shoot(p, k = p.gun) {
    const w = WEAPONS[k], tower = !w.melee && this.towerOf(p), post = tower && BUILD[tower.k].post, kind = GUNS.indexOf(k);
    const range = w.range * T * (post ? post.reach : 1), dmg = w.dmg * this.power(p) * (post ? post.dmg : 1) * (p.slugs.has(k) ? PLAN.slugs.dmg : 1);
    const aim = Math.atan2(p.inp.ay - p.y, p.inp.ax - p.x);
    const herd = p.l === 0 ? [...this.animals.values()].filter((a) => !a.dead) : [];
    const hurt = (e, d) => (e.scared === undefined ? this.hurtRobot(e, d, p, p.x, p.y) : this.hurtAnimal(e, d, p));
    if (w.cone) {
      this.fx.push([w.melee ? "sw" : "fl", p.l, r1(p.x), r1(p.y), Math.round(aim * 100) / 100, p.id]);
      for (const e of [...this.robots.values(), ...herd]) {
        const d = dist(e.x, e.y, p.x, p.y) - (e.r || 9);
        if (e.l === p.l && d < range && Math.cos(Math.atan2(e.y - p.y, e.x - p.x) - aim) > Math.cos(w.cone + 12 / Math.max(20, d)) && (p.l === 0 || this.clearShot(p.x, p.y, e.x, e.y))) hurt(e, dmg);
      }
      return;
    }
    for (let n = 0; n < (w.pellets || 1); n++) {
      const a = aim + (w.spread ? (w.pellets ? (n / (w.pellets - 1) - 0.5) * w.spread : (this.rand() - 0.5) * w.spread) : 0), ux = Math.cos(a), uy = Math.sin(a);
      let reach = w.blast ? Math.min(range, dist(p.inp.ax, p.inp.ay, p.x, p.y)) : range;
      if (p.l === 1) for (let d = 12; d < reach; d += 12) if (this.terr[1][at(p.x + ux * d, p.y + uy * d)]) { reach = d; break; }
      const hits = [];
      for (const e of [...this.robots.values(), ...herd]) {
        if (e.l !== p.l) continue;
        const rx = e.x - p.x, ry = e.y - p.y, along = rx * ux + ry * uy, r = e.r || 11;
        if (along < 0 || along > reach + r || Math.abs(rx * uy - ry * ux) > r + 7) continue;
        hits.push([along, e]);
      }
      hits.sort((q, z) => q[0] - z[0]);
      const struck = hits.slice(0, w.pierce || 1), end = struck.length && struck.length >= (w.pierce || 1) ? struck[struck.length - 1][0] : reach;
      const ex = p.x + ux * end, ey = p.y + uy * end;
      if (w.blast) {
        const time = end / (w.lob || 460), l = p.l;
        this.fx.push(["rk", l, r1(p.x), r1(p.y), r1(ex), r1(ey), Math.round(time * 100) / 100, p.id, kind]);
        this.later.push({ t: time, go: () => this.blast(l, ex, ey, w.blast, dmg, true, p) });
        return;
      }
      if (w.chain) {
        // From whatever it hits first to the nearest robot in reach, and on. Nothing to hit, and it dies out at the end of its range.
        const hit = new Set(struck.map(([, e]) => e)), skip = new Set(hit), path = [r1(p.x), r1(p.y)];
        let from = struck[0]?.[1];
        while (from && hit.size < w.chain[0]) {
          const e = this.nearestRobot(p.l, from.x, from.y, w.chain[1] * T, skip);
          if (!e) break;
          skip.add(e);
          if (p.l === 1 && !this.clearShot(from.x, from.y, e.x, e.y)) continue; // not through dirt
          hit.add(e); from = e;
        }
        if (hit.size) for (const e of hit) path.push(r1(e.x), r1(e.y)); else path.push(r1(ex), r1(ey));
        this.fx.push(["az", p.l, r1(p.x), r1(p.y), path, p.id, hit.size ? 1 : 0]);
        for (const e of hit) e.scared === undefined ? this.hurtRobot(e, dmg, p) : this.hurtAnimal(e, dmg, p);
        return;
      }
      this.fx.push(["s", p.l, r1(p.x), r1(p.y), r1(ex), r1(ey), p.id, struck.length ? 1 : 0, kind]);
      for (const [, e] of struck) { hurt(e, dmg); if (w.chill && e.scared === undefined && this.holds(e)) e.chill = Math.max(e.chill || 0, this.t + w.chill); }
    }
  }

  updatePlayer(p, dt) {
    p.cd -= dt; p.hurt -= dt; p.air -= dt; p.rest = Math.max(0, p.rest - dt);
    if (p.down) {
      p.act = null; p.load = 0; p.kit = false;
      p.down -= dt;
      // Downed players can drag themselves toward help.
      const cx = p.inp.x - p.x, cy = p.inp.y - p.y, c = Math.hypot(cx, cy);
      if (c > 0.01 && !p.away && !p.bot) { const s = Math.min(c, this.speedOf(p) * 0.22 * dt * 1.3); slide(this, p, (cx / c) * s, (cy / c) * s, PLAYER_R); }
      if (p.down <= 0) { this.spawn(p, 1); p.hp = 60; }
      return;
    }
    if (p.bot) think(this, p, dt);
    if (p.away) { p.inp.fire = p.inp.work = false; p.inp.x = p.x; p.inp.y = p.y; }
    const dx = p.inp.x - p.x, dy = p.inp.y - p.y, d = Math.hypot(dx, dy);
    if (d > 0.01) {
      // Claimed positions are only ever approached at walking speed, with a little slack for jitter.
      const step = Math.min(d, this.speedOf(p) * dt * 1.3);
      slide(this, p, (dx / d) * step, (dy / d) * step, PLAYER_R, false, p.air > 0 || onTop(this, p));
    }
    if (p.hop > this.t) this.useHatch(p);
    this.dropMeat(p);
    p.aim = Math.atan2(p.inp.ay - p.y, p.inp.ax - p.x);
    // Both hands are on it: no shooting, reloading or working until it is used or put away.
    if (p.kit && (p.away || p.kitFor !== p.role || (p.inp.work && !p.bot))) p.kit = false;
    if (p.inp.work && !p.kit) this.work(p, dt);
    else { p.act = null; p.prog = 0; p.fresh = !p.bot; p.charge = 0; }
    if (!p.kit) this.updateLoad(p, dt);
    if (p.inp.fire && !p.kit && !p.inp.work && p.cd <= 0 && p.load <= 0) {
      const k = this.dry(p) ? "fists" : p.gun;
      const rapid = p.buff.rapid > this.t;
      p.cd = Math.max(p.cd, -dt) + WEAPONS[k].cd * (rapid ? SKILL.rapid.cd : 1);
      this.shoot(p, k);
      if (WEAPONS[k].mag && !rapid) { p.mag[k] = this.clip(p) - 1; if (p.mag[k] < 1) this.reload(p); }
    }
    if (p.heal > 0) { const h = Math.min(p.heal, 24 * dt); p.heal -= h; p.hp = Math.min(p.max, p.hp + h); if (p.hp >= p.max) p.heal = 0; }
    if (p.fed && p.hurt <= 0 && p.hp < p.max) p.hp = Math.min(p.max, p.hp + 3 * dt);
    if (p.role === "medic") for (const q of this.players.values())
      if (q.l === p.l && !q.down && q.hp < q.max && dist(p.x, p.y, q.x, q.y) < T * 4) q.hp = Math.min(q.max, q.hp + SKILL.heal.aura * dt);
  }
  hurtPlayer(p, dmg) {
    if (p.down || p.away) return;
    const tower = this.towerOf(p);
    if (tower) dmg *= BUILD[tower.k].post.hurt;
    if (p.buff.tough > this.t) dmg *= SKILL.stew.hurt;
    p.heal = Math.max(0, p.heal - dmg);
    p.hp -= dmg * (this.feast ? MEAL.hurt : 1);
    p.hurt = 5;
    this.fx.push(["ow", p.l, r1(p.x), r1(p.y), p.id]);
    if (p.hp <= 0) {
      p.hp = 0; p.down = 22; p.rev = 0;
      this.news.push(`${p.name} is down! Hold E on them to help`);
    }
  }

  // ---------- structures ----------
  hurtStruct(s, dmg, l) {
    if (!this.structs.has(s.id)) return;
    s.hp -= dmg;
    this.dirtyS.add(s);
    this.fx.push(["hit", l, s.x, s.y]);
    if (s === this.main) { this.mainHurt = 3; if (this.foe) this.foes[this.foe] = (this.foes[this.foe] || 0) + dmg; if (s.hp <= 0) { s.hp = 0; this.finish(); } return; }
    if (s.hp > 0) return;
    this.fx.push(["x", l, s.x, s.y, 26]);
    this.flowDirty = true;
    if (s.k === "mine" || s.done < 1) return this.removeStruct(s);
    // Wrecked defenses leave a rebuildable frame: half price, no need to place it again.
    this.wrecked++;
    const up = this.mountOn(s);
    if (up) this.hurtStruct(up, 1e9, l);
    s.done = 0; s.hp = 1; s.ruin = 1; s.spark = 0; s.grow = 0; s.up = 0;
  }
  blast(l, x, y, r, dmg, onRobots, by) {
    this.fx.push(["x", l, r1(x), r1(y), r]);
    if (onRobots) { for (const e of [...this.robots.values()]) if (e.l === l && dist(e.x, e.y, x, y) < r + e.r) this.hurtRobot(e, dmg, by); if (l === 0) for (const a of this.animals.values()) if (dist(a.x, a.y, x, y) < r) this.hurtAnimal(a, dmg, by); return; }
    for (const s of [...this.structs.values()]) {
      if ((s.l !== 2 && s.l !== l) || s.done < 1 || s.k === "breach") continue;
      const d = dist(s.x, s.y, x, y) - (s === this.main ? T : 0);
      if (d < r) this.hurtStruct(s, dmg * (1 - (0.6 * Math.max(0, d)) / r), l);
    }
    for (const p of this.players.values()) if (p.l === l && p.air <= 0 && dist(p.x, p.y, x, y) < r) this.hurtPlayer(p, dmg * 0.4);
  }
  nearestRobot(l, x, y, range, skip) {
    let best = null, bd = range;
    for (const e of this.robots.values()) {
      if (e.l !== l || skip?.has(e)) continue;
      const d = dist(e.x, e.y, x, y) - e.r;
      if (d < bd) (bd = d), (best = e);
    }
    return best;
  }
  clearShot(x0, y0, x1, y1) {
    const d = dist(x0, y0, x1, y1);
    for (let k = 16; k < d; k += 16) if (this.terr[1][at(x0 + ((x1 - x0) * k) / d, y0 + ((y1 - y0) * k) / d)]) return false;
    return true;
  }
  // A panel's battery lives in grow, from 0 to 1. It is only sent when it has changed enough to see.
  charge(s, by) {
    const was = Math.ceil(s.grow * 20);
    s.grow = clamp(s.grow + by, 0, 1);
    if (Math.ceil(s.grow * 20) !== was) this.dirtyS.add(s);
  }
  jammed(s) { return this.jam.some((e) => this.robots.has(e.id) && e.l === s.l && dist(e.x, e.y, s.x, s.y) < 4.5 * T); }
  updateStructs(dt) {
    let firm = 0, sun = 0, demand = 0, shops = 0;
    const panels = [], fighting = this.phase === "wave", rush = this.taken.stand ? 1 + PLAN.stand.most * (1 - this.main.hp / this.main.max) : 1;
    this.jam = [...this.robots.values()].filter((e) => e.k === "jammer");
    for (const s of this.structs.values()) {
      if (s.done < 1) continue;
      if (s.k === "gen") {
        if (!s.spark) firm += 8 + this.mods.gen;
        if (!s.spark && this.wave > 0 && this.rand() < dt * (fighting ? 0.013 : 0.004) / (1 + this.mods.gen / 3)) {
          s.spark = 1;
          this.dirtyS.add(s);
          this.news.push("A generator is sparking! Hold E to fix it");
        }
      } else if (s.k === "solar") {
        if (!fighting) this.charge(s, dt / SOLAR.fill);
        if (!fighting || s.grow > 0) { sun += SOLAR.make; panels.push(s); }
      }
    }
    if (this.event === "storm" && fighting) { firm = Math.floor(firm / 2); sun /= 2; }
    const supply = firm + sun;
    // Power goes to whatever was built first. Anything it cannot reach is dark until there is more.
    for (const s of this.structs.values()) {
      if (s.hot && s.hot <= this.t) { s.hot = 0; this.dirtyS.add(s); }
      const need = s.done < 1 || s.hot ? 0 : BUILD[s.k].power || 0, off = need > 0 && demand + need > supply;
      demand += need;
      if (!!s.off !== off) { s.off = off; this.dirtyS.add(s); }
      if (s.k === "shop" && need && !off) shops++;
    }
    // At night the batteries only give what the generators can't.
    if (fighting && sun && demand > firm) {
      const share = Math.min(1, (demand - firm) / sun);
      for (const s of panels) this.charge(s, (-dt / SOLAR.last) * share);
      if (panels.every((s) => !s.grow)) this.news.push("The solar panels have run flat until morning");
    }
    this.supply = supply; this.firm = firm; this.demand = demand; this.shops = Math.min(3, shops);
    for (const s of [...this.structs.values()]) {
      if (s.done < 1) { if (s.back) this.rearm(s, dt); continue; }
      if (s.k === "garden" && s.grow < 1) {
        const was = Math.floor(s.grow * 10);
        s.grow = Math.min(1, s.grow + dt / CROP.grow);
        if (Math.floor(s.grow * 10) !== was) this.dirtyS.add(s);
      } else if (s.k === "press") {
        if (this.ammo >= AMMO.idle * this.crew || this.scrap < AMMO.floor + AMMO.scrap) continue;
        const was = Math.floor(s.grow * 5);
        s.grow += dt / AMMO.auto;
        this.pressed(s);
        if (Math.floor(s.grow * 5) !== was) this.dirtyS.add(s);
      } else if (BUILD[s.k].gun) {
        s.cd -= dt;
        if (s.off || s.cd > 0) continue;
        // Longest reach is out the front, so which way you face it matters.
        const gun = BUILD[s.k].gun, high = s.mnt ? 1.5 * T : 0, front = (s.rot * Math.PI) / 2;
        let e = this.nearestRobot(s.l, s.x, s.y, gun.far * T + high);
        if (e && dist(e.x, e.y, s.x, s.y) - e.r > gun.near * T + high && Math.cos(Math.atan2(e.y - s.y, e.x - s.x) - front) < 0.62) e = this.nearestRobot(s.l, s.x, s.y, gun.near * T + high);
        if (!e || (this.jammed(s) && !s.hot) || (s.l === 1 && !this.clearShot(s.x, s.y, e.x, e.y))) { s.cd = 0.15; continue; }
        s.cd = gun.every / (s.hot ? SKILL.charge.speed : 1) / rush;
        this.fx.push(["t", s.l, s.x, s.y, r1(e.x), r1(e.y), s.id]);
        this.hurtRobot(e, gun.dmg * this.mods.turret, null, s.x, s.y);
      } else if (BUILD[s.k].zap) {
        s.cd -= dt;
        if (s.off || s.cd > 0 || (this.jammed(s) && !s.hot)) continue;
        const zap = BUILD[s.k].zap, hit = new Set(), path = [s.x, s.y];
        let x = s.x, y = s.y;
        for (let k = 0; k < zap.hits; k++) {
          const e = this.nearestRobot(0, x, y, (k ? zap.jump : zap.reach + (s.mnt ? 1.3 : 0)) * T, hit);
          if (!e) break;
          hit.add(e); (x = e.x), (y = e.y);
          path.push(r1(x), r1(y));
        }
        if (!hit.size) { s.cd = 0.2; continue; }
        s.cd = zap.every / (s.hot ? SKILL.charge.speed : 1) / rush;
        this.fx.push(["z", 0, path]);
        for (const e of hit) this.hurtRobot(e, zap.dmg * this.mods.turret);
      } else if (s.k === "medbay") {
        if (s.off) continue;
        const by = [...this.players.values()].filter((p) => p.l === 1 && !p.down && !p.away && dist(p.x, p.y, s.x, s.y) < T * 2.6), heal = 14 * (by.some((p) => p.role === "medic") ? MEDIC.bay : 1);
        for (const p of by) if (p.hp < p.max) p.hp = Math.min(p.max, p.hp + heal * dt);
      } else if (s.k === "mine") {
        for (const e of this.robots.values()) if (e.l === s.l && !BOTS[e.k].fly && dist(e.x, e.y, s.x, s.y) < e.r + 13) {
          if (this.taken.mines) { s.back = 1; s.done = 0; this.dirtyS.add(s); } else this.removeStruct(s);
          this.blast(s.l, s.x, s.y, 70, 85 * this.mods.turret, true);
          break;
        }
      } else if (this.event === "acid" && fighting && s.l === 0 && this.rand() < dt * 0.5) this.hurtStruct(s, s.max * 0.018, 0);
    }
  }

  // Pop-up mines: one that went off puts itself together again.
  rearm(s, dt) {
    const was = Math.floor(s.done * 10);
    s.done = Math.min(1, s.done + dt / PLAN.mines.back);
    if (s.done >= 1) { s.back = 0; s.hp = s.max; }
    if (Math.floor(s.done * 10) !== was) this.dirtyS.add(s);
  }
  // Live wire: a robot that hits a steel or blast wall gets the full force of the nearest working coil, and so do those behind it.
  shock(e, s) {
    if (!this.taken.live || (s.k !== "steel" && s.k !== "blast") || s.done < 1 || s.zapped > this.t) return;
    let coil = null, bd = PLAN.live.near * T + 1;
    for (const q of this.structs.values()) if (BUILD[q.k].zap && q.done >= 1 && !q.off && q.l === s.l && (q.hot || !this.jammed(q))) { const d = dist(q.x, q.y, s.x, s.y); if (d < bd) (bd = d), (coil = q); }
    if (!coil) return;
    s.zapped = this.t + PLAN.live.every;
    // From the wall into whatever hit it, then on through the robots crowding behind, as many as that coil can reach.
    const { zap } = BUILD[coil.k], hit = new Set([e]), path = [coil.x, coil.y, s.x, s.y, r1(e.x), r1(e.y)];
    for (let q = e; hit.size < zap.hits && (q = this.nearestRobot(s.l, q.x, q.y, PLAN.live.jump * T, hit)); ) { hit.add(q); path.push(r1(q.x), r1(q.y)); }
    this.fx.push(["z", s.l, path]);
    for (const q of hit) this.hurtRobot(q, zap.dmg * this.mods.turret);
  }

  // ---------- robots ----------
  computeFlow(l) {
    // Dijkstra from the hatch. Defenses cost extra by toughness, so robots favour gaps and weak spots.
    const f = this.flow[l].fill(Infinity), terr = this.terr[l], heap = [];
    const push = (i, c) => {
      if (c >= f[i]) return;
      f[i] = c;
      let k = heap.length;
      heap.push([c, i]);
      while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; }
    };
    for (const i of this.cellsOf(this.main)) push(i, 0);
    while (heap.length) {
      const [c, i] = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let k = 0; ;) { let m = k, a = 2 * k + 1; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (a + 1 < heap.length && heap[a + 1][0] < heap[m][0]) m = a + 1; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; }
      }
      if (c > f[i]) continue;
      const cx = i % W, cy = (i / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= W) continue;
        const n = ny * W + nx;
        let step = 1;
        if (terr[n]) { if (l === 0 || terr[n] === 3) continue; step = 3; }
        else {
          const s = this.structs.get(this.grid[l][n]);
          if (s && s.done >= 1 && BUILD[s.k].solid) step = 3 + Math.min(16, Math.round(s.hp / 28)); // whole numbers: f is 32-bit
        }
        push(n, c + step);
      }
    }
  }
  spawnRobot(k, l, x, y, big = false) {
    const def = BOTS[k], n = this.wave;
    const hp = def.hp * RAMP.health(n) * (def.boss ? 0.45 + 0.14 * this.fielded : 0.95 + 0.055 * this.fielded) * (big ? Math.max(2, (TITAN.hp[k] || 1) * TITAN.crew(this.fielded)) : 1);
    const e = { id: this.nextId++, k, l, x, y, hp, max: hp, r: def.r * (big ? TITAN.size : 1), big, size: big ? TITAN.size : 1, pow: big ? TITAN.dmg : 1, stage: TITAN.stages, cd: this.rand(), hunt: this.rand() < 0.25, raid: this.rand() < 0.6, dive: 0, slam: 5, sum: 8, face: 0, clock: 0 };
    this.robots.set(e.id, e);
    if (k === "worm") for (let j = 0; j < 11; j++) { const s = this.spawnRobot("seg", l, x, y, big); s.of = e; s.nth = j + 1; }
    if (def.boss) { this.news.push(`${bossName(k, big)} has awoken!`); this.fx.push(["roar", l, r1(x), r1(y), BOT_KINDS.indexOf(k), big ? 1 : 0]); }
    return e;
  }
  hurtRobot(e, dmg, p, sx, sy) {
    if (e.of) { e = e.of; dmg *= 0.4; }
    if (e.hp <= 0) return;
    if (e.k === "shield" && sx !== undefined && Math.cos(Math.atan2(sy - e.y, sx - e.x) - e.face) > 0.45) { dmg *= 0.2; if (this.rand() < 0.4) this.fx.push(["tink", e.l, r1(e.x), r1(e.y)]); }
    e.hp -= dmg;
    if (p) p.stats.damage += dmg;
    if (p?.role === "gunner" && e.l === 1 && this.holds(e)) e.chill = this.t + GUNNER.time;
    if (e.hp > 0) return;
    this.robots.delete(e.id);
    if (e.k === "worm") for (const s of [...this.robots.values()]) if (s.of === e) { this.robots.delete(s.id); this.fx.push(["die", s.l, r1(s.x), r1(s.y), BOT_KINDS.indexOf("seg")]); }
    if (e.k === "splitter") for (let j = 0; j < 3; j++) this.spawnRobot("mini", e.l, e.x + this.rand() * 16 - 8, e.y + this.rand() * 16 - 8);
    this.kills++;
    if (p) p.stats.kills++;
    if (BOTS[e.k].scrap > 1 || this.rand() < 0.35) this.gain(Math.round(BOTS[e.k].scrap * e.size * this.mods.salvage), e.l, e.x, e.y);
    this.fx.push(["die", e.l, r1(e.x), r1(e.y), BOT_KINDS.indexOf(e.k), e.big ? 1 : 0]);
    if (BOTS[e.k].boss) this.loot(e);
  }
  loot(e) {
    this.news.push(`${bossName(e.k, e.big)} is scrap metal! Everyone gets loot`);
    if (e.big) { this.main.hp = Math.min(this.main.max, this.main.hp + this.main.max * TITAN.weld); this.dirtyS.add(this.main); }
    this.fx.push(["loot", e.l, r1(e.x), r1(e.y)]);
    for (const p of this.players.values()) {
      const next = BETTER.filter((k) => !p.own.has(k));
      p.max = Math.min(160 + p.well, p.max + (e.big ? TITAN.health : 10));
      p.hp = p.down ? p.hp : p.max;
      p.nade = Math.min(GEAR.nade.max, p.nade + 2);
      p.band = Math.min(GEAR.band.max, p.band + (e.big ? GEAR.band.max : 2));
      if (next.length) {
        const k = this.pick(next), held = p.gun;
        // Hands full: a person finds it at their feet, a helper bot just swaps.
        if (!p.bot && this.handsFull(p)) this.dropGun(k, p.l, at(p.x, p.y)); else this.arm(p, k);
        if (!p.bot) p.gun = held;
        this.fx.push(["+", p.l, p.x, p.y, WEAPONS[k].name.toUpperCase() + "!", "scrap"]);
      }
    }
  }
  // Slow glowing bullets that can be sidestepped or jumped.
  fire(l, x, y, a, speed, dmg, life = 4) {
    const b = { id: this.nextId++, l, x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, dmg, t: life, by: this.foe };
    this.bullets.push(b);
    this.fx.push(["bul", l, r1(x), r1(y), r1(b.vx), r1(b.vy), life, b.id]);
  }
  updateBullets(dt) {
    this.bullets = this.bullets.filter((b) => {
      this.foe = b.by;
      b.x += b.vx * dt; b.y += b.vy * dt; b.t -= dt;
      let hit = b.t <= 0;
      if (!hit) for (const p of this.players.values()) if (p.l === b.l && !p.down && p.air <= 0 && dist(p.x, p.y, b.x, b.y) < 14) { this.hurtPlayer(p, b.dmg); hit = true; break; }
      const i = at(b.x, b.y), s = !hit && i >= 0 && this.structs.get(this.grid[b.l][i]);
      if (i < 0) hit = true;
      else if (s && s.done >= 1 && BUILD[s.k].solid) { this.hurtStruct(s, b.dmg * 1.4, b.l); hit = true; }
      if (hit) this.fx.push(["bx", b.l, r1(b.x), r1(b.y), b.id]);
      return !hit;
    });
  }
  // A shell that lands where the red ring is.
  lob(l, x0, y0, x, y, time, r, dmg) {
    this.fx.push(["lob", l, r1(x0), r1(y0), r1(x), r1(y), time, r]);
    const by = this.foe;
    this.later.push({ t: time, go: () => { this.foe = by; this.blast(l, x, y, r, dmg); } });
  }

  // ---------- wildlife ----------
  updateAnimals(dt) {
    let alive = 0;
    for (const a of [...this.animals.values()]) {
      if (a.dead) { if ((a.dead -= dt) <= 0) this.animals.delete(a.id); continue; }
      alive++;
      const def = ANIMALS[a.k];
      a.t -= dt; a.mad -= dt;
      let foe = null, fd = (a.scared > 0 ? 11 : 4.6) * T;
      a.scared -= dt;
      for (const p of this.players.values()) if (p.l === 0 && !p.down) { const d = dist(p.x, p.y, a.x, a.y); if (d < fd) (fd = d), (foe = p); }
      let v = def.speed;
      if (a.mad > 0 && foe) {
        a.dir = Math.atan2(foe.y - a.y, foe.x - a.x);
        if (fd < 24 && foe.air <= 0 && (a.cd -= dt) <= 0) { a.cd = 0.9; this.hurtPlayer(foe, def.dmg); }
      } else if (foe && a.k !== "boar") { a.dir = Math.atan2(a.y - foe.y, a.x - foe.x) + Math.sin(this.t * 2 + a.id) * 0.5; a.t = 0.6; a.go = true; }
      else {
        if (a.t <= 0) { a.t = 1 + this.rand() * 3; a.go = this.rand() < 0.6; a.dir = dist(a.x, a.y, CENTER, CENTER) > 23 * T ? Math.atan2(CENTER - a.y, CENTER - a.x) : this.rand() * 6.28; }
        v = a.go ? def.speed * 0.24 : 0;
      }
      if (v && slide(this, a, Math.cos(a.dir) * v * dt, Math.sin(a.dir) * v * dt, 8, true) >= 0) a.dir += 1.4 + this.rand();
    }
    this.herd -= dt;
    if (this.phase === "wave" || this.herd > 0 || alive >= Math.min(11, 4 + this.crew / 2)) return;
    this.herd = 2.5;
    const g = this.rand() * 6.28, d = (13 + this.rand() * 11) * T, x = CENTER + Math.cos(g) * d, y = CENTER + Math.sin(g) * d, q = this.rand();
    if (!solid(this, 0, at(x, y))) this.addAnimal(q < 0.4 ? "rabbit" : q < 0.8 ? "deer" : "boar", x, y);
  }
  addAnimal(k, x, y) {
    const a = { id: this.nextId++, k, l: 0, x, y, hp: ANIMALS[k].hp, dir: this.rand() * 6.28, t: 0, go: false, scared: 0, mad: 0, cd: 0, dead: 0, cut: 0 };
    this.animals.set(a.id, a);
    return a;
  }
  hurtAnimal(a, dmg, p) {
    if (a.dead) return;
    a.hp -= dmg;
    a.scared = 6;
    if (a.k === "boar") a.mad = 7;
    this.fx.push(["ow", 0, r1(a.x), r1(a.y), ""]);
    if (a.hp <= 0) { a.dead = 75; if (p) p.stats.hunted = (p.stats.hunted || 0) + 1; }
  }

  attack(e, i) {
    // Whatever tile stopped the robot is what it hits.
    if (i < 0 || e.cd > 0) return;
    const def = BOTS[e.k], s = this.structs.get(this.grid[e.l][i]);
    if (s) {
      e.cd = def.rate;
      if (e.k === "bomber") { this.robots.delete(e.id); this.blast(e.l, e.x, e.y, 58, def.dmg * (1 + 0.05 * this.wave)); return; }
      this.shock(e, s);
      this.hurtStruct(s, def.dmg * e.pow * (1 + 0.07 * this.wave), e.l);
    } else if (e.l === 1 && this.terr[1][i] && this.terr[1][i] !== 3) {
      e.cd = e.k === "driller" ? 0.28 : 0.9;
      this.setTerr(1, i, 0);
      this.fx.push(["dig", 1, mid(i % W), mid((i / W) | 0), 1]);
    }
  }
  updateRobot(e, dt) {
    const def = BOTS[e.k];
    this.foe = e.big ? `titan ${e.k}` : e.k;
    if (e.stun > this.t) return;
    e.cd -= dt;
    if (e.big && def.boss) this.stage(e);
    if (def.boss && e.k !== "boss") return updateBoss(this, e, dt);
    if (e.of) { for (const p of this.players.values()) if (p.l === e.l && !p.down && p.air <= 0 && e.cd <= 0 && dist(p.x, p.y, e.x, e.y) < (e.big ? e.r * TITAN.body + 9 : 24)) { e.cd = def.rate; this.hurtPlayer(p, def.dmg * e.pow); } return; }
    let prey = null, pd = 1e9;
    for (const p of this.players.values()) if (p.l === e.l && !p.down && !p.away) { const d = dist(p.x, p.y, e.x, e.y); if (d < pd) (pd = d), (prey = p); }
    if (prey && !def.range && e.k !== "bomber" && pd < e.r * (e.big ? TITAN.body : 1) + PLAYER_R + 9 && e.cd <= 0 && prey.air <= 0) {
      e.cd = def.rate;
      this.hurtPlayer(prey, Math.min(def.dmg, 45) * e.pow * (1 + 0.03 * this.wave));
    }
    if (def.range && e.cd <= 0) {
      let tx, ty, s = null, bd = def.range * T;
      for (const q of this.structs.values()) {
        if (q.done < 1 || (q.l !== 2 && q.l !== e.l) || q.k === "breach" || q.k === "mine") continue;
        if (def.fly && isWall(q.k)) continue; // walls are nothing to a flier, it wants what is behind them
        const d = dist(q.x, q.y, e.x, e.y) - (q === this.main ? T : 0);
        if (d < bd) (bd = d), (s = q);
      }
      if (prey && pd < bd) this.hurtPlayer(prey, def.dmg), (tx = prey.x), (ty = prey.y);
      else if (s) this.hurtStruct(s, def.dmg * (1 + 0.04 * this.wave), e.l), (tx = s.x), (ty = s.y);
      if (tx !== undefined) { e.cd = def.rate; if (!def.fly) e.still = 0.6; this.fx.push(["g", e.l, r1(e.x), r1(e.y), r1(tx), r1(ty)]); }
      else e.cd = 0.25;
    }
    if (e.k === "welder" && (e.clock -= dt) <= 0) {
      e.clock = 1.1;
      let n = 0;
      for (const o of this.robots.values()) if (o !== e && !o.of && o.l === e.l && o.hp < o.max && dist(o.x, o.y, e.x, e.y) < 3.4 * T) { o.hp = Math.min(o.max, o.hp + Math.min(40, o.max * 0.1)); if (n++ < 4) this.fx.push(["mend", e.l, r1(e.x), r1(e.y), r1(o.x), r1(o.y)]); }
    }
    if (e.k === "mortar") {
      const dc = dist(e.x, e.y, CENTER, CENTER);
      if (e.cd <= 0 && dc < 14 * T) {
        e.cd = def.rate;
        const near = [...this.structs.values()].filter((s) => s.done >= 1 && s.l === 0 && s.k !== "mine" && dist(s.x, s.y, e.x, e.y) < 10 * T);
        const s = prey && pd < 9 * T && this.rand() < 0.5 ? prey : near.length ? this.pick(near) : this.main;
        this.lob(0, e.x, e.y, s.x + this.rand() * 30 - 15, s.y + this.rand() * 30 - 15, 1.6, 52, def.dmg * (1 + 0.04 * this.wave));
      }
      if (dc < 10.5 * T) return;
    }
    if (e.k === "boss") {
      const angry = e.hp < e.max / 2;
      if (angry && !e.rage) { e.rage = true; this.fx.push(["roar", 0, r1(e.x), r1(e.y), BOT_KINDS.indexOf("boss"), 0]); }
      const reach = e.big ? 175 : 95, shots = e.big ? 20 : 12;
      e.slam -= dt; e.sum -= dt;
      if (e.slam <= 0) { e.slam = angry ? 3.4 : 6; this.blast(0, e.x, e.y, reach, (60 + 5 * this.wave) * e.pow); if (angry) for (let k = 0; k < shots; k++) this.fire(0, e.x, e.y, (k / shots) * 6.283 + e.clock, 120, 12 * e.pow, 3.2); e.clock += 0.3; }
      else if (e.slam < 1.2 && !e.told) { e.told = true; this.fx.push(["warn", 0, r1(e.x), r1(e.y), reach]); }
      if (e.slam > 2) e.told = false;
      if (e.slam < 1.2) return;
      if (e.sum <= 0 && this.robots.size < 130) { e.sum = 9; for (let k = 0; k < 3; k++) this.spawnRobot("scuttler", 0, e.x + this.rand() * 40 - 20, e.y + this.rand() * 40 - 20); }
    }
    if ((e.still = (e.still || 0) - dt) > 0) return;
    if (e.l === 0 && (e.k === "driller" || e.k === "scuttler" || e.k === "runner")) this.maybeDive(e, dt);
    let tx = CENTER, ty = CENTER;
    if (!def.fly) {
      if (prey && e.hunt && pd < 5 * T && e.k !== "bomber" && e.k !== "boss") (tx = prey.x), (ty = prey.y);
      else if (this.raidTarget(e, dt)) {
        const s = e.mark;
        tx = s.x; ty = s.y;
        if (dist(tx, ty, e.x, e.y) < e.r + 14) { this.attack(e, s.cy * W + s.cx); return; }
      } else {
        const cx = Math.floor(e.x / T), cy = Math.floor(e.y / T), f = this.flow[e.l];
        let best = f[cy * W + cx] ?? Infinity;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= W) continue;
          if (dx && dy && (solid(this, e.l, cy * W + nx, true) || solid(this, e.l, ny * W + cx, true))) continue;
          const v = f[ny * W + nx];
          if (v < best) (best = v), (tx = mid(nx)), (ty = mid(ny));
        }
      }
    }
    let dx = tx - e.x, dy = ty - e.y;
    const d = Math.hypot(dx, dy) || 1, v = def.speed * (e.big ? TITAN.speed : def.boss ? 1 : RAMP.speed(this.wave)) * (e.rage ? 1.6 : 1) * (this.event === "swarm" ? 1.1 : 1) * (e.snare > this.t ? SKILL.bramble.slow : e.chill > this.t ? GUNNER.slow : 1) * dt;
    e.face = Math.atan2(dy, dx);
    dx = (dx / d) * Math.min(v, d); dy = (dy / d) * Math.min(v, d);
    if (def.fly) { if (d > T * 2.6) (e.x += dx), (e.y += dy); return; }
    const hit = slide(this, e, dx, dy, Math.min(e.r, 11), true);
    if (hit >= 0) this.attack(e, hit);
  }
  // A Titan loses a quarter of its health at a time. Each time it roars, sheds scrap for the crew and calls for help.
  stage(e) {
    const left = Math.ceil((e.hp / e.max) * TITAN.stages);
    if (left >= e.stage) return;
    e.stage = left;
    this.fx.push(["roar", e.l, r1(e.x), r1(e.y), BOT_KINDS.indexOf(e.k), 0]);
    this.news.push(`${bossName(e.k, true)} is down to ${Math.round((left / TITAN.stages) * 100)}% and calls for help!`);
    this.gain(10 + 4 * this.fielded, e.l, e.x, e.y);
    const help = this.wave < 10 ? ["scuttler", "runner", "saw"] : ["runner", "saw", "shield", "bomber"];
    for (let k = 0; k < 3 + Math.ceil(this.fielded / 2) && this.robots.size < 130; k++) { const [x, y] = this.edgeSpot(this.pick(this.dirs)); this.spawnRobot(this.pick(help), 0, x, y); }
  }
  // Raiders peel off to smash whatever the crew built nearby instead of beelining for the hatch.
  raidTarget(e, dt) {
    if (!e.raid && e.k !== "brute" && e.k !== "boss") return null;
    e.look = (e.look || 0) - dt;
    if (e.look <= 0) {
      e.look = 0.8 + this.rand() * 0.5;
      e.mark = null;
      let bd = (e.mad ? 7 : 3.2) * T;
      for (const s of this.structs.values()) {
        if (s === this.main || s.done < 1 || s.mnt || s.k === "breach" || s.k === "mine" || (s.l !== 2 && s.l !== e.l)) continue;
        const d = dist(s.x, s.y, e.x, e.y);
        if (d < bd && (e.l === 0 || this.clearShot(e.x, e.y, s.x, s.y))) (bd = d), (e.mark = s);
      }
      if (e.mark) e.mad = true;
    }
    if (e.mark && (e.mark.done < 1 || !this.structs.has(e.mark.id))) (e.mark = null), (e.look = 0.1);
    return e.mark;
  }
  openBreach(cx, cy) {
    this.setTerr(1, cy * W + cx, 0);
    this.news.push("BREACH! Robots are tunneling in underground");
    this.fx.push(["breach", 0, mid(cx), mid(cy)]);
    return this.addStruct("breach", 2, cx, cy, true);
  }
  // The early breach: a few robots come up through the floor on the side the wave attacks from.
  // Sealing it sends the rest round by the surface.
  burrow(q) {
    if (!this.hole) {
      for (let k = 0; k < 80 && !this.hole; k++) {
        const a = (q.dir - 1) * 1.571 + (this.rand() - 0.5) * (1 + k / 40), d = 9 + this.rand() * 2;
        const cx = MID + Math.round(Math.cos(a) * d), cy = MID + Math.round(Math.sin(a) * d), i = cy * W + cx;
        if (this.terr[0][i] || this.terr[1][i] === 3 || this.grid[0][i] || this.grid[1][i] || this.flow[1][i] === Infinity) continue;
        this.hole = this.openBreach(cx, cy);
      }
    }
    if (!this.hole || !this.structs.has(this.hole.id)) return false;
    this.spawnRobot(q.k, 1, this.hole.x, this.hole.y);
    return true;
  }
  maybeDive(e, dt) {
    const d = dist(e.x, e.y, CENTER, CENTER);
    if (e.k === "driller") {
      if (d > 17 * T || d < 6 * T) return;
      e.dive += dt;
      if (e.dive < 2.2) { if (e.dive - dt <= 0) this.fx.push(["warn", 0, r1(e.x), r1(e.y), 30]); e.still = 0.1; return; }
      const i = at(e.x, e.y), cx = i % W, cy = (i / W) | 0;
      if (this.terr[1][i] === 3 || this.grid[0][i] || this.grid[1][i]) { e.dive = 1; e.still = 0; return; }
      this.openBreach(cx, cy);
      e.l = 1;
      return;
    }
    if (e.hunt) return;
    for (const s of this.structs.values()) if (s.k === "breach" && dist(s.x, s.y, e.x, e.y) < T * 1.6) { e.l = 1; e.x = s.x; e.y = s.y; return; }
  }
  separate() {
    // Bucketed so a full wave stays cheap.
    const cells = new Map();
    for (const e of this.robots.values()) {
      const key = (e.l * W + Math.floor(e.y / T)) * W + Math.floor(e.x / T);
      for (const n of [key, key - 1, key - W]) for (const o of cells.get(n) || []) {
        if (o.l !== e.l || e.of || o.of || BOTS[e.k].boss !== BOTS[o.k].boss || BOTS[e.k].fly !== BOTS[o.k].fly) continue;
        const dx = e.x - o.x, dy = e.y - o.y, d = Math.hypot(dx, dy) || 0.1, gap = (e.r + o.r) * 0.85 - d;
        if (gap <= 0) continue;
        const push = Math.min(2, gap / 2), a = e.k === "boss" ? 0 : 1, b = o.k === "boss" ? 0 : 1;
        if (BOTS[e.k].fly) { e.x += (dx / d) * push; e.y += (dy / d) * push; o.x -= (dx / d) * push; o.y -= (dy / d) * push; continue; } // up in the air there is nothing to bump into
        slide(this, e, (dx / d) * push * a, (dy / d) * push * a, Math.min(e.r, 11), true);
        slide(this, o, (-dx / d) * push * b, (-dy / d) * push * b, Math.min(o.r, 11), true);
      }
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(e);
    }
  }

  // ---------- waves ----------
  isBoss(n) { const b = bossesFor(n); return !!b.titan || b.minis.length > 0; }
  planWave() {
    // Decided during the break so the crew can see which sides to fortify.
    const n = this.wave + 1;
    const count = n < 2 ? 1 : n < 5 ? 2 : n < 9 ? 3 : 4;
    const all = [0, 1, 2, 3].sort(() => this.rand() - 0.5);
    this.dirs = all.slice(0, count);
    this.event = n >= 3 && !this.isBoss(n) && this.rand() < 0.45 ? this.pick(Object.keys(EVENTS)) : null;
  }
  startWave() {
    this.wave++;
    this.foes = {};
    const n = this.wave;
    this.closeVote();
    this.fielded = Math.max(1, this.crew);
    const need = this.crew * FOOD.each;
    const ok = this.food >= need;
    const goal = FOOD.goal(this.crew, n);
    this.wellFed = this.crew > 0 && this.food >= goal;
    this.food = Math.max(0, this.food - (this.wellFed ? goal - need : need));
    for (const p of this.players.values()) { p.fed = ok; p.ready = false; this.feed(p, this.wellFed ? FOOD.hp : 0); }
    if (!ok) this.news.push("Not enough food! The crew is hungry: slower, and health stops coming back");
    else if (this.wellFed) this.news.push(`Well fed! The crew ate ${goal - need} food. Everyone has +${FOOD.hp} health this wave`);
    const meal = this.mealNeed;
    this.feast = this.stew >= meal;
    if (this.feast) { this.stew = Math.min(this.stew - meal, meal); this.news.push(`The crew ate well. ${MEAL.text} this wave`); }
    let budget = (8 + 6 * n + 1.3 * n ** 1.8) * (0.45 + 0.3 * this.fielded) * RAMP.count(n, this.fielded) * RAMP.ease(n);
    const list = [];
    const { titan, minis } = bossesFor(n);
    if (titan) budget = Math.min(budget * 0.4, TITAN.crowd(this.fielded)); // the Titan is the fight, not the crowd around it
    else if (minis.length) budget *= 0.55;
    const usual = Object.keys(BOTS).filter((k) => BOTS[k].from <= n), swarm = this.event === "swarm", pool = swarm ? ["runner"] : usual;
    const weight = (k) => (k === "scuttler" ? 5 : k === "runner" ? 3 : k === "brute" ? 1.3 : k === "bomber" ? 2 : k === "driller" || k === "welder" || k === "mortar" ? 0.8 : k === "jammer" ? 0.5 : 1.6) * (BOTS[k].from === n ? 2.5 : 1);
    const total = pool.reduce((a, k) => a + weight(k), 0);
    const each = usual.reduce((a, k) => a + weight(k) * BOTS[k].cost, 0) / usual.reduce((a, k) => a + weight(k), 0); // what one robot costs this wave, on average
    const most = Math.min(420, swarm ? Math.ceil((budget / each) * RAMP.swarm) : 420);
    while (budget > 0 && list.length < most) {
      let r = this.rand() * total, k = pool[0];
      for (const q of pool) if ((r -= weight(q)) <= 0) { k = q; break; }
      list.push(k);
      budget -= BOTS[k].cost;
    }
    const span = Math.min(44, 13 + n * 2.2);
    this.queue = list.map((k, j) => ({ k, at: (j / list.length) * span + this.rand() * 2, dir: this.pick(this.dirs) })).sort((a, b) => a.at - b.at);
    // The Titan walks in first, and any mini boss once the fight is under way.
    for (const k of minis) this.queue.push({ k, at: titan ? 25 : 5, dir: this.pick(this.dirs) });
    if (titan) this.queue.push({ k: titan, big: true, at: 5, dir: this.pick(this.dirs) });
    this.queue.sort((a, b) => a.at - b.at);
    this.hole = null;
    const dig = n === BREACH_WAVE && this.fielded > 1; // someone alone can't hold both layers this early
    if (dig) {
      // Taken out of the wave, not added to it.
      const few = Math.min(8, 1 + Math.floor(this.fielded / 2));
      this.queue.splice(0, few);
      for (let j = 0; j < few; j++) this.queue.push({ k: "scuttler", at: 8 + j * 1.2, dir: this.dirs[0], below: true });
      this.queue.sort((a, b) => a.at - b.at);
    } else if (this.taken.rats) {
      // Also out of the wave, spread over it. Seal the breach and the rest have to walk.
      const can = this.queue.filter((q) => !q.big && PLAN.rats.kinds.includes(q.k)), few = Math.min(PLAN.rats.most, Math.ceil(this.queue.length * PLAN.rats.share), can.length);
      for (let j = 0; j < few; j++) { const q = can[Math.floor((j * can.length) / few)]; q.below = true; q.dir = this.dirs[0]; }
    }
    this.phase = "wave";
    this.timer = 0;
    this.fx.push(["siren"]);
    const fresh = pool.filter((k) => BOTS[k].from === n && n > 1);
    this.news.push(`Wave ${n} from the ${this.dirs.map((d) => DIRS[d]).join(" and ")}${titan ? `. ${bossName(titan, true)} is coming!` : minis.length ? `. ${minis.map((k) => bossName(k)).join(" and ")} is coming`.replace(/( and .*) is/, "$1 are") : fresh.length ? `. New: ${fresh.join(", ")}` : ""}`);
    if (this.queue.some((q) => q.below)) this.news.push(`Something is digging underground, to the ${DIRS[this.dirs[0]]}`);
  }
  edgeSpot(dir) {
    for (let k = 0; ; k++) {
      const a = 5 + Math.floor(this.rand() * (W - 10)), b = 1 + Math.floor(this.rand() * 2);
      const [cx, cy] = dir === 0 ? [a, b] : dir === 1 ? [W - 1 - b, a] : dir === 2 ? [a, W - 1 - b] : [b, a];
      if (this.flow[0][cy * W + cx] < Infinity || k > 60) return [mid(cx), mid(cy)];
    }
  }
  endWave() {
    this.phase = "rest";
    this.feast = this.wellFed = false;
    for (const p of this.players.values()) this.feed(p, 0);
    this.timer = REST_TIME + (bossesFor(this.wave + 1).titan ? TITAN.rest : 0);
    this.event = null;
    for (const p of this.players.values()) if (p.down) p.down = Math.min(p.down, 0.1);
    this.scrap += 15 + 5 * this.crew;
    for (const p of this.players.values()) { p.nade = Math.min(GEAR.nade.max, p.nade + 1); p.band = Math.min(GEAR.band.max, p.band + GEAR.band.free); }
    this.news.push(`Wave ${this.wave} survived! Patch it up. +${15 + 5 * this.crew} scrap`);
    this.fx.push(["clear"]);
    this.planWave();
    const left = UPGRADES.filter((u) => (this.taken[u.id] || 0) < (u.once ? 1 : 3)).sort(() => this.rand() - 0.5);
    const plan = left.find((u) => u.once), cards = [plan, ...left.filter((u) => u !== plan)].filter(Boolean).slice(0, 3);
    this.vote = { cards: cards.map((u) => u.id), by: new Map(), left: VOTE_TIME, dirty: true };
    // Supply drop: worth a run outside the walls.
    for (let k = 0; k < 50; k++) {
      const a = this.rand() * 6.28, d = 12 + this.rand() * 9;
      const i = Math.round(MID + Math.sin(a) * d) * W + Math.round(MID + Math.cos(a) * d);
      if (this.terr[0][i] || this.grid[0][i] || this.bridges.includes(i)) continue;
      this.setTerr(0, i, 9);
      this.fx.push(["drop", 0, mid(i % W), mid((i / W) | 0)]);
      break;
    }
    // Scrap keeps coming: a couple of new wrecks blow in every break.
    for (let k = 0; k < 4; k++) {
      const i = (4 + Math.floor(this.rand() * (W - 8))) * W + 4 + Math.floor(this.rand() * (W - 8));
      if (!this.terr[0][i] && !this.grid[0][i] && !this.bridges.includes(i) && dist(mid(i % W), mid((i / W) | 0), CENTER, CENTER) > 9 * T) this.setTerr(0, i, 8);
    }
    // Dawn: the big night is over, unless its Titan is somehow still standing. Everything waits until the host decides what is next.
    if (!this.won && this.wave >= WIN_WAVE && ![...this.robots.values()].some((e) => e.big)) { this.won = true; this.phase = "won"; }
  }
  // The crew has won, and wants more.
  keepGoing() {
    if (this.phase !== "won") return;
    this.phase = "rest";
    if (this.vote) this.vote.left = VOTE_TIME;
    this.news.push("Endless mode. See how long you can hold");
  }
  closeVote() {
    const v = this.vote;
    if (!v) return;
    this.vote = null;
    const n = [0, 0, 0];
    for (const c of v.by.values()) n[c]++;
    const top = Math.max(...n), id = v.cards[this.pick([0, 1, 2].filter((i) => n[i] === top && v.cards[i]))];
    if (!id) return;
    this.taken[id] = (this.taken[id] || 0) + 1;
    const m = this.mods;
    this.newUp = true;
    if (id === "turret") m.turret *= 1.25;
    else if (id === "gen") m.gen += 3;
    else if (id === "salvage") m.salvage *= 1.3;
    else if (id === "patch") { this.main.hp = Math.min(this.main.max, this.main.hp + this.main.max / 2); this.dirtyS.add(this.main); }
    else if (id === "wall") {
      m.wall *= 1.25;
      for (const s of this.structs.values()) if (s !== this.main && s.k !== "breach") { s.max = Math.round(s.max * 1.25); if (s.done >= 1) s.hp = Math.min(s.max, s.hp * 1.25); this.dirtyS.add(s); }
    }
    this.news.push(`The crew chose ${UPGRADES.find((u) => u.id === id).name}`);
    this.fx.push(["up"]);
  }
  finish() {
    if (this.phase === "over") return;
    this.phase = "over";
    this.timer = 0;
    this.vote = null;
    this.fx.push(["x", 0, CENTER, CENTER, 240], ["x", 1, CENTER, CENTER, 240], ["over"]);
  }
  results() {
    const rows = [...this.players.values()].map((p) => ({ id: p.id, name: p.name, role: p.role, bot: p.bot, from: p.from, ...Object.fromEntries(Object.entries(p.stats).map(([k, v]) => [k, Math.round(v)])) }));
    const awards = [["kills", "Robot Wrecker", "kills"], ["built", "Master Builder", "built"], ["fixed", "Duct Tape Hero", "repaired"], ["dug", "Mole Person", "scrap dug"], ["food", "Tomato Tycoon", "food grown"], ["revived", "Guardian Angel", "revives"]]
      .map(([k, title, unit]) => { const best = rows.reduce((a, b) => (b[k] > (a?.[k] || 0) ? b : a), null); return best && { title, name: best.name, role: best.role, value: best[k], unit }; }).filter(Boolean);
    const ended = this.phase === "over";
    return { ended, won: this.won, held: ended ? this.wave - 1 : this.wave, people: this.peak, map: this.map, run: this.seed, wave: this.wave, kills: this.kills, wrecked: this.wrecked, rows, awards };
  }

  begin() {
    // Called once the lobby closes: stock scales with the crew.
    const n = this.crew;
    this.scrap = 90 + 30 * n;
    this.food = 4 + n;
    this.ammo = AMMO.start * n;
    this.scatter(n);
  }

  step(dt) {
    this.t += dt;
    if (this.phase === "over" || this.phase === "won") return;
    if (this.flowDirty && this.t - this.flowAt > 0.4) {
      this.flowDirty = false;
      this.flowAt = this.t;
      this.computeFlow(0);
      this.computeFlow(1);
    }
    for (const p of this.players.values()) this.updatePlayer(p, dt);
    this.updateStructs(dt);
    this.updateZones(dt);
    for (const e of [...this.robots.values()]) if (this.robots.has(e.id)) this.updateRobot(e, dt);
    this.separate();
    this.updateBullets(dt);
    this.updateAnimals(dt);
    for (const q of this.later) if ((q.t -= dt) <= 0) q.go();
    this.later = this.later.filter((q) => q.t > 0);
    if (this.phase === "over") return;
    if (this.phase === "wave") {
      this.timer += dt;
      while (this.queue.length && this.queue[0].at <= this.timer && this.robots.size < 140) {
        const q = this.queue.shift();
        if (q.below && this.burrow(q)) continue;
        const [x, y] = this.edgeSpot(q.dir);
        this.spawnRobot(q.k, 0, x, y, q.big);
      }
      const limit = !this.isBoss(this.wave) ? 170 : [...this.robots.values()].some((e) => e.big) ? TITAN.limit : 280;
      if (!this.queue.length && (!this.robots.size || this.timer > limit)) this.endWave();
    } else {
      this.timer -= dt;
      if (this.vote && (this.vote.left -= dt) <= 0) this.closeVote();
      let humans = 0, ready = 0;
      for (const p of this.players.values()) if (!p.bot && !p.away) { humans++; if (p.ready) ready++; }
      this.ready = [ready, Math.ceil(humans * 0.6)];
      if (humans && ready >= humans * 0.6 && this.timer > 3) this.timer = 3;
      if (this.timer <= 0) this.startWave();
    }
  }

  // ---------- wire format ----------
  packStruct(s) {
    return [s.id, KINDS.indexOf(s.k), s.cx, s.cy, s.l, Math.ceil(s.hp), s.max, Math.round(s.done * 100), Math.round(s.grow * 100), (s.spark ? 1 : 0) | (s.ruin ? 2 : 0) | (s.mnt ? 4 : 0) | (s.up ? 8 : 0) | (s.off ? 16 : 0) | (s.hot ? 32 : 0), s.rot];
  }
  // Everybody's numbers for the leaderboard.
  scores() { return [...this.players.values()].map((p) => [p.id, ...SCORES.map(([k]) => Math.round(p.stats[k]))]); }
  full() {
    return { U: this.taken, mp: this.map, br: this.bridges, pl: this.places, L: this.scores(), terr: this.terr.map((a) => String.fromCharCode(...a.map((v) => v + 48))), S: [...this.structs.values()].map((s) => this.packStruct(s)) };
  }
  // Everything that changed since the last call. One string serves the whole room.
  delta() {
    const d = {
      t: Math.round(this.t * 1000), ph: this.phase, tm: Math.max(0, r1(this.timer)), w: this.wave, wn: this.won ? 1 : 0,
      sc: this.scrap, fo: this.food, am: [this.ammo, this.ammoMax], mt: this.meat, ml: [this.stew, this.mealNeed, this.feast ? 1 : 0, this.wellFed ? 1 : 0], pw: [this.supply, this.demand, this.firm], di: this.dirs, ev: this.event, lt: this.strays.map((o) => [GUNS.indexOf(o.k), o.l, o.i]), rd: this.ready, qu: this.queue.length,
      P: [...this.players.values()].map((p) => [p.id, r1(p.x), r1(p.y), Math.round(p.aim * 100) / 100, Math.ceil(p.hp), p.l,
        (p.down ? 1 : 0) | (p.fed ? 0 : 2) | (p.away ? 4 : 0) | (p.ready ? 8 : 0) | (p.inp.work && p.act ? 16 : 0) | (p.air > 0 ? 32 : 0) | (p.heal > 0 ? 64 : 0) | (p.kit ? 256 : 0), p.warp,
        p.down ? Math.ceil(p.down) : 0, GUNS.indexOf(p.gun), p.nade, p.band, p.meat, GUNS.reduce((a, k, i) => a | (p.own.has(k) ? 1 << i : 0), 0), p.max, this.clip(p), p.load > 0 ? Math.max(1, Math.round((1 - p.load / WEAPONS[p.gun].load) * 100)) : 0, Math.ceil(p.rest), BUFFS.reduce((a, k, i) => a | (p.buff[k] > this.t ? 1 << i : 0), 0), ...(p.act && !p.down ? [Math.round(p.act[0]), Math.round(p.act[1]), Math.round(clamp(p.prog, 0, 1) * 100)] : [])]),
      E: [...this.robots.values()].map((e) => [e.id, BOT_KINDS.indexOf(e.k), Math.round(e.x), Math.round(e.y), Math.max(1, Math.round((e.hp / e.max) * 100)), e.l, ...(e.big || e.stun > this.t || e.chill > this.t ? [(e.big ? 1 : 0) | (e.stun > this.t ? 2 : 0) | (e.chill > this.t ? 4 : 0)] : [])]),
    };
    if (this.animals.size) d.A = [...this.animals.values()].map((a) => [a.id, ANIMAL_KINDS.indexOf(a.k), Math.round(a.x), Math.round(a.y), a.dead ? 1 : 0]);
    if (this.zones.length) d.Z = this.zones.map((z) => [ZONES.indexOf(z.k), z.l, Math.round(z.x), Math.round(z.y), Math.round(z.r), r1(z.t), ...(z.full ? [Math.ceil((z.left / z.full) * 100)] : z.time ? [Math.ceil((z.t / z.time) * 100)] : [])]);
    if (this.dirtyS.size) d.S = [...this.dirtyS].map((s) => this.packStruct(s));
    if (this.newUp) { d.U = this.taken; this.newUp = false; }
    if (this.gone.length) d.G = this.gone;
    if (this.dirtyT.length) d.T = this.dirtyT;
    if (this.fx.length) d.F = this.fx;
    if (this.news.length) d.N = this.news;
    if (this.vote) d.V = [this.vote.cards, [0, 1, 2].map((i) => [...this.vote.by.values()].filter((v) => v === i).length), Math.ceil(this.vote.left)];
    // The scores go out at most once a second, and only when they changed.
    if (this.t - (this.scoreAt ?? -9) >= 1) { const L = this.scores(), sig = L.join(";"); this.scoreAt = this.t; if (sig !== this.scoreSig) { this.scoreSig = sig; d.L = L; } }
    this.dirtyS.clear();
    this.gone = []; this.dirtyT = []; this.fx = []; this.news = [];
    return d;
  }
}
