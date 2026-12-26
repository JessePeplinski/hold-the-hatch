// Draws the world with three.js, plus a flat canvas on top for names, health bars and hints.
// World x and y become x and z here; height is y. Everything that moves is drawn with instancing.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { STREET } from "../town.js";
import { W, T, MID, SIZE, ROLES, SKILLS, BUILD, NEXT, rootOf, isWall, BOTS, BOT_KINDS, TITAN, CALLOUTS, PINGS, PING_LIFE, JUMP, GUNS, WEAPONS, LOOK, LOOK_KEYS, lookFor } from "../defs.js";
import { model, hash } from "./models.js";
import { Town } from "./town.js";
import { drill } from "./reload.js";
import { TILT, FOV } from "./sight.js";
import { GRIP, POSE, muzzleOf, onGun } from "./grips.js";
const TAU = Math.PI * 2, C = (MID + 0.5) * T;
const canvas = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;
const GUN = { turret: "gun", turret2: "gun2", turret3: "gun3" }; // the part of each turret that turns
const TOP = { wall: 22, steel: 26, blast: 31, tower: 46, tower2: 46, tower3: 46 }; // how high you stand on each thing
const PACKS = { bedroll: ["bag", "bedroll"], toolbox: [null, "toolbox"], tank: [null, "tank"], charm: ["bag", "scarf", "charm"] }; // [as it is, in your colour, anything small as it is]
const BONES = { arm: [6.6, 6.2], leg: [6.3, 6.2] }, HIP = -5.8; // bone lengths and hip height
// How people move their feet. Faster means longer strides more than quicker ones, and a foot lands just ahead of the hips and leaves well behind them.
const REACH_OF = 14.4, AHEAD = 6, TOE = [3.1, -1.9]; // how far a planted foot travels under the body, how far ahead it lands, and where the toe is from the ankle
const cycleOf = (v) => 24 + v * 0.25; // ground covered by one step of each foot, at a speed
const plantOf = (v) => Math.min(0.6, (REACH_OF * POSE.size) / cycleOf(v)); // the share of that each foot spends on the ground
const hurry = (v) => Math.max(0, Math.min(1, (v - 60) / 80)); // 0 walking, 1 running
const mix = (a, b, k) => a + (b - a) * k;
const TWIST = { pistol: -0.2, revolver: -0.2, rocket: -0.6, fists: -0.25 }; // how far the chest turns to bring the left hand forward. Long guns: -0.6
const CLOTH = { builder: "#8b7a5c", gunner: "#5b6147", digger: "#6f665f", farmer: "#77694c", sparky: "#4e5b68", medic: "#6c7672", armorer: "#5d5350", cook: "#847a6c" }, DENIM = "#46505c";
// Which job set it down.
const SET_DOWN = { heal: "medic", crate: "armorer", tools: "builder", stew: "cook" };
const zoneColor = (k) => (k === "heal" ? "#7dffa6" : SET_DOWN[k] ? ROLES[SET_DOWN[k]].color : "#8fce5a");
const HELD = { builder: "hammer", gunner: "rifle", digger: "pick", farmer: "basket", sparky: "wrench", medic: "band", armorer: "ammobox", cook: "pan" };
// Each gun's muzzle: how big the flash is, how many puffs of smoke, and how thick they are.
const BLAST = { pistol: [0.8, 2, 0.75], rifle: [0.9, 2, 0.85], shotgun: [1.5, 7, 1.2], smg: [0.7, 1, 0.8], sniper: [1.4, 5, 1.1], rocket: [1.6, 5, 1.3], revolver: [1.25, 4, 1], nailer: [0.35, 2, 0.6], lmg: [0.95, 1, 0.9], launcher: [0.9, 6, 1.1], arc: [0.7, 1, 0.5] };
const HAFT = { hammer: 3, pick: 5, wrench: 2, pan: 3 }; // how far up the handle a tool is held
const ground = (v, l, x, y) => { const s = v.structs.get(v.grid[l][Math.floor(y / T) * W + Math.floor(x / T)]); return !s || s.done < 1 ? 0 : TOP[s.k] || (BUILD[s.k].solid === 2 && s.k !== "main" ? 22 : 0); };

const OUT = 800, FADE = 64, DEEP = 9, WOODS = "#5d5238"; // how far the land goes on past the map, how wide the blend is, tiles of solid earth below, and the shade under the trees

// Matrices are reused every frame, so nothing is thrown away while playing.
const pool = []; let used = 0;
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(0, 0, 0, "YZX"), _c = new THREE.Color(), WHITE = new THREE.Color(1, 1, 1), IDENT = new THREE.Matrix4();
function M(parent, x, y, z, ry = 0, rx = 0, rz = 0, s = 1, sy = s, sz = s) {
  const m = (pool[used++] ||= new THREE.Matrix4());
  m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(s, sy, sz));
  return parent ? m.premultiply(parent) : m;
}
const joined = (a, b) => (pool[used++] ||= new THREE.Matrix4()).multiplyMatrices(a, b);
const colors = {};
// Dyed cloth that has seen some weather: the same hue, duller and darker.
const faded = {}, worn = (c) => (faded[c] ||= (() => { const h = {}, k = new THREE.Color(c); k.getHSL(h, THREE.SRGBColorSpace); return k.setHSL(h.h, h.s * 0.52, h.l * 0.78, THREE.SRGBColorSpace); })());
const C3 = (c) => (typeof c === "string" ? (colors[c] ||= new THREE.Color(c)) : c);

class Batch {
  constructor(geo, mat, group, shadow, order = 0) { Object.assign(this, { geo, mat, group, shadow, order, n: 0, cap: 0 }); }
  grow() {
    const old = this.mesh, cap = Math.max(16, this.cap * 2), m = new THREE.InstancedMesh(this.geo, this.mat, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; m.castShadow = this.shadow; m.receiveShadow = this.shadow; m.renderOrder = this.order;
    if (old) { m.instanceMatrix.array.set(old.instanceMatrix.array); m.instanceColor.array.set(old.instanceColor.array); this.group.remove(old); old.dispose(); }
    this.group.add(m); this.mesh = m; this.cap = cap;
  }
  put(m, c, k = 1) {
    if (this.n >= this.cap) this.grow();
    m.toArray(this.mesh.instanceMatrix.array, this.n * 16);
    const a = this.mesh.instanceColor.array, i = this.n++ * 3;
    a[i] = c.r * k; a[i + 1] = c.g * k; a[i + 2] = c.b * k;
  }
  end() { if (!this.mesh) return; this.mesh.count = this.n; this.mesh.visible = this.n > 0; if (this.n) this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = true; this.n = 0; }
}

const POINTS_V = `attribute float size; attribute vec4 tint; varying vec4 vC; uniform float px;
void main(){ vC = tint; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_PointSize = min(300.0, size * px / -p.z); gl_Position = projectionMatrix * p; }`;
const POINTS_F = `varying vec4 vC; uniform float hard;
void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - d), hard); if (a * vC.a < 0.004) discard; gl_FragColor = vec4(vC.rgb, a * vC.a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;
class Cloud {
  constructor(max, add, scene) {
    this.max = max; this.n = 0;
    const g = (this.geo = new THREE.BufferGeometry());
    for (const [k, n] of [["position", 3], ["size", 1], ["tint", 4]]) g.setAttribute(k, (this[k] = new THREE.BufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage)));
    this.mat = new THREE.ShaderMaterial({ vertexShader: POINTS_V, fragmentShader: POINTS_F, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { px: { value: 1 }, hard: { value: add ? 1.5 : 0.8 } } });
    const p = new THREE.Points(g, this.mat); p.frustumCulled = false; p.renderOrder = add ? 6 : 5; scene.add(p);
  }
  put(x, y, z, size, c, a, k = 1) { if (this.n >= this.max) return; const i = this.n++; this.position.setXYZ(i, x, y, z); this.size.setX(i, size); this.tint.setXYZW(i, c.r * k, c.g * k, c.b * k, a); }
  end() { this.geo.setDrawRange(0, this.n); this.position.needsUpdate = this.size.needsUpdate = this.tint.needsUpdate = true; this.n = 0; }
}

export class Renderer {
  constructor(el, over) {
    this.el = el; this.over = over; this.c = over.getContext("2d");
    this.phone = matchMedia("(pointer: coarse)").matches;
    const gl = (this.gl = new THREE.WebGLRenderer({ canvas: el, antialias: true, alpha: true, powerPreference: "high-performance" }));
    gl.toneMapping = THREE.NeutralToneMapping;
    gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap;
    const scene = (this.scene = new THREE.Scene());
    const room = new RoomEnvironment(), pmrem = new THREE.PMREMGenerator(gl);
    this.env = scene.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose(); pmrem.dispose();
    this.view = new THREE.PerspectiveCamera(FOV, 1, 60, 6000);
    this.cam = { x: C, y: C, l: 0 };
    this.mats = {
      m: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 }),
      s: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.35 }),
      g: new THREE.MeshBasicMaterial({ vertexColors: true }),
      ghost: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, transparent: true, opacity: 0.42, depthWrite: false }),
    };
    this.batches = new Map();
    this.sun = new THREE.DirectionalLight("#fff", 3); this.sun.castShadow = true; this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 1.2;
    Object.assign(this.sun.shadow.camera, { near: 100, far: 2400 });
    this.sky = new THREE.HemisphereLight("#fff", "#654", 1);
    scene.add(this.sun, this.sun.target, this.sky);
    this.bulbs = Array.from({ length: this.phone ? 5 : 11 }, () => { const b = new THREE.PointLight("#fff", 0, 200, 1.1); scene.add(b); return b; });
    this.glowTex = this.radial([[0, "rgba(255,255,255,1)"], [0.4, "rgba(255,255,255,.45)"], [1, "rgba(255,255,255,0)"]]);
    const flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), add = (o) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...o });
    const special = (name, geo, mat, order) => this.batches.set(name, new Batch(geo, mat, scene, false, order));
    special("pool", flat, add({ map: this.glowTex }), 2);
    special("ring", new THREE.RingGeometry(0.93, 1, 56).rotateX(-Math.PI / 2), add({ side: THREE.DoubleSide }), 4);
    special("thin", new THREE.RingGeometry(0.982, 1, 72).rotateX(-Math.PI / 2), add({ side: THREE.DoubleSide }), 4);
    special("band", new THREE.RingGeometry(0.72, 1, 56).rotateX(-Math.PI / 2), add({ side: THREE.DoubleSide }), 4);
    special("disc", new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), add({}), 3);
    special("beam", new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0, 0), add({}), 7);
    special("scorch", flat, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: this.radial([[0, "rgba(14,10,8,.62)"], [0.5, "rgba(14,10,8,.36)"], [1, "rgba(14,10,8,0)"]]) }), 1);
    this.smoke = new Cloud(1600, false, scene); this.fire = new Cloud(2600, true, scene);
    this.land();
    this.clear();
    this.says = new Map(); this.shake = 0; this.night = 0.2; this.flicker = 0;
    this.sunC = new THREE.Color("#ffe0ae"); this.skyC = new THREE.Color("#dfe6ff"); this.mix = { sun: 3, sky: 1, env: 0.4 };
    this.back = 1; this.scope = 1; this.level = this.phone ? 1 : 3; this.slow = 0; this.frames = 0;
    this.resize();
    this.thumbs();
  }
  clear() { this.pings = new Map(); this.bits = []; this.chunks = []; this.lines = []; this.text = []; this.rings = []; this.marks = []; this.flying = []; }
  radial(stops) {
    const c = canvas(128, 128), g = c.getContext("2d"), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [a, b] of stops) r.addColorStop(a, b);
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  resize() {
    const w = innerWidth, h = innerHeight, lv = this.level;
    this.dpr = Math.min(lv === 3 ? 2 : lv === 2 ? 1.25 : lv === 1 ? (this.phone ? 1.5 : 1) : 0.8, devicePixelRatio || 1);
    this.w = w; this.h = h;
    this.gl.setPixelRatio(this.dpr); this.gl.setSize(w, h, false);
    const od = Math.min(2, devicePixelRatio || 1); this.od = od;
    this.over.width = w * od; this.over.height = h * od;
    // Everyone sees about the same slice of map, phones a little less.
    this.near = Math.max(w / (30 * T), h / (17.5 * T));
    if (w < 700 || h < 480) this.near = Math.max(w, h) / (22 * T);
    this.view.aspect = w / h; this.view.updateProjectionMatrix();
    const size = lv >= 2 ? 2048 : 1024, sh = this.sun.shadow;
    this.sun.castShadow = lv > 0;
    if (sh.mapSize.x !== size) { sh.mapSize.set(size, size); sh.map?.dispose(); sh.map = null; }
    this.lens();
    this.composer?.dispose(); this.bloom?.dispose(); this.composer = null;
    if (lv >= 2) {
      const t = new THREE.WebGLRenderTarget(w * this.dpr, h * this.dpr, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(this.gl, t); this.composer.setPixelRatio(this.dpr); this.composer.setSize(w, h);
      this.composer.addPass(new RenderPass(this.scene, this.view));
      this.composer.addPass((this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.42, 0.55, 1.05)));
      this.composer.addPass(new OutputPass());
    }
    const px = (h * this.dpr) / (2 * Math.tan((FOV * Math.PI) / 360));
    this.smoke.mat.uniforms.px.value = this.fire.mat.uniforms.px.value = px;
    this.aim(0, 0);
  }
  // How much of the map fits on screen. `back` pulls the camera away, to make room for a Titan. `scope` is right click looking ahead.
  lens() {
    this.zoom = (this.near / this.back) * this.scope;
    this.dist = this.h / this.zoom / 2 / Math.tan((FOV * Math.PI) / 360);
    this.reach = Math.max(this.w, this.h * 1.25) / this.zoom / 2 + 90;
    const cam = this.sun.shadow.camera; cam.left = cam.bottom = -this.reach; cam.right = cam.top = this.reach; cam.updateProjectionMatrix();
  }
  // Steps the picture quality down on slow machines instead of dropping frames.
  pace(dt) {
    if (document.hidden || ++this.frames < 90) return;
    this.slow += ((dt > 0.027 ? 1 : 0) - this.slow) * 0.02;
    if (this.slow > 0.6 && this.level > 0) { this.level--; this.slow = 0; this.frames = 0; this.resize(); }
  }
  aim(jx, jy) {
    const v = this.view, { x, y } = this.cam;
    v.position.set(x + jx, Math.sin(TILT) * this.dist, y + jy + Math.cos(TILT) * this.dist);
    v.lookAt(x + jx, 0, y + jy); v.updateMatrixWorld();
  }
  toWorld(sx, sy, h = 0) {
    const o = this.view.position, d = _p.set((sx / this.w) * 2 - 1, 1 - (sy / this.h) * 2, 0.5).unproject(this.view).sub(o), k = (h - o.y) / d.y;
    return [o.x + d.x * k, o.z + d.z * k];
  }
  screen(x, y, h = 0) { const p = _p.set(x, h, y).project(this.view); return [((p.x + 1) / 2) * this.w, ((1 - p.y) / 2) * this.h]; }
  // Whatever you are pointing at, judged by where it looks like it is rather than the floor under it.
  target(v, l, sx, sy) { const e = this.pick(v, l, sx, sy); return e && [e.rx, e.ry]; }
  // least: how close counts at the very least, in pixels, because thumbs are less exact than a mouse.
  pick(v, l, sx, sy, least = 0) {
    let best = null, bd = 1;
    for (const e of [...v.robots.values(), ...v.animals.values()]) {
      if (e.l !== l || e.dead) continue;
      const [x, y] = this.screen(e.rx, e.ry, (e.lift || 0) + e.r), d = Math.hypot(x - sx, y - sy) / Math.max(least, e.r * 1.5 * this.zoom + 5);
      if (d < bd) (bd = d), (best = e);
    }
    return best;
  }

  // ---------- the land ----------
  land() {
    const q = this.phone ? 1 : 2;
    this.gq = q;
    this.floor = [canvas(SIZE * q, SIZE * q), canvas(SIZE, SIZE)];
    this.gc = this.floor.map((g) => g.getContext("2d"));
    this.gc[0].scale(q, q);
    this.levels = [new THREE.Group(), new THREE.Group()];
    this.tex = this.floor.map((c, l) => {
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, transparent: !l }));
      if (!l) m.renderOrder = -2; // its rim fades into the land beyond
      m.position.set(SIZE / 2, 0, SIZE / 2); m.receiveShadow = true; this.levels[l].add(m);
      const far = new THREE.Mesh(new THREE.PlaneGeometry(SIZE * 4, SIZE * 4).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: l ? "#0c0806" : WOODS, roughness: 1 }));
      far.position.set(SIZE / 2, l ? -1.2 : -3, SIZE / 2); far.receiveShadow = true; this.levels[l].add(far);
      return t;
    });
    // The land beyond the map: the same ground, carrying on until the woods close over it.
    const wide = SIZE + OUT * 2, rim = canvas(this.phone ? 1024 : 2048, this.phone ? 1024 : 2048); this.rim = rim.getContext("2d"); this.rim.scale(rim.width / wide, rim.width / wide); this.rim.translate(OUT, OUT);
    this.rimTex = new THREE.CanvasTexture(rim); this.rimTex.colorSpace = THREE.SRGBColorSpace; this.rimTex.anisotropy = 8;
    const beyond = new THREE.Mesh(new THREE.PlaneGeometry(wide, wide).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: this.rimTex, roughness: 0.95 })); beyond.position.set(SIZE / 2, -0.6, SIZE / 2); beyond.receiveShadow = true; this.levels[0].add(beyond);
    this.scene.add(...this.levels); this.town = new Town(this.levels[0]);
    const kept = {}, still = (name, n, f, l = 0, tag = "") => { for (const [k, g] of Object.entries(model(name))) { const b = (kept[name + k + tag] ||= new Batch(g, this.mats[k], this.levels[l], name !== "tuft" && name !== "pebble")); for (let i = 0; i < n; i++) f(b, i); b.end(); if (b.mesh) b.mesh.receiveShadow = true; } };
    const clearOf = (x, y) => Math.max(Math.abs(x - C), Math.abs(y - C)) > 170;
    const scatter = still, dry = (x, y) => { const i = Math.floor(y / T) * W + Math.floor(x / T); return !this.wet?.has(i) && !this.town.floor.has(i); };
    // Grass and pebbles are laid again when a river takes their place.
    this.litter = () => {
    scatter("tuft", 1500, (b, i) => { const x = hash(i, 1) * SIZE, y = hash(i, 2) * SIZE; if (dry(x, y) && clearOf(x, y) && Math.abs(x - C) > 50 && Math.abs(y - C) > 50) b.put(M(null, x, 0, y, i, 0, 0, 0.6 + hash(i, 3) * 0.7), _c.setHSL(0.13 + hash(i, 4) * 0.09, 0.5, 0.5 + hash(i, 5) * 0.2)); });
    scatter("pebble", 700, (b, i) => { const x = hash(i, 6) * SIZE, y = hash(i, 7) * SIZE; if (dry(x, y) && clearOf(x, y)) b.put(M(null, x, 0, y, i, 0, 0, 0.4 + hash(i, 8) * 1.1), C3(["#8f8778", "#6e685f", "#a59a85"][i % 3])); });
    // Dead woods close in beyond the edge, thicker the further out, and leave the roads and the river open.
    const edge = (i, near, deep) => { const d = near + Math.sqrt(hash(i, 9)) * deep, along = hash(i, 10) * (SIZE + 1200) - 600; return [[along, -d], [along, SIZE + d], [-d, along], [SIZE + d, along]][i % 4]; };
    const free = (x, y, d) => { const out = Math.max(-x, -y, x - SIZE, y - SIZE); if (out < 0) return false; const lane = (q) => Math.abs(q - C) < 62 || Math.abs(Math.abs(q - C) - STREET * T) < 44; if (out < 430 && (y < 0 || y > SIZE ? lane(x) : lane(y))) return false; return !this.flow?.some((f) => f.some(([a, c]) => Math.hypot(a - x, c - y) < 70 + d)); };
    still("tree", 620, (b, i) => { const [x, y] = edge(i, 30, 560); if (free(x, y, 0)) b.put(M(null, x, 0, y, i, 0, 0, 0.9 + hash(i, 11) * 0.9), WHITE); });
    // A thicker line of trees right at the edge shows where the map stops, and wrecks block the roads there.
    still("tree", 420, (b, i) => { const [x, y] = edge(i + 6000, 26, 74); if (free(x, y, 0)) b.put(M(null, x, 0, y, i, 0, 0, 0.75 + hash(i, 13) * 0.7), WHITE); }, 0, "line");
    still("wreck", 16, (b, i) => { const n = i >> 2, lane = n < 4 ? C + (n % 2 ? 1 : -1) * 26 * (n < 2 ? 1 : 0) + (n < 2 ? 0 : (n % 2 ? 1 : -1) * STREET * T) : null; if (lane === null) return; const d = 44 + hash(i, 14) * 22, [x, y] = [[lane, -d], [lane, SIZE + d], [-d, lane], [SIZE + d, lane]][i % 4]; b.put(M(null, x, 0, y, (i % 4 < 2 ? 0 : Math.PI / 2) + (hash(i, 15) - 0.5) * 0.9), C3(["#5f8d86", "#a8893f", "#7d6a8c", "#a3563a"][Math.floor(hash(i, 16) * 4)])); });
    still("boulder", 170, (b, i) => { const [x, y] = edge(i + 1000, 34, 480); if (free(x, y, 10)) b.put(M(null, x, -3, y, i, 0, 0, 0.8 + hash(i, 12) * 1.8), WHITE); });
    const out = (i) => { const [x, y] = edge(i + 3000, -20, 300); return Math.max(-x, -y, x - SIZE, y - SIZE) < 0 ? null : [x, y, 1 - Math.max(-x, -y, x - SIZE, y - SIZE) / 420]; };
    still("tuft", 700, (b, i) => { const p = out(i); if (p && free(p[0], p[1], -20)) b.put(M(null, p[0], 0, p[1], i, 0, 0, 0.6 + hash(i, 3) * 0.7), _c.setHSL(0.13 + hash(i, 4) * 0.09, 0.5, (0.5 + hash(i, 5) * 0.2) * p[2])); }, 0, "far");
    still("pebble", 320, (b, i) => { const p = out(i + 900); if (p && free(p[0], p[1], -20)) b.put(M(null, p[0], 0, p[1], i, 0, 0, 0.4 + hash(i, 8) * 1.1), C3(["#8f8778", "#6e685f", "#a59a85"][i % 3])); }, 0, "far");
    };
    this.litter();
    this.rock = Object.entries(model("dirt")).map(([k, g]) => new Batch(g, this.mats[k], this.levels[1], true))[0];
    used = 0;
  }
  paint(v) {
    if (!v.redraw) return;
    if (v.redraw === "all") { const river = v.bridges.join() + "|" + v.places.join(); if (this.river !== river) { this.river = river; this.wet = new Set(v.bridges); this.town.build(v.places); if (v.bridges.length) v.terr[0].forEach((t, i) => t === 10 && this.wet.add(i)); this.flow = this.flows(v); this.drawn = false; used = 0; this.litter(); used = 0; } if (!this.drawn || this.font !== document.fonts?.check('40px "Saira Stencil One"')) { this.font = document.fonts?.check('40px "Saira Stencil One"'); this.paintTop(v); this.paintRim(); this.tex[0].needsUpdate = this.rimTex.needsUpdate = true; this.drawn = true; } for (let i = 0; i < W * W; i++) this.lowTile(v, i); }
    else {
      if (!v.redraw.some(([l]) => l === 1)) { v.redraw = null; return; }
      for (const [l, i] of v.redraw) if (l === 1) this.lowTile(v, i);
    }
    this.tex[1].needsUpdate = true;
    const t = v.terr[1];
    for (let i = 0; i < W * W; i++) if (t[i]) {
      const cx = i % W, cy = (i / W) | 0;
      let open = false;
      for (let y = -1; y <= 1 && !open; y++) for (let x = -1; x <= 1; x++) if (cx + x >= 0 && cy + y >= 0 && cx + x < W && cy + y < W && !t[i + y * W + x]) { open = true; break; }
      const rock = t[i] === 3, h = (rock ? 1.2 : 0.92) + hash(i, 3) * 0.16;
      _c.set(rock ? "#7b7f88" : hash(i, 5) > 0.5 ? "#8a6446" : "#7d5a3e"); if (!open) _c.multiplyScalar(0.42); else _c.multiplyScalar(0.88 + hash(i, 7) * 0.24);
      this.rock.put(M(null, (cx + 0.5) * T, 0, (cy + 0.5) * T, Math.floor(hash(i, 4) * 4) * (Math.PI / 2), 0, 0, 1.02, h, 1.02), _c);
    }
    // Solid earth goes on past the last tile you can dig, and sinks into the dark.
    for (let cy = -DEEP; cy < W + DEEP; cy++) for (let cx = -DEEP; cx < W + DEEP; cx++) {
      const d = Math.max(-cx, -cy, cx - W + 1, cy - W + 1); if (d <= 0) continue;
      const i = (cy + DEEP) * 97 + cx + DEEP; _c.set(hash(i, 6) > d / 3 ? "#7b7f88" : hash(i, 5) > 0.5 ? "#8a6446" : "#7d5a3e").multiplyScalar(0.42 * (1 - d / (DEEP + 1)) ** 1.5);
      this.rock.put(M(null, (cx + 0.5) * T, 0, (cy + 0.5) * T, Math.floor(hash(i, 4) * 4) * (Math.PI / 2), 0, 0, 1.02, 1.1 + hash(i, 3) * 0.2, 1.02), _c);
    }
    this.rock.end();
    v.redraw = null;
  }
  // Where the river leaves the map, and the way it winds from there.
  flows(v) {
    const ends = [], wet = (a, side) => v.terr[0][side === 0 ? a : side === 1 ? (W - 1) * W + a : side === 2 ? a * W : a * W + W - 1] === 10;
    for (let side = 0; side < 4; side++) {
      const at = []; for (let a = 0; a < W; a++) if (wet(a, side)) at.push(a); if (!at.length) continue;
      const mid = (at.reduce((n, a) => n + a, 0) / at.length + 0.5) * T, line = [];
      for (let d = -T; d <= OUT; d += 24) { const p = mid + Math.sin(Math.max(0, d) / 130) * Math.min(1, Math.max(0, d) / 200) * 46, far = side % 2 ? SIZE + d : -d; line.push(side < 2 ? [p, far] : [far, p]); }
      ends.push(line);
    }
    return ends;
  }
  // The ground outside the map. The roads and the river run on, and the woods' shade takes over bit by bit.
  paintRim() {
    const g = this.rim, a0 = -OUT, all = SIZE + OUT * 2, at = (k, n) => a0 + hash(k, n) * all;
    g.fillStyle = "#8a7552"; g.fillRect(a0, a0, all, all);
    for (let k = 0; k < 2600; k++) { g.fillStyle = ["rgba(110,90,58,.16)", "rgba(166,142,98,.15)", "rgba(88,92,62,.17)"][k % 3]; g.beginPath(); g.ellipse(at(k, 61), at(k, 62), 18 + hash(k, 63) * 66, 12 + hash(k, 64) * 38, hash(k, 65) * 3, 0, TAU); g.fill(); }
    // Each road thins out to bare earth on the way.
    const strip = (p, half, color) => { for (const up of [0, 1]) { const f = up ? g.createLinearGradient(0, a0, 0, a0 + all) : g.createLinearGradient(a0, 0, a0 + all, 0), e = OUT / all; f.addColorStop(e * 0.3, color + "00"); f.addColorStop(e, color); f.addColorStop(1 - e, color); f.addColorStop(1 - e * 0.3, color + "00"); g.fillStyle = f; up ? g.fillRect(p - half, a0, half * 2, all) : g.fillRect(a0, p - half, all, half * 2); } };
    for (const s of [-1, 1]) strip(C + s * STREET * T, 30, "#625d55"); strip(C, 46, "#55524d");
    g.fillStyle = "rgba(230,196,96,.6)"; for (let k = 54; k < 260; k += 54) for (const p of [-k, SIZE + k - 28]) if (hash(k, 66) > 0.35) { g.fillRect(p, C - 3, 28, 5); g.fillRect(C - 3, p, 5, 28); }
    // Dirt drifts over them, more of it further out.
    for (let k = 0; k < 1500; k++) { const d = Math.sqrt(hash(k, 71)) * OUT * 0.8, u = k % 2 ? -d : SIZE + d, lane = k % 3, w = lane ? 34 : 52, p = C + (lane ? (lane - 1.5) * 2 * STREET * T : 0) - w + hash(k, 72) * w * 2, r = 4 + hash(k, 73) * (8 + d / 22); g.fillStyle = k % 7 ? "rgba(138,117,82,.7)" : "rgba(40,38,36,.4)"; g.beginPath(); k % 4 < 2 ? g.ellipse(u, p, r, r * 0.6, u, 0, TAU) : g.ellipse(p, u, r * 0.6, r, u, 0, TAU); g.fill(); }
    g.lineCap = g.lineJoin = "round";
    for (const line of this.flow || []) for (const [r, color] of [[55, "#6b5638"], [51, "#4a4a38"], [48.5, "#2f6673"], [17, "#285764"]]) { g.strokeStyle = color; g.lineWidth = r * 2; g.beginPath(); line.forEach(([x, y], n) => (n ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }
    for (let k = 0; k < 5000; k++) { g.fillStyle = hash(k, 83) > 0.5 ? "rgba(60,48,32,.35)" : k % 2 ? "rgba(92,98,56,.6)" : "rgba(205,184,140,.35)"; g.fillRect(at(k, 81), at(k, 82), 2 + hash(k, 84) * 3, 2.5); }
    // Shade, laid on in rings that grow from the edge.
    const steps = 40; g.fillStyle = WOODS; g.globalAlpha = 0.075;
    for (let n = 1; n <= steps; n++) { const d = (n / steps) ** 1.1 * OUT * 0.94, wob = (k) => (hash(n, k) - 0.5) * 26; g.beginPath(); g.rect(a0, a0, all, all); g.roundRect(-d + wob(1), -d + wob(2), SIZE + d * 2 + wob(3), SIZE + d * 2 + wob(4), d * 0.9 + 60); g.fill("evenodd"); }
    g.globalAlpha = 1;
    const f = (x, y, x1, y1) => { const q = g.createLinearGradient(x, y, x1, y1); q.addColorStop(0, WOODS); q.addColorStop(1, WOODS + "00"); g.fillStyle = q; g.fillRect(a0, a0, all, all); }, b = a0 + all; f(a0, 0, a0 + 260, 0); f(b, 0, b - 260, 0); f(0, a0, 0, a0 + 260); f(0, b, 0, b - 260);
  }
  // The river, over the painted ground. What you see is what you can't walk on, near enough to the pixel.
  paintRiver(v) {
    const g = this.gc[0], wet = [...this.wet], at = (i) => [((i % W) + 0.5) * T, (Math.floor(i / W) + 0.5) * T], beside = (d) => v.bridges.filter((i) => v.terr[0][i + d] === 10).length, flows = beside(1) > beside(W); // flows: the river runs sideways, so its bridges go up and down
    const blob = (list, r, color) => { g.fillStyle = color; g.beginPath(); for (const i of list) { const [x, y] = at(i); g.roundRect(x - r, y - r, r * 2, r * 2, 10); } const all = new Set(list); for (const i of list) if (all.has(i + 1) && all.has(i + W) && all.has(i + W + 1)) { const [x, y] = at(i); g.rect(x, y, T, T); } g.fill(); }; // the squares fill the gaps the round corners leave
    blob(wet, 23, "#6b5638"); blob(wet, 19, "#4a4a38"); blob(wet, 16.5, "#2f6673");
    const deep = wet.filter((i) => [1, -1, W, -W].every((d) => this.wet.has(i + d))); blob(deep, 16.5, "#285764");
    g.lineCap = "round"; g.lineWidth = 2;
    for (const i of wet) if (hash(i, 31) > 0.4) { const [x, y] = at(i), a = hash(i, 32) * 14; g.strokeStyle = hash(i, 33) > 0.5 ? "rgba(150,205,210,.4)" : "rgba(16,44,54,.45)"; g.beginPath(); g.moveTo(x - 8, y + a - 7); g.quadraticCurveTo(x, y + a - 11, x + 8, y + a - 7); g.stroke(); }
    // Planks run across the way you walk: water lies on both sides of a bridge.
    for (const i of v.bridges) {
      const [x, y] = at(i);
      for (let n = 0; n < 4; n++) { g.fillStyle = ["#96693d", "#84592f", "#a07343"][(n + i) % 3]; flows ? g.fillRect(x - 16, y - 16 + n * 8, 32, 7) : g.fillRect(x - 16 + n * 8, y - 16, 7, 32); }
      g.fillStyle = "#4d3219"; for (const d of flows ? [1, -1] : [W, -W]) if (v.terr[0][i + d] === 10) { const s = Math.sign(d); flows ? g.fillRect(x + (s > 0 ? 12 : -16), y - 16, 4, 32) : g.fillRect(x - 16, y + (s > 0 ? 12 : -16), 32, 4); }
    }
  }
  paintTop(v) {
    const g = this.gc[0];
    g.fillStyle = "#8a7552"; g.fillRect(0, 0, SIZE, SIZE);
    for (let k = 0; k < 900; k++) {
      g.fillStyle = ["rgba(110,90,58,.16)", "rgba(166,142,98,.15)", "rgba(88,92,62,.17)"][k % 3];
      g.beginPath(); g.ellipse(hash(k, 1) * SIZE, hash(k, 2) * SIZE, 18 + hash(k, 3) * 66, 12 + hash(k, 4) * 38, hash(k, 5) * 3, 0, TAU); g.fill();
    }
    // An old road runs past the shelter.
    const road = (x, y, w, h) => { g.fillStyle = "#55524d"; g.fillRect(x, y, w, h); };
    g.save();
    // Narrower streets run round the town.
    g.fillStyle = "#625d55"; for (const s of [-1, 1]) { const at = C + s * STREET * T - 30; g.fillRect(0, at, SIZE, 60); g.fillRect(at, 0, 60, SIZE); }
    g.fillStyle = "rgba(138,117,82,.75)"; for (let k = 0; k < 420; k++) { const a = hash(k, 51) * SIZE, b = C + (k % 4 < 2 ? 1 : -1) * STREET * T - 34 + hash(k, 52) * 68, r = 3 + hash(k, 53) * 11; g.beginPath(); k % 2 ? g.ellipse(a, b, r, r * 0.6, a, 0, TAU) : g.ellipse(b, a, r * 0.6, r, a, 0, TAU); g.fill(); }
    road(0, C - 46, SIZE, 92); road(C - 46, 0, 92, SIZE);
    g.fillStyle = "rgba(230,196,96,.6)";
    for (let k = 0; k < SIZE; k += 54) { if (hash(k, 9) > 0.2) g.fillRect(k, C - 3, 28, 5); if (hash(k, 8) > 0.2) g.fillRect(C - 3, k, 5, 28); }
    for (let k = 0; k < 320; k++) {
      const a = hash(k, 11) * SIZE, b = C - 52 + hash(k, 12) * 104, s = 3 + hash(k, 13) * 13;
      g.fillStyle = hash(k, 14) > 0.5 ? "#8a7552" : "rgba(40,38,36,.5)";
      g.beginPath(); k % 2 ? g.ellipse(a, b, s, s * 0.6, a, 0, TAU) : g.ellipse(b, a, s * 0.6, s, a, 0, TAU); g.fill();
    }
    g.restore();
    for (let k = 0; k < 2600; k++) {
      const x = hash(k, 21) * SIZE, y = hash(k, 22) * SIZE;
      if (k % 3) { g.fillStyle = hash(k, 23) > 0.5 ? "rgba(60,48,32,.35)" : "rgba(205,184,140,.35)"; g.fillRect(x, y, 2 + hash(k, 24) * 3, 2); }
      else { g.strokeStyle = "rgba(92,98,56,.75)"; g.lineWidth = 1.4; g.beginPath(); for (let j = -1; j < 2; j++) { g.moveTo(x, y); g.lineTo(x + j * 4, y - 6 - hash(k, j) * 4); } g.stroke(); }
    }
    if (v.bridges.length) this.paintRiver(v);
    this.town.paint(g, v.places);
    // Concrete apron with the hazard ring.
    g.fillStyle = "#a39c8c"; g.beginPath(); g.roundRect(C - 150, C - 150, 300, 300, 26); g.fill();
    g.strokeStyle = "rgba(70,64,54,.45)"; g.lineWidth = 2;
    for (let k = -100; k <= 100; k += 50) { g.beginPath(); g.moveTo(C + k, C - 150); g.lineTo(C + k, C + 150); g.moveTo(C - 150, C + k); g.lineTo(C + 150, C + k); g.stroke(); }
    g.save(); g.beginPath(); g.roundRect(C - 84, C - 84, 168, 168, 14); g.roundRect(C - 70, C - 70, 140, 140, 8); g.clip("evenodd");
    g.fillStyle = "#e9b824"; g.fillRect(C - 90, C - 90, 180, 180); g.fillStyle = "#2a2722";
    for (let k = -200; k < 200; k += 24) { g.beginPath(); g.moveTo(C + k, C - 90); g.lineTo(C + k + 12, C - 90); g.lineTo(C + k + 192, C + 90); g.lineTo(C + k + 180, C + 90); g.fill(); }
    g.restore();
    g.font = '34px "Saira Stencil One"'; g.textAlign = "center"; g.fillStyle = "rgba(58,52,42,.5)";
    g.fillText("SHELTER 16", C, C + 128);
    g.font = '120px "Saira Stencil One"'; g.fillStyle = "rgba(240,220,170,.13)";
    g.fillText("N", C + 130, 190); g.fillText("S", C + 130, SIZE - 110); g.fillText("W", 130, C - 80); g.fillText("E", SIZE - 130, C - 80);
    // The last stretch lets the land beyond show through, so there is no line where one picture ends.
    g.save(); g.globalCompositeOperation = "destination-out";
    for (const [x, y, x1, y1] of [[0, 0, FADE, 0], [SIZE, 0, SIZE - FADE, 0], [0, 0, 0, FADE], [0, SIZE, 0, SIZE - FADE]]) { const q = g.createLinearGradient(x, y, x1, y1); q.addColorStop(0, "#000"); q.addColorStop(0.5, "rgba(0,0,0,.5)"); q.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = q; g.fillRect(0, 0, SIZE, SIZE); }
    g.restore();
  }
  lowTile(v, i) {
    const g = this.gc[1], cx = i % W, cy = (i / W) | 0, x = cx * T, y = cy * T;
    if (Math.max(Math.abs(cx - MID), Math.abs(cy - MID)) <= 4) {
      g.fillStyle = (cx + cy) % 2 ? "#7d8c89" : "#8b9b97"; g.fillRect(x, y, T, T);
      g.strokeStyle = "rgba(20,28,30,.45)"; g.strokeRect(x + 0.5, y + 0.5, T, T);
      if (hash(i) > 0.8) { g.fillStyle = "rgba(40,40,36,.2)"; g.beginPath(); g.ellipse(x + 16, y + 16, 12, 8, i, 0, TAU); g.fill(); }
    } else {
      for (let k = 0; k < 4; k++) { g.fillStyle = ["#8b6a4c", "#7d5e43", "#94724f", "#82634a"][(k + cx + cy * 3) % 4]; g.fillRect(x, y + k * 8, T, 7.2); g.fillStyle = "#4a3424"; g.fillRect(x, y + k * 8 + 7.2, T, 0.8); }
      g.fillStyle = "rgba(20,12,6,.5)"; g.fillRect(x + hash(i) * 28, y + 8 * Math.floor(hash(i, 2) * 4), 1.4, 7);
    }
  }

  // ---------- drawing helpers ----------
  // Puts one model in the world. `tint` colours the white parts, `glow` the glowing ones.
  put(name, m, tint = WHITE, glow = WHITE, gk = 1) {
    if (this.swell) { // a Titan is the same model, grown from the ground it stands on
      const n = TITAN.size, a = _m.copy(m).elements, x = this.swell.rx, y = this.swell.ry; for (let i = 0; i < 11; i++) a[i] *= n;
      a[12] = x + (a[12] - x) * n; a[13] *= n; a[14] = y + (a[14] - y) * n; m = _m;
    }
    const k = this.hot || 1;
    for (const [part, geo] of Object.entries(model(name))) {
      const see = this.ghosting && part !== "g", key = name + part + (see ? "~" : "");
      let b = this.batches.get(key);
      if (!b) this.batches.set(key, (b = new Batch(geo, this.mats[see ? "ghost" : part], this.scene, part !== "g" && !see, see ? 3 : 0)));
      part === "g" ? b.put(m, C3(glow), gk) : b.put(m, C3(this.wash || tint), k);
    }
  }
  flat(kind, x, y, h, r, c, k = 1) { if (kind === "ring" && r > 60) kind = "thin"; this.batches.get(kind).put(M(null, x, h, y, 0, 0, 0, r, 1, r), C3(c), k); }
  beam(a, b, w, c, k = 1) { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], f = Math.hypot(dx, dz), d = Math.hypot(f, dy); if (d > 0.01) this.batches.get("beam").put(M(null, a[0], a[1], a[2], -Math.atan2(dz, dx), 0, Math.atan2(dy, f), d, w, w), C3(c), k); }
  light(x, y, h, r, c, a = 1) {
    if (this.swell) { const n = TITAN.size, e = this.swell; x = e.rx + (x - e.rx) * n; y = e.ry + (y - e.ry) * n; h *= n; r *= 1.8; }
    this.lights.push({ x, y, h, r, c: C3(c), a }); }

  // ---------- particles ----------
  bit(o) { if (this.bits.length < 3600) { o.life = o.t; this.bits.push(o); } }
  spray(l, x, y, n, color, speed = 90, life = 0.5, size = 5, h = 10, up = 60) {
    const c = C3(color);
    for (let k = 0; k < n; k++) { const a = Math.random() * TAU, v = speed * (0.3 + Math.random()); this.bit({ l, x, y, h, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vh: Math.random() * up * 1.6, t: life * (0.5 + Math.random() * 0.8), c, size: size * (0.6 + Math.random() * 0.8), grav: 190, drag: 1.6, add: true, k: 2.2 }); }
  }
  puff(l, x, y, n, color, r = 12, life = 0.9, size = 18, h = 5, rise = 18) {
    const c = C3(color);
    for (let k = 0; k < n; k++) { const a = Math.random() * TAU, v = r * (0.4 + Math.random()); this.bit({ l, x: x + rnd(r * 0.3), y: y + rnd(r * 0.3), h: h + Math.random() * 6, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vh: rise * (0.5 + Math.random()), t: life * (0.6 + Math.random() * 0.8), c, size: size * (0.7 + Math.random() * 0.6), grow: size * 1.1, drag: 2.2, a: 0.42 }); }
  }
  flame(l, x, y, h, n = 1, size = 9, spread = 4, vx = 0, vy = 0, life = 0.45) {
    for (let k = 0; k < n; k++) this.bit({ l, x: x + rnd(spread), y: y + rnd(spread), h, vx: vx + rnd(10), vy: vy + rnd(10), vh: 26 + Math.random() * 34, t: life * (0.6 + Math.random() * 0.7), c: C3(["#ff8a1f", "#ffb83a", "#ff7a1a"][k % 3]), size: size * (0.7 + Math.random() * 0.6), grow: -size * 0.6, drag: 1, add: true, k: 1.7 });
  }
  scrap(l, x, y, n, tints, speed = 120, size = 4, h = 12) {
    if (this.chunks.length > 260) this.chunks.splice(0, n);
    for (let k = 0; k < n; k++) { const a = Math.random() * TAU, v = speed * (0.3 + Math.random() * 0.8); this.chunks.push({ l, x, y, h, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vh: 60 + Math.random() * speed, rx: Math.random() * 6, rz: Math.random() * 6, spin: rnd(12), s: size * (0.5 + Math.random()), c: C3(tints[k % tints.length]), t: 1.5 + Math.random() * 1.4 }); }
  }
  ringAt(l, x, y, r, color, life = 0.4, kind = "band", h = 2) { this.rings.push({ l, x, y, r, t: life, life, color, kind, h }); }
  scorch(l, x, y, r) { const old = this.marks.find((m) => m.l === l && Math.hypot(m.x - x, m.y - y) < Math.max(m.r, r) * 0.7); if (old) { old.r = Math.max(old.r, r); return; } this.marks.push({ l, x, y, r, a: Math.random() * 6 }); if (this.marks.length > 160) this.marks.shift(); }
  boom(l, x, y, r, h = 8) {
    this.ringAt(l, x, y, r * 1.25, "#ffcf8a", 0.38); this.ringAt(l, x, y, r * 0.9, "#ff9d3c", 0.16, "disc", 5);
    for (let k = 0; k < Math.min(46, 8 + r / 3); k++) { const a = Math.random() * TAU, v = r * (0.5 + Math.random() * 2.2); this.bit({ l, x, y, h, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vh: Math.random() * r * 1.7, t: 0.22 + Math.random() * 0.36, c: C3(["#ff8a1f", "#ffc04a", "#ff7414"][k % 3]), size: r * (0.2 + Math.random() * 0.36), grow: -r * 0.2, drag: 4, add: true, k: 1.7 }); }
    this.puff(l, x, y, Math.min(22, 4 + r / 7), "#4a423c", r * 0.9, 1.3, r * 0.42, h, 34);
    this.spray(l, x, y, Math.min(34, r / 3), "#ffd27a", r * 3.4, 0.55, 5, h, r * 2);
    this.scorch(l, x, y, r * 0.85);
    this.lines.push({ l, flash: true, x, y, r: r * 4.4, t: 0.24, life: 0.24 });
    if (l === this.cam.l) this.shake = Math.min(18, this.shake + (r / 9) * Math.max(0, 1 - Math.hypot(x - this.cam.x, y - this.cam.y) / 700));
  }
  // Somebody fires: a flash and smoke from the end of the barrel, wherever their gun is right now. Returns where that is.
  gunfire(p, k, a, x = p.rx, y = p.ry) {
    const [mx, my, h] = muzzleOf(p, k, x, y, a), now = performance.now(), again = now - (p.firedAt || 0) < 25;
    if (again) return [mx, my, h]; // the rest of a shotgun's pellets
    p.firedAt = now; const l = p.l;
    if (k === "flamer") { this.spew(l, mx, my, h, a); return [mx, my, h]; }
    const [big, puffs, wide] = BLAST[k];
    const [inner, outer] = k === "arc" ? ["#e6fbff", "#7fdcff"] : ["#ffe2a0", "#ffb04a"];
    this.lines.push({ l, flash: true, x: mx, y: my, r: 105 * big, t: 0.06, life: 0.06, c: k === "arc" ? outer : undefined });
    // A tongue of flame, widest just off the barrel.
    for (let i = 0; i < 5; i++) { const out = (1 + i * 4.2) * big, v = 40 + i * 14; this.bit({ l, x: mx + Math.cos(a) * out, y: my + Math.sin(a) * out, h, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vh: 0, t: 0.05 + Math.random() * 0.03, c: C3(i < 2 ? inner : outer), size: [7, 9.5, 8, 6, 4][i] * big, grow: -30, add: true, k: 2 }); }
    for (let i = 0; i < puffs; i++) { const v = (12 + (i / puffs) * 80 + Math.random() * 20) * wide, b = a + rnd(0.22); this.gunsmoke(l, mx + Math.cos(a) * 2, my + Math.sin(a) * 2, h, Math.cos(b) * v, Math.sin(b) * v, 0.45 + Math.random() * 0.35, 5 * wide, 15 * wide, 0.42); }
    if (k === "rocket") { const [bx, by, bh] = onGun(p, k, x, y, a, -10, 2.4); for (let i = 0; i < 8; i++) { const b = a + Math.PI + rnd(0.4), v = 60 + Math.random() * 130; this.gunsmoke(l, bx, by, bh, Math.cos(b) * v, Math.sin(b) * v, 0.6 + Math.random() * 0.4, 8, 24, 0.45); } }
    return [mx, my, h];
  }
  gunsmoke(l, x, y, h, vx, vy, t, size, grow, a) { this.bit({ l, x, y, h, vx, vy, vh: 9 + Math.random() * 12, t, c: C3("#d8d3c8"), size, grow, drag: 3.2, a }); }
  tracer(l, x, y, h, x1, y1, h1, gun) {
    const far = gun === "sniper", life = far ? 0.11 : 0.075; // the long rifle: one short, quick round, and the thin trail it leaves in the air
    this.lines.push({ l, a: [x, h, y], b: [x1, h1, y1], fast: true, len: far ? 0.16 : 0.42, t: life, life, c: gun === "nailer" ? "#dfe6ea" : "#ffe2a0", w: { shotgun: 1, smg: 1, nailer: 1, revolver: 1.7 }[gun] || 1.3 });
    if (!far) return;
    const d = Math.hypot(x1 - x, y1 - y);
    for (let s = 6; s < d; s += 9) { const q = s / d; this.bit({ l, x: x + (x1 - x) * q, y: y + (y1 - y) * q, h: h + (h1 - h) * q, vx: rnd(5), vy: rnd(5), vh: 3 + Math.random() * 3, t: 0.3 + Math.random() * 0.25, c: C3("#d8d3c8"), size: 3, grow: 8, drag: 1, a: 0.34 }); }
  }
  // A shot's streak, from the end of the barrel. Something right up against the shooter has no room for one.
  shot(p, k, a, x1, y1, x = p.rx, y = p.ry) { const [mx, my, h] = this.gunfire(p, k, a, x, y); const b = Math.atan2(y1 - y, x1 - x); if ((x1 - mx) * Math.cos(b) + (y1 - my) * Math.sin(b) > 6) this.tracer(p.l, mx, my, h, x1, y1, 12, k); }
  spew(l, x, y, h, a) {
    // Spread along the first stretch, so bursts join into one jet that starts at the nozzle.
    for (let k = 0; k < 8; k++) { const b = a + rnd(0.26), v = 210 + Math.random() * 130, on = (k / 8) * 0.1, q = on * v; this.bit({ l, x: x + Math.cos(b) * q, y: y + Math.sin(b) * q, h, vx: Math.cos(b) * v, vy: Math.sin(b) * v, vh: rnd(14) - 4, t: 0.3 + Math.random() * 0.22 - on, c: C3(["#ff8a1f", "#ffb83a", "#ff7414"][k % 3]), size: 6 + on * 40, grow: 44, drag: 1.4, add: true, k: 1.1 }); }
    if (Math.random() < 0.5) { const b = a + rnd(0.2); this.bit({ l, x: x + Math.cos(b) * 62, y: y + Math.sin(b) * 62, h: h + 5, vx: Math.cos(b) * 70, vy: Math.sin(b) * 70, vh: 34, t: 0.8, c: C3("#5f5850"), size: 9, grow: 22, drag: 1.6, a: 0.3 }); }
    this.lines.push({ l, flash: true, x: x + Math.cos(a) * 36, y: y + Math.sin(a) * 36, r: 170, t: 0.1, life: 0.1 });
  }
  // A speech bubble over someone's head, wrapped to three short lines at most.
  say(id, text) {
    const lines = [""];
    for (const word of text.split(" ").flatMap((w) => w.match(/.{1,24}/gu) || [])) {
      const last = lines[lines.length - 1];
      if (!last) lines[lines.length - 1] = word;
      else if (last.length + word.length < 26) lines[lines.length - 1] += " " + word;
      else lines.push(word);
    }
    if (lines.length > 3) { lines.length = 3; lines[2] += "..."; }
    this.says.set(id, { lines, t: performance.now() + 3200 + text.length * 40 });
  }
  // A mark somebody put on the map. Their next one replaces it.
  ping(m) { this.pings.delete(m.id); this.pings.set(m.id, { ...m, ...PINGS[m.kind], born: performance.now() }); }
  effect(f, v, meId) {
    const [k, l, x, y] = f, now = performance.now();
    if (k === "s") {
      const p = v.players.get(f[6]); if (p && f[6] !== meId) this.shot(p, GUNS[f[8]], p.aim, f[4], f[5]); // the gun's own aim: each pellet flies at its own angle
      if (f[7]) this.spray(l, f[4], f[5], 5, "#ffc86a", 130, 0.25, 4, 12, 60);
    } else if (k === "fl") { const p = v.players.get(f[5]); if (p && f[5] !== meId) this.gunfire(p, "flamer", p.aim); }
    else if (k === "sw") { const p = v.players.get(f[5]); if (p && f[5] !== meId) { p.swungAt = now; this.swing(l, x, y, 16 + ground(v, l, x, y), f[4]); } }
    else if (k === "rk") { const p = v.players.get(f[7]), gun = GUNS[f[8]] || "rocket", lob = WEAPONS[gun].lob, [mx, my, h] = p ? this.gunfire(p, gun, p.aim) : [x, y, 17], a = Math.hypot(f[4] - mx, f[5] - my) > 12 ? Math.atan2(f[5] - my, f[4] - mx) : Math.atan2(f[5] - y, f[4] - x); this.flying.push({ k: lob ? "nadeshell" : "missile", l, x: mx, y: my, x1: f[4], y1: f[5], h, h1: 6, arc: lob ? Math.hypot(f[4] - mx, f[5] - my) * 0.14 : 0, t: 0, life: Math.max(0.05, f[6]), a }); }
    else if (k === "nade") this.flying.push({ k: "nade", l, x, y, x1: f[4], y1: f[5], h: 16 + ground(v, l, x, y), h1: 3, arc: 62, t: 0, life: f[6] });
    else if (k === "toss") this.flying.push({ k: SKILLS[f[7]].hold, l, x, y, x1: f[4], y1: f[5], h: 16 + ground(v, l, x, y), h1: 3, arc: 44, t: 0, life: f[6] });
    else if (k === "lob") { this.flying.push({ k: "shell", l, x, y, x1: f[4], y1: f[5], h: 34, h1: 4, arc: 150, t: 0, life: f[6] }); this.rings.push({ l, x: f[4], y: f[5], r: f[7], t: f[6], life: f[6], color: "#ff3a28", warn: true }); this.puff(l, x, y, 4, "#8f877c", 20, 0.6, 12, 34); }
    else if (k === "bul") this.flying.push({ k: "bullet", id: f[7], l, x, y, vx: f[4], vy: f[5], t: 0, life: f[6] + 0.1 });
    else if (k === "bx") { this.flying = this.flying.filter((o) => o.id !== f[4]); this.spray(l, x, y, 5, "#ff6a8a", 80, 0.25, 4, 14, 30); }
    else if (k === "t") {
      const s = v.structs.get(f[6]), a = Math.atan2(f[5] - y, f[4] - x), h = 20 + (s?.mnt ? (TOP[v.structs.get(v.grid[l][s.cy * W + s.cx])?.k] || 22) + (rootOf(v.structs.get(v.grid[l][s.cy * W + s.cx])?.k) === "tower" ? 28 : 0) : 0);
      if (s) { s.aim = a; s.kick = now; }
      this.lines.push({ l, a: [x + Math.cos(a) * 27, h, y + Math.sin(a) * 27], b: [f[4], 11, f[5]], t: 0.07, life: 0.07, fast: true, c: "#8fe8ff", w: 1.5 });
      this.lines.push({ l, flash: true, x: x + Math.cos(a) * 26, y: y + Math.sin(a) * 26, r: 90, t: 0.06, life: 0.06, c: "#8fe8ff" });
      if (Math.random() < 0.5) this.spray(l, f[4], f[5], 2, "#8fe8ff", 90, 0.2, 3.5);
    } else if (k === "g") { this.lines.push({ l, a: [x, 16, y], b: [f[4], 12, f[5]], t: 0.16, life: 0.16, c: "#9dff4a", w: 3.4 }); this.spray(l, f[4], f[5], 8, "#8fe83a", 80, 0.4, 6); this.puff(l, f[4], f[5], 2, "#7fae3a", 14, 0.7, 12); }
    else if (k === "az") { // a Tesla gun's bolt, from the end of its barrel to each robot in turn
      const p = v.players.get(f[5]), path = [...f[4]]; let h = 17;
      if (p) { const at = f[5] === meId ? muzzleOf(p, "arc", p.rx, p.ry, p.aim) : this.gunfire(p, "arc", p.aim); [path[0], path[1], h] = at; }
      this.lines.push({ l, path, h, w: 1.4, t: 0.16, life: 0.16 }); if (f[6]) for (let i = 2; i < path.length; i += 2) this.spray(l, path[i], path[i + 1], 3, "#8fe8ff", 100, 0.22, 3);
    }
    else if (k === "z") { const s = v.structs.get(v.over[0][Math.floor(x[1] / T) * W + Math.floor(x[0] / T)]); this.lines.push({ l, path: x, h: s ? 60 : 34, t: 0.2, life: 0.2 }); for (let i = 2; i < x.length; i += 2) this.spray(l, x[i], x[i + 1], 4, "#8fe8ff", 110, 0.25, 4); }
    else if (k === "x") this.boom(l, x, y, f[4]);
    else if (k === "die") {
      const kind = BOT_KINDS[f[4]], b = BOTS[kind], big = b.r * (f[5] ? TITAN.size : 1), tint = { scuttler: "#d9553f", runner: "#3fb2c2", driller: "#ec8f2f", brute: "#7186b8", drone: "#9a63c7", spitter: "#7fa844", bomber: "#30363c", boss: "#c63f30", worm: "#b3602b", seg: "#b3602b", queen: "#f2b91f", watcher: "#f1ead8" }[kind] || "#d9b93a";
      this.scrap(l, x, y, b.boss ? 60 : Math.min(16, 3 + big / 2.4), [tint, "#8d9da7", "#3a444c"], b.boss ? 260 : 110, b.boss ? 11 : 2 + big * 0.24);
      this.spray(l, x, y, 9, "#ffb04a", 130, 0.4, 5); this.puff(l, x, y, b.boss ? 24 : 3, "#57504a", big, 0.9, big * 1.3); this.scorch(l, x, y, big * 1.3);
      if (b.boss) { this.boom(l, x, y, 190, 40); this.shake = 20; this.ringAt(l, x, y, 420, "#ffe0a0", 1); }
      if (b.boss && f[5]) { for (let j = 0; j < 7; j++) this.boom(l, x + rnd(110), y + rnd(110), 150, 40); this.scrap(l, x, y, 80, [tint, "#8d9da7", "#3a444c"], 420, 20); this.ringAt(l, x, y, 760, "#ffb060", 1.5); this.shake = 34; }
    } else if (k === "hit") { this.scrap(l, x + rnd(8), y + rnd(8), 2, ["#9b6a3c", "#8d9da7"], 70, 3, 16); this.puff(l, x, y, 1, "#a08c72", 12, 0.5, 12, 10); }
    else if (k === "tink") this.spray(l, x, y, 6, "#dff2ff", 150, 0.2, 3.4, 16, 80);
    else if (k === "ow") this.spray(l, x, y, 6, "#ff4030", 90, 0.35, 5, 12);
    else if (k === "mend") this.lines.push({ l, a: [x, 18, y], b: [f[4], 12, f[5]], t: 0.3, life: 0.3, c: "#8dffb0", w: 2.6 });
    else if (k === "dig") { this.scrap(l, x, y, 5, l ? ["#8a6446", "#5f4430"] : f[4] === 7 ? ["#847e74", "#6e685f"] : ["#7b5330", "#847e74"], 80, 5, 16); this.puff(l, x, y, 3, l ? "#7d5f45" : "#a89778", 20, 0.7, 16, 8); }
    else if (k === "put") this.puff(l, x, y, 5, "#c9b790", 30, 0.5, 11, 2, 8);
    else if (k === "done") { this.ringAt(l, x, y, 30, "#f7c12d", 0.35); this.spray(l, x, y, 14, "#ffd24a", 90, 0.5, 4, 16, 110); }
    else if (k === "cook") { this.puff(l, x, y, 7, "#efe6da", 14, 1.1, 13, 20, 40); this.spray(l, x, y, 8, "#ff9a3a", 50, 0.6, 3.5, 12, 90); }
    else if (k === "hatch") this.ringAt(l, x, y, 36, "#f3e7c9", 0.4);
    else if (k === "jump") { const p = v.players.get(f[4]); if (p && p.id !== meId) p.jumpAt = now; this.puff(l, x, y, 4, "#c9b790", 26, 0.4, 9, 2, 6); }
    else if (k === "skill") {
      const c = ROLES[f[5]].color; this.ringAt(l, x, y, 90, c, 0.6); this.ringAt(l, x, y, 46, c, 0.45); this.spray(l, x, y, 22, c, 130, 0.7, 5, 14, 130);
      this.text.push({ l, x, y, h: 58, s: SKILLS[f[5]].name + "!", t: 1.5, color: c });
    }
    else if (k === "shake") { this.rings.push({ l, x, y, r: f[4], t: f[5], life: f[5], color: "#f0b35a", warn: true }); this.puff(l, x, y, 8, l ? "#7d5f45" : "#a89778", f[4] * 0.7, 0.8, 16); }
    else if (k === "warn") this.rings.push({ l, x, y, r: f[4], t: 1.2, life: 1.2, color: "#ff3a28", warn: true });
    else if (k === "burst") { this.puff(l, x, y, 14, l ? "#7d5f45" : "#a89778", 70, 1.1, 30, 4, 40); this.scrap(l, x, y, 16, ["#8a6446", "#847e74"], 170, 8, 8); this.scorch(l, x, y, 40); this.shake = Math.min(12, this.shake + 4); }
    else if (k === "roar") { // thin and pale: a red ring on the ground always means "get out"
      for (const [r, life] of f[5] ? [[900, 1.6], [640, 1.3], [400, 1]] : [[360, 0.9], [240, 0.7]]) this.ringAt(l, x, y, r, "#fff0d0", life, "thin");
      this.shake = f[5] ? 26 : Math.min(18, this.shake + 11);
    }
    else if (k === "loot") { this.spray(l, x, y, 50, "#ffd24a", 240, 1.2, 6, 30, 260); this.ringAt(l, x, y, 140, "#ffd24a", 0.8); }
    else if (k === "breach") { this.puff(0, x, y, 12, "#8a7552", 50, 1, 24); this.scrap(0, x, y, 12, ["#8a6446", "#5f4430"], 130, 6); this.shake = Math.min(12, this.shake + 5); }
    else if (k === "drop") { this.ringAt(l, x, y, 80, "#4fe0c8", 1); this.puff(l, x, y, 9, "#c9b790", 50, 0.9, 20); }
    else if (k === "+") { this.text.push({ l, x, y, h: 34, s: f[4], t: 1.1, color: { scrap: "#ffcf6b", food: "#b6f07b", heal: "#8ff0b0", power: "#7fe3ff" }[f[5]] || "#fff" }); if (f[5] === "heal") this.spray(l, x, y, 9, "#7dffa6", 40, 0.8, 5, 6, 80); }
    else if (k === "say") this.say(l, CALLOUTS[x]);
  }
  runEffects(L, dt, now) {
    const seen = (o) => o.l === L;
    this.bits = this.bits.filter((b) => {
      if ((b.t -= dt) <= 0) return false;
      const d = Math.max(0, 1 - (b.drag || 0) * dt);
      b.vx *= d; b.vy *= d; b.vh -= (b.grav || 0) * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.h += b.vh * dt; b.size = Math.max(0.5, b.size + (b.grow || 0) * dt);
      if (b.h < 1) { b.h = 1; b.vh *= -0.35; }
      if (seen(b)) { const q = b.t / b.life; (b.add ? this.fire : this.smoke).put(b.x, b.h, b.y, b.size, b.add ? b.c : _c.copy(b.c).multiplyScalar(this.dim), (b.a || 1) * Math.min(1, q * 1.7), b.k || 1); }
      return true;
    });
    this.chunks = this.chunks.filter((b) => {
      if ((b.t -= dt) <= 0) return false;
      b.vh -= 420 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.h += b.vh * dt;
      const low = (b.floor || 0) + b.s / 2;
      if (b.h < low) { b.h = low; b.vh *= -0.38; b.vx *= 0.55; b.vy *= 0.55; b.spin *= 0.5; }
      b.rx += b.spin * dt; b.rz += b.spin * 0.7 * dt;
      if (seen(b)) this.put(b.k || "chunk", M(null, b.x, b.h, b.y, b.rx, b.rx, b.rz, (b.k ? 1.2 : b.s) * Math.min(1, b.t * 3)), b.c);
      return true;
    });
    this.flying = this.flying.filter((o) => {
      o.t += dt;
      if (o.t >= o.life) return false;
      if (!seen(o)) return true;
      const q = o.t / o.life;
      if (o.k === "bullet") { const x = o.x + o.vx * o.t, y = o.y + o.vy * o.t; this.put("bullet", M(null, x, 14 + Math.sin(now / 60 + o.id), y), WHITE, WHITE, 1.2); this.flat("pool", x, y, 1.4, 24, "#ff3a6a", 0.6); return true; }
      const x = o.x + (o.x1 - o.x) * q, y = o.y + (o.y1 - o.y) * q, h = o.h + (o.h1 - o.h) * q + o.arc * 4 * q * (1 - q), a = Math.atan2(o.y1 - o.y, o.x1 - o.x);
      this.put(o.k, M(null, x, h, y, o.k === "missile" ? -a : o.t * 9, 0, o.k === "missile" ? 0 : o.t * 11, o.k === "nadeshell" ? 1.7 : 1));
      if (o.k === "missile") { this.flame(L, x, y, h, 2, 8, 2, -Math.cos(a) * 60, -Math.sin(a) * 60, 0.2); if (Math.random() < 0.7) this.puff(L, x, y, 1, "#a8a097", 8, 0.7, 9, h, 6); this.light(x, y, h, 130, "#ff9d3c", 0.8); }
      else if (Math.random() < 0.6) this.puff(L, x, y, 1, "#8f877c", 4, 0.35, 6, h, 4);
      return true;
    });
    this.rings = this.rings.filter((r) => {
      if ((r.t -= dt) <= 0) return false;
      if (!seen(r)) return true;
      const q = 1 - r.t / r.life;
      if (r.warn) { this.flat("ring", r.x, r.y, 1.6, r.r, r.color, 1.2 + Math.sin(q * 34) * 0.6); this.flat("disc", r.x, r.y, 1.4, r.r * q, r.color, 0.32); }
      else this.flat(r.kind, r.x, r.y, r.h, r.r * (r.kind === "disc" ? 1 : 0.25 + 0.85 * Math.sqrt(q)), r.color, (1 - q) * (r.kind === "disc" ? 1.2 : 0.95));
      return true;
    });
    this.lines = this.lines.filter((s) => {
      s.t -= dt;
      if (seen(s)) {
        const q = Math.max(0, s.t / s.life);
        if (s.flash) this.light(s.x, s.y, 26, s.r, s.c || "#ffb45a", 0.4 + 1.6 * q);
        else if (s.path) for (let i = 0; i + 3 < s.path.length; i += 2) {
          let a = [s.path[i], i ? 14 : s.h, s.path[i + 1]]; const b = [s.path[i + 2], 14, s.path[i + 3]], from = a;
          for (let j = 1; j <= 7; j++) { const w = j < 7 ? 9 : 0, n = [0, 1, 2].map((d) => from[d] + ((b[d] - from[d]) * j) / 7 + rnd(w)); this.beam(a, n, s.w || 1.9, "#9fefff", 2 * q + 0.4); a = n; }
          this.light(b[0], b[2], 20, 110, "#7fdcff", q * 1.6);
        } else if (s.fast) { // a streak racing along the path, not a laser
          const at = (k) => s.a.map((n, i) => n + (s.b[i] - n) * Math.min(1, k)), p = 1 - q;
          const from = p * (s.len ? 1.17 - s.len : 0.75); this.beam(at(from), at(from + (s.len || 0.42)), s.w, s.c, 2);
        } else this.beam(s.a, s.b, s.w, s.c, 0.5 + 2.2 * q);
      }
      return s.t > 0;
    });
    for (const m of this.marks) if (seen(m)) this.batches.get("scorch").put(M(null, m.x, 0.5, m.y, m.a, 0, 0, m.r), WHITE);
  }

  // ---------- frame ----------
  frame(v, me, ui, now, dt) {
    used = 0; this.lights = []; this.now = now;
    this.pace(dt);
    this.paint(v); this.seenView = v;
    const L = this.cam.l;
    let back = 1; const from = me ? { x: me.rx, y: me.ry } : this.cam; // not the view, or looking around would pull the camera in and out
    for (const e of v.robots.values()) if (e.big && e.l === L && Math.hypot(e.rx - from.x, e.ry - from.y) < 26 * T) back = 1.35;
    if (Math.abs(back - this.back) > 0.002) { this.back += (back - this.back) * Math.min(1, dt * 1.6); this.lens(); }
    this.shake = ui.calm ? 0 : Math.max(0, this.shake - dt * 34);
    this.aim(rnd(this.shake / 2), rnd(this.shake / 2));
    this.levels[0].visible = !L; this.levels[1].visible = !!L;
    const far = this.reach + 40, vis = (x, y) => Math.abs(x - this.cam.x) < far && Math.abs(y - this.cam.y) < far * 0.8;
    this.mood(v, L, dt);
    for (let i = 0; i < W * W; i++) { const t = v.terr[L][i]; if (t && (L ? t !== 1 && t !== 3 : true)) { const x = ((i % W) + 0.5) * T, y = (Math.floor(i / W) + 0.5) * T; if (vis(x, y)) this.prop(t, i, x, y); } }
    for (const s of v.structs.values()) if ((s.l === 2 || s.l === L) && vis(s.x, s.y)) this.struct(s, v, L, dt);
    for (const o of v.strays) if (o.l === L && vis(o.x, o.y)) this.stray(o, v);
    for (const z of v.zones) if (z.l === L && vis(z.x, z.y)) this.zone(z, now, dt, v);
    for (const [id, p] of this.pings) {
      const age = (now - p.born) / 1000;
      if (age > PING_LIFE) this.pings.delete(id);
      else if (p.l === L && vis(p.x, p.y)) { const beat = ui.calm ? 0.6 : (age * 0.8) % 1, k = Math.min(1, PING_LIFE - age); this.flat("ring", p.x, p.y, 2.5, 14 + 34 * beat, p.color, (1 - beat) * k); this.flat("ring", p.x, p.y, 2.5, 14, p.color, 0.8 * k); this.light(p.x, p.y, 30, 90, p.color, 0.6 * k); }
    }
    for (const p of v.players.values()) if (p.l === L && vis(p.rx, p.ry)) this.player(p, p === me, v, dt);
    for (const e of v.robots.values()) if (e.l === L && (vis(e.rx, e.ry) || (e.big && Math.abs(e.rx - this.cam.x) < far + 260 && Math.abs(e.ry - this.cam.y) < far + 360))) { this.swell = e.big ? e : null; this.robot(e, dt, v); if (e.big) e.lift *= TITAN.size; this.swell = null; }
    if (!L) for (const a of v.animals.values()) if (vis(a.rx, a.ry)) this.animal(a);
    if (ui.ghost && me) this.ghost(ui.ghost, v, L);
    if (ui.kit && me) { const o = ui.kit, q = o.who, c = o.no ? "#9aa0a6" : ROLES[me.role].color, k = ui.calm ? 0.8 : 0.7 + 0.25 * Math.sin(now / 130); if (q) { const x = q.rx ?? q.x, y = q.ry ?? q.y; if (q.l === L || q.l === 2) { this.flat("ring", x, y, (q.floor || 0) + 2.2, 24, c, 1.2 * k); this.light(x, y, 40, 90, c, 0.8); } } else if (o.r) { this.flat("ring", o.x, o.y, 2, o.r, c, 0.55); this.flat("disc", o.x, o.y, 1.6, o.r, c, 0.07); this.ghosting = true; this.put(SKILLS[me.role].hold, M(null, o.x, ground(v, L, o.x, o.y), o.y, -1.2, 0, 0, 1.35)); this.ghosting = false; } }
    if (!L) { this.town.frame(v, me, dt, ui.calm); if (me && this.town.inside) this.light(me.rx, me.ry, 60, 150, "#ffdca6", 0.7); }
    this.weather(v, L);
    this.runEffects(L, dt, now);
    this.shine(me);
    for (const b of this.batches.values()) b.end();
    this.smoke.end(); this.fire.end();
    this.composer ? this.composer.render(dt) : this.gl.render(this.scene, this.view);
    this.overlay(v, me, L, now, dt, ui, vis);
  }
  mood(v, L, dt) {
    const wave = v.phase === "wave", ev = wave ? v.event : null, k = Math.min(1, dt * 1.5), go = (o, n, to) => (o[n] += (to - o[n]) * (this.lastL === L ? k : 1));
    this.night += ((L ? 1 : wave ? 0.85 : 0.12) - this.night) * (this.lastL === L ? k : 1);
    if (ev === "storm" && Math.random() < dt * 0.35) this.flicker = 1;
    this.flicker = Math.max(0, this.flicker - dt * 3.4);
    go(this.mix, "sun", L ? 0.75 : wave ? (ev === "fog" ? 0.5 : 0.95) : 3.3); go(this.mix, "sky", L ? 0.42 : wave ? 0.62 : 1.15); go(this.mix, "env", L ? 0.16 : wave ? 0.24 : 0.42);
    const lerp = this.lastL === L ? k : 1;
    this.sunC.lerp(C3(L ? "#d9cdec" : ev === "acid" ? "#a8ff7a" : wave ? "#93a6ff" : "#ffdfa8"), lerp); this.skyC.lerp(C3(L ? "#a99bd0" : ev === "acid" ? "#7fae6a" : wave ? "#6f83d8" : "#dfe6ff"), lerp);
    this.sun.color.copy(this.sunC); this.sun.intensity = this.mix.sun + this.flicker * 5; this.sky.color.copy(this.skyC); this.sky.groundColor.set(L ? "#5a4030" : "#8a7050"); this.sky.intensity = this.mix.sky; this.scene.environmentIntensity = this.mix.env;
    this.dim = L ? 0.45 : wave ? 0.5 : 1;
    // Move the shadow box in whole texels so edges do not crawl as the camera moves.
    const tx = (this.reach * 2) / this.sun.shadow.mapSize.x, dir = L ? _s.set(-0.35, 1, 0.3) : _s.set(-0.62, 1, 0.42); dir.normalize();
    const right = new THREE.Vector3(0, 1, 0).cross(dir).normalize(), up = new THREE.Vector3().crossVectors(dir, right), at = new THREE.Vector3(this.cam.x, 0, this.cam.y);
    const a = at.dot(right), b = at.dot(up); at.addScaledVector(right, Math.round(a / tx) * tx - a).addScaledVector(up, Math.round(b / tx) * tx - b);
    this.sun.target.position.copy(at); this.sun.position.copy(at).addScaledVector(dir, 1200); this.sun.target.updateMatrixWorld();
    this.lastL = L;
  }
  // The brightest lights near the camera become real ones, the rest are painted on the floor.
  shine() {
    const score = (o) => o.a * o.r * (o.mine ? 9 : 1) / (1 + Math.hypot(o.x - this.cam.x, o.y - this.cam.y) / 260);
    this.lights.sort((a, b) => score(b) - score(a));
    this.bulbs.forEach((b, i) => { const o = this.lights[i]; if (!o) { b.intensity = 0; return; } b.position.set(o.x, o.h, o.y); b.color.copy(o.c); b.distance = o.r * 1.7; b.intensity = o.a * (22 + o.r * 0.7) * (0.12 + 0.88 * this.night); });
    const n = this.bulbs.length;
    this.lights.forEach((o, i) => { if (i < 90) this.flat("pool", o.x, o.y, 1.2, o.r * 0.8, o.c, o.a * this.night * (i < n ? 0.05 : 0.17)); });
  }
  weather(v, L) {
    if (L || v.phase !== "wave") return;
    if (v.event === "acid") for (let k = 0; k < 9; k++) { const x = this.cam.x + rnd(this.reach), y = this.cam.y + rnd(this.reach * 0.7), h = 40 + Math.random() * 180; this.lines.push({ l: 0, a: [x, h, y], b: [x + 5, h - 34, y], t: 0.05, life: 0.05, c: "#8fd84a", w: 0.8 }); if (k < 3) this.bit({ l: 0, x, y, h: 2, vx: 0, vy: 0, vh: 20, t: 0.25, c: C3("#9dff4a"), size: 5, add: true, k: 0.8 }); }
    else if (Math.random() < 0.25) this.bit({ l: 0, x: this.cam.x + rnd(this.reach), y: this.cam.y + rnd(this.reach * 0.7), h: 10 + Math.random() * 90, vx: 24, vy: -8, vh: 6, t: 3, c: C3("#ffb46a"), size: 3, add: true, a: 0.7 });
  }

  // ---------- things ----------
  // A gun lying about. Buried ones only show as a glow through the dirt.
  stray(o, v) {
    const { x, y } = o, pulse = 0.5 + 0.5 * Math.sin(this.now / 380 + o.i);
    if (v.terr[o.l][o.i]) { this.flat("pool", x, y, 37, 30 + pulse * 8, "#ffd24a", 0.5 + 0.35 * pulse); this.light(x, y, 46, 70, "#ffd24a", 0.5 + 0.3 * pulse); return; }
    const a = this.now / 900 + o.i;
    this.put(o.k, M(null, x - Math.cos(a) * 9, 13 + pulse * 4, y + Math.sin(a) * 9, a, 0, 0, 1.35));
    this.flat("ring", x, y, 1.6, 17 + pulse * 5, "#ffd24a", 0.8); this.light(x, y, 30, 90, "#ffd98a", 0.8);
    this.beam([x, 24, y], [x, 200, y], 8, "#ffc83a", 0.12 + 0.05 * pulse);
  }
  swing(l, x, y, h, a) {
    for (let k = -3; k <= 3; k++) { const b = a + k * 0.26; this.bit({ l, x: x + Math.cos(b) * 30, y: y + Math.sin(b) * 30, h, vx: Math.cos(b) * 60, vy: Math.sin(b) * 60, vh: 0, t: 0.14, c: C3("#f4f0e4"), size: 7, add: true, k: 0.8 }); }
  }
  townProp(t, i, x, y) {
    const v = this.seenView, lot = this.town.tile.get(i), quarter = Math.floor(hash(i) * 4) * (Math.PI / 2);
    if (t === 12) this.put(lot?.glass.has(i) ? "window" : "wallblock", M(null, x, 0, y, lot?.turn.get(i) || 0), lot?.wall || "#b3a78f");
    else if (t === 20) this.put("fence", M(null, x, 0, y, v.terr[0][i + W] === 20 || v.terr[0][i - W] === 20 ? Math.PI / 2 : 0));
    else if (t === 19) { const s = i % W > MID ? Math.PI : 0; this.put("streetlamp", M(null, x, 0, y, s, 0, (hash(i, 4) - 0.5) * 0.1)); if (hash(i, 5) > 0.3) { this.light(x + 14 * Math.cos(s), y, 58, 120, "#ffcf87", 0.55); this.put("bulb", M(null, x + 14 * Math.cos(s), 60, y)); } }
    else if (t === 18) this.put("watertower", M(null, x, 0, y, 0.3));
    else if (t === 17) this.put(hash(i, 6) > 0.5 ? "sofa" : "table", M(null, x, 0, y, quarter));
    else { if (t < 17) this.flat("pool", x, y, 2, 26 + 5 * Math.sin(this.now / 420 + i), { 13: "#b6f07b", 14: "#ffcf6b", 15: "#ff9d92", 16: "#ffcf6b" }[t], 0.5); this.put({ 13: "shelves", 14: "locker", 15: "cabinet", 16: "chest", 21: "pump" }[t], M(null, x, 0, y, t === 21 ? 0 : lot?.back.get(i) ?? quarter)); }
  }
  prop(t, i, x, y) {
    const now = this.now;
    if (t === 6) this.put("tree", M(null, x, 0, y, hash(i) * 6, 0, 0, 0.9 + hash(i, 2) * 0.4));
    else if (t === 10) { const k = Math.sin(now / 900 + hash(i) * 40); if (k > 0.55) this.flat("pool", x + (hash(i, 2) - 0.5) * 18, y + (hash(i, 3) - 0.5) * 18, 1, 5 + k * 5, "#9fdbe0", (k - 0.55) * 0.6); }
    else if (t === 11) this.put("ruin", M(null, x, 0, y, Math.floor(hash(i) * 4) * (Math.PI / 2), 0, 0, 1, 0.78 + hash(i, 2) * 0.2, 1)); // low enough for a roof
    else if (t >= 12) this.townProp(t, i, x, y);
    else if (t === 7) this.put("boulder", M(null, x, 0, y, hash(i) * 6, 0, 0, 0.95 + hash(i, 2) * 0.25));
    else if (t === 8) this.put("wreck", M(null, x, 0, y, hash(i) * 6, 0, rnd(0) + (hash(i, 3) - 0.5) * 0.12), ["#b0573d", "#5f908c", "#c0a65a", "#8a7290"][Math.floor(hash(i, 2) * 4)]);
    else if (t === 9) { this.put("crate", M(null, x, 0, y, 0.4)); this.beam([x, 24, y], [x, 330, y], 15, "#3fd8c0", 0.18 + 0.06 * Math.sin(now / 260)); this.flat("ring", x, y, 1.5, 26 + (now / 40) % 24, "#4fe0c8", 0.7); this.light(x, y, 40, 140, "#4fe0c8", 1); }
    else if (t === 2) this.put("ore", M(null, x, -2, y, 0));
    else if (t === 4) { this.put("gold", M(null, x, -2, y, 0)); this.light(x, y + 14, 38, 60, "#ffbf3a", 0.5); }
    else if (t === 5) { this.put("cache", M(null, x, -4, y, 0)); this.light(x, y + 14, 46, 74, "#5fe0c8", 0.7); }
  }
  build(k, m, s, v) {
    // The still parts of a building, shared by finished ones, blueprints, ghosts and icons.
    const now = this.now || 0;
    if (k === "main") { this.put("bunker", m); this.put("wheel", M(m, 0, 44, 0)); return; }
    this.put(k, m);
    if (BUILD[k]?.gun) this.put(GUN[k], M(m, 0, 19, 0, s?.aimed || 0));
    else if (k === "garden") for (const [a, b] of [[-7, -7], [7, -7], [-7, 7], [7, 7]]) { const q = s?.grow ?? 1, sway = s ? Math.sin(now / 600 + s.id + a) * 0.07 : 0, p = M(m, a, 5, b, a + b, 0, sway, 0.25 + 0.75 * q); this.put("plant", p); if (q > 0.7) this.put("tomato", p, q >= 1 ? WHITE : "#d9d24a"); }
    else if (k === "gen") this.put("fan", M(m, -4, 21.4, 0, s && !s.spark ? now / 70 : 0));
  }
  struct(s, v, L, dt) {
    const { x, y } = s, now = this.now, rot = (-(s.rot || 0) * Math.PI) / 2, under = s.mnt && v.structs.get(v.grid[s.l][s.cy * W + s.cx]);
    const base = under ? (BUILD[under.k].post ? 74 : TOP[under.k] || 0) : 0;
    s.top = base + ({ main: 58, tower: 62, tesla: 42, gate: 34, mine: 10, garden: 22 }[rootOf(s.k)] || 32);
    if (s.done < 1 && s.k !== "breach") {
      const m = M(null, x, base, y, rot);
      if (s.ruin) { if (!s.mnt) this.put("rubble", M(null, x, 0, y, s.id)); this.put("frame", m, WHITE, "#ff4a36", 0.8); if (Math.random() < dt * 2) this.puff(s.l === 2 ? L : s.l, x, y, 1, "#3f3833", 5, 1.4, 12, 8, 26); }
      else this.put("frame", m, WHITE, "#f7c12d", 0.75);
      this.ghosting = true; this.wash = s.ruin ? "#ff8a78" : "#ffe08a"; this.build(s.k, m, null, v); this.ghosting = false; this.wash = null;
      if (s.done > 0.02) this.build(s.k, M(null, x, base, y, rot, 0, 0, 1, s.done), { grow: 0, id: s.id }, v);
      return;
    }
    const hurt = now - s.flash < 90, frac = s.hp / s.max, age = Math.min(1, (now - (s.doneAt ||= now)) / 260), pop = 1 + Math.sin(age * Math.PI) * 0.09, l = s.l === 2 ? L : s.l;
    this.hot = hurt ? 2 : 1;
    const m = M(null, x + (hurt ? rnd(1.4) : 0), base, y, rot, 0, 0, pop, s.k === "wall" && frac < 0.5 ? 0.86 : pop, pop);
    if (under && BUILD[under.k].post) this.put("rig", M(null, x, 0, y));
    if (s.up) { this.put("frame", m, WHITE, "#f7c12d", 0.75); if (s.grow > 0.02) this.build(NEXT[s.k], M(null, x, base, y, rot, 0, 0, 1.05, s.grow, 1.05), { aimed: -(s.look || 0) - rot }, v); } // the next tier rises through the old one
    if (s.k === "main") {
      const f = frac, blink = Math.sin(now / 200) > 0;
      if (L) {
        const p = 0.5 + 0.5 * Math.sin(now / 420), c = f < 0.35 ? "#ff5a4a" : "#6fe8d0";
        this.put("reactor", m); this.put("core", M(m, 0, 38, 0, 0, 0, 0, 0.92 + p * 0.12), WHITE, f < 0.35 ? "#ff6a5a" : WHITE, 0.9 + p * 0.5); this.put("coil", M(m, 0, 32, 0, now / 900)); this.put("coil", M(m, 0, 44, 0, -now / 700));
        this.light(x, y, 66, 330, c, 1.3 + p * 0.25);
      } else {
        this.build("main", m); this.put("dish", M(m, -36, 60, -26, now / 1600));
        for (const [a, b] of [[-38, -38], [38, -38], [-38, 38], [38, 38]]) { this.put("lamp", M(m, a, 27, b), WHITE, f < 0.35 ? (blink ? "#ff4a36" : "#5c1a14") : "#ffdf9a", 1.2); }
        this.light(x, y + 60, 60, 270, f < 0.35 ? "#ff5a4a" : "#ffdc9a", f < 0.35 && !blink ? 0.4 : 1.1);
        if (f < 0.6 && Math.random() < dt * 14 * (1 - f)) this.puff(0, x + rnd(34), y + rnd(34), 1, "#39332e", 6, 1.8, 24, 32, 44); if (f < 0.3 && Math.random() < dt * 22) this.flame(0, x + rnd(34), y + rnd(34), 30, 2, 16);
      }
    } else if (BUILD[s.k].gun) {
      if (s.hot) this.charged(l, x, y, base, now, dt);
      let d = s.aim - (s.look ??= s.aim); d = Math.atan2(Math.sin(d), Math.cos(d)); s.look += d * Math.min(1, dt * 16);
      const kick = Math.max(0, 1 - (now - (s.kick || 0)) / 90) * 4, a = s.look;
      this.put(s.k, m); this.put(GUN[s.k], M(null, x - Math.cos(a) * kick, base + 19, y - Math.sin(a) * kick, -a)); if (!s.off) this.light(x, y, base + 34, 66, "#4fc4e8", 0.45);
    } else if (s.k === "breach") { this.put("breach", M(null, x, 0, y, 0, 0, 0, 0.5 + 0.5 * s.done), WHITE, WHITE, 0.7 + 0.5 * Math.sin(now / 130)); this.light(x, y, 20, 100, "#ff5a4a", 1); if (Math.random() < dt * 5) this.puff(l, x, y, 1, "#5f4430", 8, 0.9, 12, 3, 20); }
    else {
      this.build(s.k, m, s, v);
      if (s.off) { /* dark until it has power */ }
      else if (BUILD[s.k].zap) { if (s.hot) this.charged(l, x, y, base, now, dt); this.light(x, y, base + 40, 120, "#8fe8ff", 0.8 + Math.sin(now / 70) * 0.1); if (Math.random() < dt * 6) { const a = Math.random() * TAU; this.lines.push({ l, a: [x, base + 34, y], b: [x + Math.cos(a) * 13, base + 26 + rnd(9), y + Math.sin(a) * 13], t: 0.07, life: 0.07, c: "#9fefff", w: 1 }); } }
      else if (BUILD[s.k].post) this.light(x, y, 72, 130, "#ffe2a0", 0.7);
      else if (s.k === "gate") this.light(x, y, 32, 56, "#8dff6a", 0.4);
      else if (s.k === "garden") this.light(x, y, 40, s.grow >= 1 ? 96 : 74, s.grow >= 1 ? "#ff9ad0" : "#c46bff", 0.75);
      else if (s.k === "gen") { this.put("lamp", M(m, 9, 18, 7, 0, 0, 0, 0.9), WHITE, s.spark ? "#ff4a36" : "#8dff6a", 1.2); this.light(x, y, 38, 94, s.spark ? "#ff5a4a" : "#ffcf6b", 0.7); if (s.spark) { if (Math.random() < dt * 18) this.spray(l, x + rnd(10), y + rnd(8), 5, "#8fe8ff", 130, 0.3, 4, 20, 110); if (Math.random() < dt * 5) this.puff(l, x, y, 1, "#39332e", 5, 1, 13, 20, 30); } else if (Math.random() < dt * 4) this.puff(l, x + 10, y - 6, 1, "#7c746a", 3, 0.9, 7, 29, 22); }
      else if (s.k === "solar") {
        // One light for each quarter of its battery. The last one turns red.
        const lit = Math.ceil(s.grow * 4 - 0.01); for (let q = 0; q < 4; q++) this.put("lamp", M(m, q * 5 - 7.5, 3.4, 11, 0, 0, 0, 0.75), WHITE, q >= lit ? "#20282c" : lit === 1 ? "#ff5a4a" : "#8dff6a", q >= lit ? 0.3 : 1.2);
        if (s.grow > 0) this.light(x, y + 12, 8, 46, lit === 1 ? "#ff5a4a" : "#8dff6a", 0.4);
      }
      else if (s.k === "stove") { this.light(x, y, 30, 130 + Math.sin(now / 80 + s.id) * 10, "#ff9a4a", 1); if (Math.random() < dt * 30) this.flame(l, x, y, 5, 1, 11, 6); if (Math.random() < dt * 3) this.puff(l, x, y, 1, "#8f877c", 3, 1.6, 8, 22, 30); if (Math.random() < dt * 3) this.bit({ l, x, y, h: 10, vx: rnd(14), vy: rnd(14), vh: 60, t: 1, c: C3("#ffb04a"), size: 3, add: true, k: 2 }); }
      else if (s.k === "press") { this.light(x, y + 6, 34, 95, "#ffcf6b", 0.8); if (s.grow > 0.02 && s.grow !== s.pressed) { s.pressed = s.grow; this.spray(l, x - 6, y, 14, "#ffcf6b", 90, 0.3, 4, 24); } }
      else if (s.k === "medbay") { this.flat("ring", x, y, 1.2, T * 2.6, "#4fe08a", 0.35); this.light(x, y, 44, 125, "#c8ffd8", 0.85); }
      else if (s.k === "shop") { this.light(x, y + 6, 40, 95, "#ffcf6b", 0.8); if (Math.random() < dt * 1.4) this.spray(l, x - 6, y, 6, "#ffcf6b", 80, 0.3, 3, 20); }
      else if (s.k === "ladder") this.light(x, y, 40, 86, "#ffe2a0", 0.7);
    }
    this.hot = 1;
    if (frac < 0.35 && s.k !== "main" && s.k !== "breach" && s.k !== "mine" && Math.random() < dt * 3) this.puff(l, x, y, 1, "#39332e", 5, 1.1, 13, base + 16, 26);
  }

  // ---------- people ----------
  height(p, v) {
    const t = ((this.now - (p.jumpAt || -9e9)) / 1000) / JUMP, hop = t < 1 ? 4 * 34 * t * (1 - t) : 0, floor = ground(v, p.l, p.rx, p.ry);
    p.floor = p.floor === undefined ? floor : p.floor + (floor - p.floor) * 0.28;
    return (p.lift = p.floor + hop);
  }
  // Everything but the limbs: work clothes in the job's colour, then whatever this survivor picked to wear. `twist` turns the chest and `breath` fills it.
  dress(b, p, lamp = 1, twist = 0, breath = 0) {
    const w = {}; LOOK_KEYS.forEach((k, i) => (w[k] = LOOK[k][p.look[i]][0]));
    const chest = (this.chest = M(b, 0, 0, 0, twist, 0, 0, 1 + breath * 0.02, 1 + breath * 0.012, 1 + breath * 0.012)), head = M(b, 0.5, 11.4 + breath * 0.12, 0, twist * 0.15), [plain, dyed, extra] = PACKS[w.pack], color = worn(w.color);
    this.twist = twist; this.cloth = CLOTH[p.role]; this.band = worn(ROLES[p.role].color);
    this.put("jacket", chest, this.cloth); this.put("vest", chest, worn(ROLES[p.role].color)); this.put("belt", chest);
    this.put("straps", chest); if (plain) this.put(plain, chest); if (extra) this.put(extra, chest);
    this.put(dyed, chest, color);
    this.put("head", head, w.skin);
    if (w.hat === "hair") this.put("hair", head, w.hair);
    else { this.put(w.hat, M(head, 0, 0.6, 0), color, WHITE, lamp); this.put("fringe", head, w.hair); }
    if (w.face !== "plain") this.put(w.face, head, w.face === "beard" ? w.hair : w.face === "bandana" ? color : WHITE);
  }
  // One bone between two points. `flat` ones swing front to back only, so they never roll over.
  bone(k, on, L, a, e, tint, flat) {
    const dx = e[0] - a[0], dy = e[1] - a[1], dz = e[2] - a[2], f = Math.hypot(dx, dz), m = flat ? M(on, ...a, 0, 0, Math.atan2(dy, dx), Math.hypot(f, dy) / L, 1, 1) : M(on, ...a, -Math.atan2(dz, dx), 0, Math.atan2(dy, f), Math.hypot(f, dy) / L, 1, 1);
    this.put(k, m, tint); return m;
  }
  // Two bones from `a` to `e`, with the joint pushed toward `pole`. They stretch a little if the reach is too long.
  bend(kind, on, a, e, pole, tint) {
    const [U, V] = BONES[kind], leg = kind === "leg", d = e.map((n, i) => n - a[i]), far = Math.max(0.5, Math.hypot(...d)), k = Math.max(1, far / (U + V) / 0.985), u = U * k, v = V * k, near = Math.max(far, Math.abs(u - v) + 0.1);
    const n = d.map((q) => q / far), dot = pole[0] * n[0] + pole[1] * n[1] + pole[2] * n[2], out = pole.map((q, i) => q - n[i] * dot), len = Math.hypot(...out) || 1, along = (u * u - v * v + near * near) / (2 * near), off = Math.sqrt(Math.max(0, u * u - along * along));
    const mid = a.map((q, i) => q + n[i] * along + (out[i] / len) * off), top = this.bone(leg ? "thigh" : "upperarm", on, U, a, mid, tint, leg);
    this.bone(leg ? "shin" : "forearm", on, V, mid, e, tint, leg); return top;
  }
  // Both legs. `root` stands straight up at hip level zero, turned the way they are going. Planted feet move back exactly as fast as the body moves on,
  // then the heel peels up and the foot rolls off its toe, swings through with the knee bent, and reaches out to land heel first.
  legs(root, phase = 0, run = 0, air = 0, bob = 0, speed = 0) {
    const plant = plantOf(speed), fast = hurry(speed), travel = (cycleOf(speed) * plant) / POSE.size, front = AHEAD * (travel / REACH_OF), off = mix(0.6, 0.9, fast), heel = mix(0.3, 0.12, fast);
    // Where the ankle goes when the foot tips forward over a toe that stays put.
    const roll = (t) => [TOE[0] * (1 - Math.cos(t)) - TOE[1] * Math.sin(t), TOE[0] * Math.sin(t) - TOE[1] * (Math.cos(t) - 1)], [offX, offY] = roll(off);
    for (const s of [-1, 1]) {
      const u = (((phase / TAU + (s > 0 ? 0.5 : 0)) % 1) + 1) % 1; let x, y, tip;
      if (u < plant) {
        const k = u / plant, t = k > 0.5 ? off * ((k - 0.5) * 2) ** 1.6 : 0, [rx, ry] = roll(t);
        x = front - travel * k + rx; y = ry; tip = k < 0.25 ? heel * (1 - k * 4) : -t; if (k < 0.25) y += 0.95 * Math.sin(tip); // on its heel
      } else {
        const k = (u - plant) / (1 - plant), from = front - travel + offX, back = -travel * 0.3, k2 = k * k, k3 = k2 * k, land = 0.95 * Math.sin(heel);
        x = from * (2 * k3 - 3 * k2 + 1) + back * (k3 - 2 * k2 + k) + front * (3 * k2 - 2 * k3) + back * (k3 - k2);
        y = offY * (1 - k) ** 2 + land * k2 + mix(1.6, 4.6, fast) * Math.sin(Math.PI * k ** 0.8);
        tip = -off * (1 - k) ** 2 - mix(0.1, 0.5, fast) * Math.sin(Math.PI * k) * (1 - k) + heel * k3;
      }
      x = x * run + s * 0.9 * (1 - run); y *= run; tip *= run;
      if (air) { x += (s * 3.4 + 0.5 - x) * air; y += (3.6 + s * 1.2 - y) * air; tip += (-0.45 - tip) * air; }
      const z = s * 2.7, foot = [x, -17.4 + y, z];
      this.bend("leg", root, [0, HIP + bob, z], foot, [1, 0.15, 0], DENIM); this.put("boot", M(root, ...foot, -s * 0.12, 0, tip));
    }
  }
  // Moves someone's feet on by the ground they really covered since the last frame, however they were moved, and scuffs up a little dust where a running foot lands.
  stride(p, g, dt, air) {
    const mx = p.rx - g.x, my = p.ry - g.y, far = Math.hypot(mx, my), jumped = far > 60 || g.l !== p.l; g.x = p.rx; g.y = p.ry; g.l = p.l; // a ladder or a respawn is not a step
    const ease = 1 - Math.exp(-dt * 11), v = jumped ? 0 : far / Math.max(0.001, dt);
    g.v += (Math.min(260, v) - g.v) * ease; p.run = Math.min(1, g.v / 40);
    if (jumped || far < 0.05) return;
    let way = wrap(p.aim - Math.atan2(my, mx)); g.back = Math.abs(way) > (g.back ? 1.4 : 1.9); if (g.back) way = wrap(way + Math.PI); g.way = way;
    const was = g.phase, on = (far / cycleOf(g.v)) * TAU; g.phase += g.back ? -on : on;
    if (air || g.v < 90) return;
    // Each foot lands half a turn after the other. Going backward, it lands where it would have left.
    const at = (f) => Math.floor((f - (g.back ? plantOf(g.v) * TAU : 0)) / Math.PI), n = at(g.phase); if (n === at(was)) return;
    const s = (((g.back ? n + 1 : n) % 2) + 2) % 2 ? 1 : -1, h = p.aim - g.turn, f = (g.back ? AHEAD - REACH_OF : AHEAD) * POSE.size, z = s * 2.7 * POSE.size, c = C3(p.l ? "#7d6a58" : "#b8a684");
    for (let i = 0; i < 2; i++) this.bit({ l: p.l, x: p.rx + Math.cos(h) * f - Math.sin(h) * z + rnd(1.5), y: p.ry + Math.sin(h) * f + Math.cos(h) * z + rnd(1.5), h: p.floor + 1, vx: rnd(6) - (mx / far) * 8, vy: rnd(6) - (my / far) * 8, vh: 3 + Math.random() * 4, t: 0.3 + Math.random() * 0.2, c, size: 2.6, grow: 7, drag: 3, a: 0.2 });
  }
  // A shoulder, on the body's own scale, wherever the chest has turned it.
  shoulder(side) { const c = Math.cos(this.twist), s = Math.sin(this.twist), z = side * 6.1; return [0.2 * c + z * s, 3.2, z * c - 0.2 * s]; }
  // An arm at a set angle, a little bent, with its hand on the end.
  limb(m, bent = 0.4) { const top = M(m, 0, 0, 0), low = M(m, BONES.arm[0], 0, 0, 0, 0, bent); this.put("upperarm", top, this.cloth); this.put("armband", top, this.band); this.put("forearm", low, this.cloth); this.put("hand", M(low, 6.6, 0, 0)); }
  // An arm from the right (1) or left (-1) shoulder that ends exactly at a point on the body's own scale. `grip` turns the hand to match what it holds.
  grasp(b, side, x, y, z, tint, grip) {
    this.put("armband", this.bend("arm", b, this.shoulder(side), [x, y, z], [-0.5, -1, side * 0.55], this.cloth), worn(tint));
    this.put("hand", grip || M(b, x, y, z));
  }
  // A gun with a hand on each of its grips. The left one can be busy waving.
  hold(b, k, tint, left = true, shown = k) {
    const [[x, y, z], r, l] = GRIP[k];
    this.put(shown, M(b, x, y, z));
    this.grasp(b, 1, x + r[0], y + r[1], z + r[2], tint, M(b, x + r[0], y + r[1], z + r[2], 0, 0, 1.3));
    if (left) this.grasp(b, -1, x + l[0], y + l[1], z + l[2], tint);
  }
  // Partway through a reload: the gun comes up and round, and the hands work its moving parts. The steps are in reload.js.
  reloading(b, p, tint) {
    const { gun, at, was, n } = p.rl, [[x, y, z], r] = GRIP[gun], d = drill(gun, n), q = d.at(at), G = q.gun;
    // The gun jumps a little each time something clicks home.
    let jolt = 0; for (const [t, s] of d.beats) { const since = (at - t) * WEAPONS[gun].load; if (s && since >= 0 && since < 0.13) jolt = Math.max(jolt, 1 - since / 0.13); }
    const local = M(null, x + G[0], y + G[1] + jolt * 1.3, z + G[2], G[3], G[4], G[5] + jolt * 0.09), m = joined(b, local);
    const spot = ([on, pt]) => { _p.set(...pt); return on === "g" ? _p.applyMatrix4(local).toArray() : pt; };
    const hand = ([from, to, k]) => { const s = spot(from), e = spot(to); return s.map((v, i) => v + (e[i] - v) * k); };
    const left = hand(q.left), carried = (hold) => { const c = joined(IDENT, local); _p.set(-hold[0], -hold[1], -hold[2]).transformDirection(local).multiplyScalar(Math.hypot(...hold)); return joined(b, c.setPosition(left[0] + _p.x, left[1] + _p.y, left[2] + _p.z)); };
    this.put(gun + "body", m, WHITE, WHITE, q.cold ? 0.12 : 1);
    for (const [name, on, turn] of q.parts) this.put(name, on === "hand" ? carried(turn) : joined(m, M(null, on[0], on[1], on[2], 0, turn)));
    this.grasp(b, -1, ...left, tint);
    if (q.right) this.grasp(b, 1, ...hand(q.right), tint);
    else { const h = spot(["g", r]); this.grasp(b, 1, ...h, tint, joined(m, M(null, r[0], r[1], r[2], 0, 0, 1.3))); }
    for (const [t, sound, drop] of d.beats) if (was < t && at >= t) {
      if (sound) this.onBeat?.(p, sound);
      if (drop) { _p.set(...left).applyMatrix4(b); const a = p.aim - Math.PI / 2 + rnd(0.5); this.chunks.push({ k: drop, l: p.l, x: _p.x, y: _p.z, h: _p.y, floor: p.floor || 0, vx: Math.cos(a) * 34, vy: Math.sin(a) * 34, vh: 30, rx: -p.aim, rz: 0, spin: rnd(7), s: 5, c: WHITE, t: 2.2 }); }
      if (sound === "light") { const e = _p.set(21, 0, 0).applyMatrix4(m); this.flame(p.l, e.x, e.z, e.y, 9, 8, 3, Math.cos(p.aim) * 50, Math.sin(p.aim) * 50, 0.3); }
    }
  }
  // Swinging a tool: a hammer in one hand, a pick in both.
  work(b, k, tint, sw, step) {
    const two = k === "pick", ry = two ? 0.5 : 0.25, rz = two ? 0.25 + sw * 0.8 : 0.45 + sw, tilt = rz + 0.8, len = two ? 12.5 : 9.6, f = Math.cos(rz) * len, X = 1.5 + Math.cos(ry) * f, Y = 2.2 + Math.sin(rz) * len, Z = 6.6 - Math.sin(ry) * f;
    const tool = M(b, X, Y, Z, ry, 0, tilt);
    this.put(k, M(tool, -HAFT[k], 0, 0, 0, Math.PI / 2)); // turned so its face or point leads the swing
    this.grasp(b, 1, X, Y, Z, tint, tool);
    if (two) { const d = 4.6, g = Math.cos(tilt) * d; this.grasp(b, -1, X - Math.cos(ry) * g, Y - Math.sin(tilt) * d, Z + Math.sin(ry) * g, tint, M(tool, -d, 0, 0)); }
    else this.limb(M(b, 1.5, 2.2, -6.8, 0.3, 0, -0.5 - step * 0.4));
  }
  charged(l, x, y, base, now, dt) {
    this.flat("ring", x, y, base + 2, 22 + Math.sin(now / 60) * 2, "#8fe8ff", 1.2); this.light(x, y, base + 40, 170, "#8fe8ff", 1.3);
    if (Math.random() < dt * 22) this.spray(l, x + rnd(8), y + rnd(8), 2, "#8fe8ff", 100, 0.3, 4, base + 26, 90);
  }
  // Everything set down on Q, and brambles. All fade in their last second. Never red: that means danger to you.
  zone(z, now, dt, v) {
    const k = Math.min(1, z.t), heal = z.k === "heal", job = SET_DOWN[z.k], c = zoneColor(z.k);
    this.flat("disc", z.x, z.y, 1.5, z.r, c, (heal ? 0.13 + 0.04 * Math.sin(now / 260) : job ? 0.08 : 0.14) * k); this.flat("ring", z.x, z.y, 1.8, z.r, c, 0.8 * k);
    if (job) {
      this.put(SKILLS[job].hold, M(null, z.x, ground(v, z.l, z.x, z.y), z.y, -1.2, 0, 0, 1.35 * k));
      this.light(z.x, z.y, 40, z.r * (heal ? 1.8 : 1.3), c, (heal ? 0.8 : 0.5) * k);
      if (heal && Math.random() < dt * 16) { const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * z.r; this.bit({ l: z.l, x: z.x + Math.cos(a) * d, y: z.y + Math.sin(a) * d, h: 4, vx: 0, vy: 0, vh: 34, t: 0.9, c: C3(c), size: 5, add: true, k: 1.5 }); }
      if (z.k === "stew" && Math.random() < dt * 5) this.puff(z.l, z.x, z.y, 1, "#efe6da", 6, 1.1, 9, 16, 30);
      return;
    }
    for (let i = 0; i < 19; i++) { const a = i * 2.4, d = Math.sqrt((i + 0.5) / 19) * z.r * 0.92; this.put("tree", M(null, z.x + Math.cos(a) * d, -3, z.y + Math.sin(a) * d, i * 1.7, 0, Math.sin(now / 300 + i) * 0.06, (0.42 + (i % 4) * 0.06) * k), "#86c255"); }
  }
  player(p, mine, v, dt) {
    const now = this.now, tint = ROLES[p.role].color, x = p.rx, y = p.ry, h = this.height(p, v);
    this.hot = now - (p.flash || 0) < 110 ? 2.4 : 1;
    if (p.down) {
      const b = M(null, x, 6, y, -p.aim, 0, 1.45);
      this.dress(b, p, 0.3); this.legs(M(b, 0, 0, 0), 0, 0, 0.6);
      for (const s of [-1, 1]) { this.limb(M(b, 0, 3, s * 7, -s * 1.1, 0, 0.6)); }
      this.flat("ring", x, y, 1.5, 22 + Math.sin(now / 160) * 3, "#ff4a36", 1); this.light(x, y, 30, 95, "#ff5a4a", 0.9); this.hot = 1; return;
    }
    const air = h - p.floor > 2, a = p.aim, ease = 1 - Math.exp(-dt * 11);
    // The hips and legs face the way they are going, or the opposite way when backing off. The chest turns to suit what they hold.
    const g = (p.gait ||= { x, y, l: p.l, v: 0, phase: 0, turn: 0, twist: 0, air: 0, way: 0, back: false, sigh: rnd(3) }); this.stride(p, g, dt, air);
    // The shoulders turn against the hips. Walking, the body is highest over the planted foot. Running, it sinks onto that foot and rises between steps.
    const run = p.run, fast = hurry(g.v), step = Math.cos(g.phase) * run, bob = (mix(-0.5, -1, fast) + mix(0.4, -0.8, fast) * Math.cos(2 * (g.phase - Math.PI * plantOf(g.v)))) * run * (1 - g.air);
    g.turn += wrap((run > 0.2 ? g.way || 0 : 0) - g.turn) * ease; g.air += (air - g.air) * ease;
    g.twist += ((p.kit ? 0 : p.busy ? (p.role === "digger" || p.l ? -0.35 : 0.1) : TWIST[p.gun || "fists"] ?? -0.6) - g.twist) * ease;
    const b = M(null, x, h + POSE.up + bob, y, -a, 0, -POSE.lean * run, POSE.size);
    if (p.away) { this.ghosting = true; this.wash = "#cfd3d8"; }
    this.dress(b, p, 1, g.twist + step * 0.1, Math.sin(now / 620 + g.sigh) * (1 - run));
    this.legs(M(null, x, h + POSE.up, y, -a + g.turn, 0, 0, POSE.size), g.phase, run, g.air, bob / POSE.size, g.v);
    // The other gun hangs across their back, where everybody can see it.
    // With their job's item in their hands, both guns are back there, crossed.
    for (const [i, spare] of (p.own || []).filter((k) => (p.kit || k !== p.gun)).entries()) { const mid = { pistol: 6, sniper: 15, smg: 9, rocket: 5, revolver: 6, nailer: 7, lmg: 11, launcher: 7, arc: 8 }[spare] ?? 9, a = 0.75; this.put(spare, i ? M(this.chest, -13.5, 2.5 - Math.sin(a) * mid, -Math.cos(a) * mid, Math.PI / 2, 0, Math.PI - a) : M(this.chest, -11, 2.5 - Math.sin(a) * mid, Math.cos(a) * mid, Math.PI / 2, 0, a)); }
    if (!p.kit) p.kitAt = 0;
    if (p.kit) {
      // Out in front, a hand on each side. It comes up from the hip.
      const up = 1 - Math.min(1, (now - (p.kitAt ||= now)) / 140), y = -3.5 - up * up * 6;
      this.put(SKILLS[p.role].hold, M(b, 12.5 - up * 3, y, 0, 0, 0, 0, 0.8));
      for (const s of [1, -1]) this.grasp(b, s, 12 - up * 3, y + 3.5, s * 6.2, tint);
    } else if (p.busy) {
      this.work(b, p.role === "digger" || p.l ? "pick" : "hammer", tint, 0.75 - 1.5 * Math.max(0, Math.sin(now / 75)) ** 2, step);
    } else {
      if (!p.gun || p.gun === "fists") {
        // Guard up, and a jab with the left then the right.
        if (p.swungAt !== p.jabbed) { p.jabbed = p.swungAt; p.lead = -(p.lead || -1); }
        const t = (now - (p.swungAt || -9e9)) / 220, jab = t < 1 ? Math.sin(t * Math.PI) : 0;
        for (const s of [-1, 1]) { const j = s === p.lead ? jab : 0; this.limb(M(b, 1 + j * 8, 2.6 + j, s * (7 - j * 3), s * 0.3 * (1 - j), 0, -0.15 * (1 - j)), 0.7 * (1 - j)); }
      } else if (p.rl) this.reloading(b, p, tint);
      else {
        this.hold(b, p.gun, tint, true, p.gun === "rocket" && p.mag < 1 ? "rocketbody" : p.gun);
      }
    }
    // The barrel goes on smoking for a moment after the last shot.
    const cool = (now - (p.firedAt || -9e9)) / 700;
    if (cool > 0.12 && cool < 1 && !p.busy && !p.rl && GRIP[p.gun] && Math.random() < dt * 22 * (1 - cool)) this.gunsmoke(p.l, ...muzzleOf(p, p.gun, x, y, a), 0, 0, 0.7, 3, 9, 0.3);
    this.ghosting = false; this.wash = null; this.hot = 1;
    if (mine) this.flat("ring", x, y, p.floor + 1.8, 15, "#ffffff", 0.75);
    // Job abilities at work: orange for rapid fire, pink for hot loads, blue for stew.
    for (const [b, r] of [["rapid", 19], ["hot", 22], ["tough", 25]]) if (p.buff?.[b]) { const c = ROLES[{ rapid: "gunner", hot: "armorer", tough: "cook" }[b]].color; this.flat("ring", x, y, p.floor + 1.6, r + Math.sin(now / 90) * 1.5, c, 1); if (Math.random() < dt * 9) this.bit({ l: p.l, x: x + rnd(10), y: y + rnd(10), h: h + 6, vx: 0, vy: 0, vh: 46, t: 0.6, c: C3(c), size: 4, add: true, k: 1.6 }); }
    if (p.heal && Math.random() < dt * 14) this.bit({ l: p.l, x: x + rnd(9), y: y + rnd(9), h: h + 8, vx: 0, vy: 0, vh: 40, t: 0.7, c: C3("#7dffa6"), size: 5, add: true, k: 1.6 });
    this.light(x, y + 6, h + 74, mine ? 225 : 130, "#ffe9c4", mine ? 1 : 0.5); if (mine) this.lights[this.lights.length - 1].mine = 1;
    if (mine) { this.light(x + Math.cos(a) * 95, y + Math.sin(a) * 95, 46, 150, "#fff0d0", 0.8); this.lights[this.lights.length - 1].mine = 1; }
  }
  animal(a) {
    const sc = a.k === "rabbit" ? 1.05 : 1, run = Math.min(1, a.moving / 60), st = Math.sin(a.walk * 1.5) * run, x = a.rx, y = a.ry;
    const fall = a.dead ? Math.min(1, (this.now - (a.fell || 0)) / 260) : 0, hop = a.dead ? 0 : Math.abs(Math.sin(a.walk * (a.k === "rabbit" ? 1.6 : 0.9))) * run * (a.k === "rabbit" ? 9 : 3);
    const m = M(null, x, hop + fall * 6, y, -a.dir, fall * 1.45, 0, sc);
    this.put(a.k, m);
    if (a.k !== "rabbit") for (const [i, [p, q]] of [[-9, -4], [-9, 4], [8, -4], [8, 4]].entries()) this.put(a.k + "leg", M(m, p, a.k === "deer" ? 13.6 : 7.6, q, 0, 0, st * (i % 3 ? 0.7 : -0.7)));
    if (a.dead) this.flat("ring", x, y, 1.5, 20, "#ffd24a", 0.55 + 0.3 * Math.sin(this.now / 200));
  }

  // ---------- robots ----------
  robot(e, dt, v) {
    const now = this.now, k = e.k, x = e.rx, y = e.ry, w = e.walk * 2, d = -e.dir, sw = Math.sin(w), key = (m, a, h, s = 1) => this.put("key", M(m, a, h, 0, 0, now / 260, 0, s));
    this.hot = now - (e.flash || 0) < 60 ? (BOTS[k].boss || k === "seg" ? 1.35 : 2.6) : 1;
    e.lift = 0;
    const m = M(null, x, 0, y, d, 0, 0, 1.12);
    if (k === "scuttler") { const b = M(m, 0, 2 + Math.abs(sw), 0); this.put(k, b); for (const s of [-1, 1]) for (let j = -1; j <= 1; j++) this.put("bugleg", M(b, j * 5, 2.5, s * 7, -s * (Math.PI / 2) + j * -s * 0.5 + Math.sin(w + j * 2 + s) * 0.35)); key(b, -8, 12); }
    else if (k === "runner") { this.put(k, M(m, 0, Math.abs(sw) * 1.4, 0, 0, 0, -0.1)); this.put("wheelie", M(m, -3, 6.5, 0, 0, 0, -w * 2)); key(m, -9, 14, 0.85); if (Math.random() < dt * 9) this.puff(e.l, x, y, 1, "#b8a684", 4, 0.4, 7, 2, 5); }
    else if (k === "spitter") { this.put(k, M(m, 0, sw * 0.8, 0)); for (let j = 0; j < 3; j++) this.put("bugleg", M(m, 0, 6, 0, j * 2.09 + 0.5 + Math.sin(w + j) * 0.2, 0, 0, 1.25)); key(m, -9, 15); this.light(x, y, 26, 60, "#a8ff4a", 0.5); }
    else if (k === "driller") { this.put(k, m); for (const s of [-1, 1]) this.put("tread", M(m, -1, 0, s * 10)); this.put("bit", M(m, 11, 13, 0, 0, now / 60)); key(m, -13, 16, 1.2); }
    else if (k === "bomber") { const b = Math.sin(now / 90 + e.id) > 0; this.put(k, M(m, 0, Math.abs(sw) * 2, 0, 0, 0, sw * 0.08)); for (const s of [-1, 1]) this.put("foot", M(m, sw * s * 4, 0, s * 5)); this.put("lamp", M(m, 9, 18, 0, 0, 0, 0, 1.6), WHITE, b ? "#ff4a36" : "#5c1a14", 1.2); key(m, -10, 15); if (b) this.light(x, y, 26, 90, "#ff4a36", 0.9); if (Math.random() < dt * 20) this.bit({ l: e.l, x, y, h: 37, vx: rnd(30), vy: rnd(30), vh: 30, t: 0.25, c: C3("#ffd27a"), size: 4, add: true, k: 2 }); }
    else if (k === "brute") { this.put(k, M(m, 0, Math.abs(sw) * 2, 0, 0, sw * 0.05)); for (const s of [-1, 1]) { this.put("foot", M(m, sw * s * 5, 0, s * 8, 0, 0, 0, 1.6)); this.put("fist", M(m, 1, 33, s * 19, 0, 0, 0.25 + sw * s * 0.5)); } key(m, -13, 27, 1.7); }
    else if (k === "drone") { // It climbs over whatever is under it, and whatever is mounted on top of that.
      const top = ground(v, e.l, x, y), over = top ? Math.max(0, top - 18 + (v.over[e.l][Math.floor(y / T) * W + Math.floor(x / T)] ? 24 : 0)) : 0;
      e.hover = (e.hover || 0) + (over - (e.hover || 0)) * Math.min(1, dt * 9); e.lift = 24 + e.hover;
      const b = M(null, x, 32 + e.hover + Math.sin(now / 200 + e.id) * 3, y, d, 0, -0.14, 1.15); this.put(k, b); for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.put("rotor", M(b, a * 11, 4.5, c * 11, now / 22)); this.light(x, y, 26, 70, "#ff8ae0", 0.6); }
    else if (k === "saw") { this.put(k, m); this.put("blade", M(m, 8, 6, 0, now / 28)); key(m, -10, 9); if (Math.random() < dt * 7) this.spray(e.l, x + Math.cos(e.dir) * 16, y + Math.sin(e.dir) * 16, 3, "#ffd27a", 110, 0.2, 3, 6, 50); }
    else if (k === "shield") { this.put(k, M(m, 0, Math.abs(sw), 0)); for (const s of [-1, 1]) this.put("foot", M(m, sw * s * 4, 0, s * 5)); key(m, -10, 15); }
    else if (k === "splitter") { this.put(k, M(m, 0, Math.abs(sw) * 2, 0, 0, sw * 0.1)); key(m, -12, 12, 1.2); }
    else if (k === "mini") { this.put(k, M(m, 0, Math.abs(sw) * 3, 0)); key(m, -5, 8, 0.7); }
    else if (k === "welder") { this.put(k, M(m, 0, sw * 0.8, 0)); for (const s of [-1, 1]) this.put("foot", M(m, sw * s * 4, 0, s * 5)); key(m, -12, 12); this.light(x, y, 28, 60, "#8dffb0", 0.5); }
    else if (k === "mortar") { this.put(k, m); for (const s of [-1, 1]) this.put("tread", M(m, 0, 0, s * 9)); key(m, -10, 11); }
    else if (k === "jammer") { this.put(k, m); for (const s of [-1, 1]) this.put("tread", M(m, 0, 0, s * 7, 0, 0, 0, 0.8)); this.put("dish", M(m, 0, 32, 0, now / 300, 0, 0, 0.8)); this.flat("ring", x, y, 2, 4.5 * T * ((now / 1100 + e.id * 0.37) % 1), "#c46bff", 0.6 * (1 - ((now / 1100 + e.id * 0.37) % 1))); this.flat("ring", x, y, 1.6, 4.5 * T, "#c46bff", 0.25); this.light(x, y, 44, 90, "#d68aff", 0.7); }
    else if (k === "boss") {
      const s1 = Math.sin(w * 0.55), hurt = e.hp < 50; e.lift = 34;
      const b = M(null, x, Math.abs(s1) * 4, y, d, s1 * 0.05); this.put(k, b, WHITE, hurt ? "#ff7a5a" : WHITE, hurt ? 1.5 : 1);
      for (const s of [-1, 1]) { this.put("bossfoot", M(null, x + Math.cos(e.dir) * s1 * s * 12 - Math.sin(e.dir) * s * 18, Math.max(0, s1 * s) * 9, y + Math.sin(e.dir) * s1 * s * 12 + Math.cos(e.dir) * s * 18, d)); this.put("bossfist", M(b, 0, 62, s * 38, 0, 0, 0.35 + s1 * s * 0.4)); }
      key(b, -26, 56, 3.6); this.light(x + Math.cos(e.dir) * 70, y + Math.sin(e.dir) * 70, 90, 220, "#ff8a5a", 0.8); if (hurt && Math.random() < dt * 12) this.puff(0, x + rnd(18), y + rnd(18), 1, "#39332e", 6, 1.3, 22, 80, 40);
    } else if (k === "watcher") {
      e.lift = 30; const rage = e.hp < 50, b = M(null, x, 48 + Math.sin(now / 420) * 5, y, d, Math.sin(now / 700) * 0.16, 0);
      this.put(k, b, WHITE, rage ? "#ff5a3a" : WHITE, rage ? 1.35 : 0.85); this.put("pupil", M(b, rnd(rage ? 0.8 : 0), 0, Math.sin(now / 500) * 2)); this.put("bigrotor", M(b, 0, 33, 0, now / 45, 0, 0, 0.8)); this.light(x + Math.cos(e.dir) * 34, y + Math.sin(e.dir) * 34, 40, 200, "#ff3f7a", 1.2);
    } else if (k === "worm") { e.lift = 4; this.put(k, M(null, x, Math.sin(now / 150) * 2, y, d, 0, Math.sin(now / 200) * 0.08)); this.light(x, y, 50, 190, "#ff8a3a", 1.1); this.trail(e, dt); }
    else if (k === "seg") { this.put(k, M(null, x, Math.sin(now / 160 + e.id) * 2, y, d, now / 900 + e.id), e.id % 2 ? "#b3602b" : "#8d4a22"); if (e.id % 3 === 0) this.trail(e, dt); }
    else if (k === "queen") {
      e.lift = 34; const rage = e.hp < 50, b = M(null, x, 56 + Math.sin(now / 500) * 4, y, d, Math.sin(now / 800) * 0.08);
      this.put(k, b, WHITE, rage ? "#ff6a4a" : WHITE, rage ? 1.4 : 1); for (const s of [-1, 1]) { this.put("bigrotor", M(b, 0, 9, s * 54, now / 38 * s, 0, 0, 0.8)); } key(b, -52, 6, 3); this.light(x, y, 10, 240, "#ffb04a", 0.8); if (rage && Math.random() < dt * 14) this.puff(0, x + rnd(20), y + rnd(20), 1, "#39332e", 6, 1.3, 20, 60, 30);
    }
    this.hot = 1;
  }
  trail(e, dt) { if (Math.random() < dt * 14) { this.puff(e.l, e.rx, e.ry, 1, e.l ? "#7d5f45" : "#a89778", 14, 0.8, 18, 3, 14); if (Math.random() < 0.3) this.scrap(e.l, e.rx, e.ry, 1, ["#8a6446"], 70, 5, 4); } }

  // ---------- on top of everything ----------
  ghost(g, v, L) {
    const x = (g.cx + 0.5) * T, y = (g.cy + 0.5) * T, i = g.cy * W + g.cx, s = v.structs.get(v.grid[L][i]), h = g.k !== "x" && s && (v.mountable(g.k, L, i) || (v.over[L][i] && (BUILD[g.k].gun || BUILD[g.k].zap))) ? (BUILD[s.k].post ? 74 : TOP[s.k]) : 0;
    const m = M(null, x, h, y, (-g.rot * Math.PI) / 2), c = g.no ? "#ff4a36" : g.k === "x" ? "#ff8a78" : "#ffd24a";
    this.put("frame", m, WHITE, c, 1.2);
    if (g.k === "x") return;
    if (h === 74) this.put("rig", M(null, x, 0, y));
    this.put("arrow", m, WHITE, c, 0.9);
    this.ghosting = true; this.wash = g.no ? "#ff8a78" : "#fff2c8"; this.build(g.k, m, null, v); this.ghosting = false; this.wash = null;
  }
  // Draws every buildable and weapon once, so the buttons show the real models.
  thumbs() {
    this.pics = {};
    const keep = { batches: this.batches, scene: this.scene }, sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(20, 1, 10, 900), sun = new THREE.DirectionalLight("#fff3dc", 3.4);
    sun.position.set(-60, 130, 90); sc.add(sun, new THREE.HemisphereLight("#fff", "#887", 1.6)); sc.environment = this.env; sc.environmentIntensity = 0.5;
    this.scene = sc; this.batches = new Map(); this.now = 0;
    this.gl.setPixelRatio(1); this.gl.setSize(112, 112, false); this.gl.setClearColor(0, 0);
    const shoot = (k, f, r, cy) => {
      used = 0; f();
      for (const b of this.batches.values()) b.end();
      cam.position.set(r * 1.7, cy + r * 3.6, r * 4.4); cam.lookAt(0, cy, 0);
      this.gl.render(sc, cam);
      const c = canvas(112, 112); c.getContext("2d").drawImage(this.el, 0, 0); this.pics[k] = c;
    };
    for (const k of Object.keys(BUILD)) if (BUILD[k].cost) shoot(k, () => this.build(k, M(null, 0, 0, 0, k === "stove" ? 0.3 : -0.35)), k === "tower" ? 27 : k === "press" ? 25 : k === "mine" ? 13 : 20.5, k === "tower" ? 25 : k === "press" ? 19 : k === "mine" ? 2 : 12);
    for (const k of GUNS) shoot(k, () => this.put(k, M(null, -10, 0, 0, 0.35, 0, 0, 1.15)), 14.5, 0);
    shoot("nade", () => this.put("nade", M(null, 0, -1, 0, 0, 0, 0.2)), 5.5, 0); shoot("band", () => this.put("band", M(null, 0, -4, 0, 0.4)), 11, 0);
    for (const k of ["hammer", "pick", "wrench"]) shoot(k, () => this.put(k, M(null, -6, -5, 0, 0.5, 0, 0.75)), 9.5, 0);
    shoot("pan", () => this.put("pan", M(null, -8.5, -5, 0, 0.7, 0, 0.55)), 11.5, 0);
    for (const k of ["toolkit", "drum", "dynamite", "seedbag", "battery", "stewpot"]) shoot(k, () => this.put(k, M(null, 0, -5.5, 0, 0.4)), 11, 0);
    shoot("ammobox", () => this.put("ammobox", M(null, 0, -5, 0, 0.4)), 11.5, 0);
    shoot("basket", () => this.put("basket", M(null, 0, 0, 0)), 9, 1);
    shoot("meat", () => { this.put("chunk", M(null, 0, 0, 0, 0.5, 0, 0.1, 15, 8, 11), "#c9433a"); this.put("chunk", M(null, 0, 4.4, 0, 0.5, 0, 0.1, 13, 1.4, 9), "#f0b8a0"); this.put("chunk", M(null, -9, 0, 4.4, 0.5, 0, 0.1, 9, 3, 3), "#f5edd8"); }, 9, 0);
    for (const b of this.batches.values()) b.mesh?.dispose();
    this.batches = keep.batches; this.scene = keep.scene;
    this.gl.setClearColor("#4b402d", 1); this.resize();
  }
  bar(x, y, w, f, color, h = 4) { const c = this.c; c.fillStyle = "rgba(16,14,20,.8)"; c.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2); c.fillStyle = color; c.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, f)), h); }
  overlay(v, me, L, now, dt, ui, vis) {
    const c = this.c, z = Math.max(0.85, Math.min(1.5, this.zoom));
    c.setTransform(this.od, 0, 0, this.od, 0, 0); c.clearRect(0, 0, this.w, this.h);
    if (v.event === "fog" && v.phase === "wave" && !L) {
      const [fx, fy] = me ? this.screen(me.rx, me.ry) : [this.w / 2, this.h / 2], r = 300 * this.zoom, g = c.createRadialGradient(fx, fy, r * 0.45, fx, fy, r * 1.35);
      g.addColorStop(0, "rgba(96,90,84,0)"); g.addColorStop(1, "rgba(96,90,84,.94)"); c.fillStyle = g; c.fillRect(0, 0, this.w, this.h);
    }
    c.textAlign = "center"; c.lineJoin = "round";
    const label = (s, x, y, color, size) => { c.font = `700 ${size * z}px "Barlow Semi Condensed"`; c.lineWidth = 3.5; c.strokeStyle = "rgba(16,14,20,.85)"; c.strokeText(s, x, y); c.fillStyle = color; c.fillText(s, x, y); };
    for (const s of v.structs.values()) if ((s.l === 2 || s.l === L) && vis(s.x, s.y)) {
      const f = s.hp / s.max, main = s.k === "main";
      if (s.off) {
        // No power: a red bolt over anything that has gone dark.
        const [x, y] = this.screen(s.x, s.y, (s.top || 30) + 16);
        c.globalAlpha = 0.75 + 0.25 * Math.sin(now / 220); c.fillStyle = "rgba(24,14,16,.88)"; c.beginPath(); c.arc(x, y, 12 * z, 0, TAU); c.fill(); c.lineWidth = 2; c.strokeStyle = "#ff5a4a"; c.stroke();
        icon(c, "gen", x, y, 0.6 * z, "#ff5a4a"); c.globalAlpha = 1;
      }
      if (s.up) { const [x, y] = this.screen(s.x, s.y, s.top || 30); this.bar(x, y, 28 * z, s.grow, "#f7c12d"); continue; }
      if (s.done >= 1 && f > 0.99 && s.k !== "breach") continue;
      if (s.k !== "breach" && s.done <= 0) continue;
      const [x, y] = this.screen(s.x, s.y, s.top || 30);
      if (s.k === "breach") { if (s.done < 1) this.bar(x, y, 32 * z, 1 - s.done, "#4fb7a8"); } else if (s.done < 1) this.bar(x, y, 28 * z, s.done, "#f7c12d");
      else this.bar(x, y - (main ? 14 : 4), (main ? 96 : 28) * z, f, f < 0.35 ? "#e5483a" : main ? "#a6e06b" : "#f3e7c9", main ? 7 : 4);
    }
    // How much is left in a med bag, or how long anything else that was set down has left.
    for (const o of v.zones) if (o.left !== undefined && o.l === L && vis(o.x, o.y)) { const [x, y] = this.screen(o.x, o.y, ground(v, L, o.x, o.y) + 26); this.bar(x, y, 30 * z, o.left, zoneColor(o.k), 5); }
    // A robot a Gunner has slowed drags two arrows pointing down.
    for (const e of v.robots.values()) if (e.l === L && e.slow && !e.stun && vis(e.rx, e.ry)) {
      const [x, y] = this.screen(e.rx, e.ry, (e.lift || 0) + e.r * 2.2 + 6), r = 5 * z;
      c.strokeStyle = ROLES.gunner.color; c.lineWidth = 2.5 * z; c.beginPath(); for (const o of [-16, -11]) { c.moveTo(x - r, y + o * z); c.lineTo(x, y + (o + 4) * z); c.lineTo(x + r, y + o * z); } c.stroke();
    }
    for (const e of v.robots.values()) if (e.l === L && e.stun && vis(e.rx, e.ry)) {
      const [x, y] = this.screen(e.rx, e.ry, (e.lift || 0) + e.r * 2.2 + 6);
      c.fillStyle = "#ffe08a"; for (let i = 0; i < 3; i++) { const a = now / 180 + i * 2.094; c.beginPath(); c.arc(x + Math.cos(a) * 11 * z, y + Math.sin(a) * 4 * z, 2.8 * z, 0, TAU); c.fill(); }
    }
    for (const e of v.robots.values()) if (e.l === L && e.hp < 100 && e.k !== "seg" && !BOTS[e.k].boss && vis(e.rx, e.ry)) { const [x, y] = this.screen(e.rx, e.ry, (e.lift || 0) + e.r * 2.6 + 8); this.bar(x, y, Math.max(20, e.r * 2) * z, e.hp / 100, "#ff7a5a", 3); }
    if (me && !me.down && ui.ghost && BUILD[ui.ghost.k]?.gun) this.reachOf(ui.ghost, v, L);
    for (const p of v.players.values()) {
      if (p.l !== L || !vis(p.rx, p.ry)) continue;
      const [x, y] = this.screen(p.rx, p.ry, (p.down ? 14 : (p.lift || 0) + 42));
      if (p !== me || p.down) label(p.name + (p.away ? " (away)" : ""), x, y - 6, p.bot ? "#d9d2c0" : ROLES[p.role].color, 12.5);
      if (p.down) { label(`DOWN ${p.down}`, x, y - 22, "#ff7a6a", 15); continue; }
      // Everybody's health sits under their feet, yours too.
      { const [hx, hy] = this.screen(p.rx, p.ry, p.floor || 0), f = p.hp / p.max, w = 36 * z, h = 10 * z, top = hy + 13 * z;
        this.bar(hx, top, w, f, f > 0.6 ? "#5f9a3a" : f > 0.35 ? "#c98a1e" : "#d23c2e", h); label(String(Math.max(0, Math.ceil(p.hp))), hx, top + h * 0.86, "#fff", 10.5); if (p === me && p.hungry) label("hungry", hx, top + h + 12 * z, "#ffb08a", 12); }
      const load = p.rl?.at || p.load;
      if (load) {
        // Over the head and name, clear of the hands doing the work.
        this.bar(x, y - (p === me ? 11 : 27), (p === me ? 40 : 26) * z, load, v.quick(p) ? ROLES.armorer.color : "#f7c12d", p === me ? 6 : 4);
        if (p === me) label("Reloading", x, y - 20, "#fff3d0", 13);
      }
      if (p.act) {
        const [ax, ay] = this.screen(p.act[0], p.act[1], 12), [px, py] = this.screen(p.rx, p.ry, (p.lift || 0) + 16);
        c.strokeStyle = ROLES[p.role].color; c.globalAlpha = 0.5; c.lineWidth = 2; c.setLineDash([3, 5]); c.lineDashOffset = -now / 40; c.beginPath(); c.moveTo(px, py); c.lineTo(ax, ay); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
        if (p === me) { c.lineWidth = 6; c.strokeStyle = "rgba(16,14,20,.7)"; c.beginPath(); c.arc(ax, ay, 17, 0, TAU); c.stroke(); c.strokeStyle = "#f7c12d"; c.lineWidth = 4; c.beginPath(); c.arc(ax, ay, 17, -Math.PI / 2, -Math.PI / 2 + TAU * p.prog); c.stroke(); }
      }
      const say = this.says.get(p.id);
      if (say) { if (say.t < now) this.says.delete(p.id); else { c.font = `700 ${14 * z}px "Barlow Semi Condensed"`; const w = Math.max(...say.lines.map((s) => c.measureText(s).width)) + 18, gap = 17 * z, up = (say.lines.length - 1) * gap; c.fillStyle = "#f3e7c9"; c.beginPath(); c.roundRect(x - w / 2, y - 48 - up, w, 24 + up, 6); c.moveTo(x - 5, y - 25); c.lineTo(x, y - 18); c.lineTo(x + 5, y - 25); c.fill(); c.fillStyle = "#1a1612"; say.lines.forEach((s, n) => c.fillText(s, x, y - 31 - up + n * gap)); } }
    }
    this.text = this.text.filter((t) => { t.t -= dt; t.h += dt * 30; if (t.l === L && t.t > 0) { const [x, y] = this.screen(t.x, t.y, t.h); c.globalAlpha = Math.min(1, t.t * 2); label(t.s, x, y, t.color, 16); c.globalAlpha = 1; } return t.t > 0; });
    // Who the Shoot button is aimed at. Drawn over the world, because a glowing ring washes out on bright ground.
    // One you tapped to stay on gets four marks around it too, faint while it is out of reach.
    for (const e of new Set([ui.aim, ui.lock])) {
      if (!e || e.dead || e.l !== L) continue;
      const [x, y] = this.screen(e.rx, e.ry, e.lift || 0), r = ((e.r || 9) + 8) * this.zoom;
      c.globalAlpha = e === ui.aim ? 1 : 0.55;
      for (const [w, color] of [[5, "rgba(20,8,6,.6)"], [2.5, "#ff3b28"]]) {
        c.lineWidth = w; c.strokeStyle = color; c.beginPath(); c.ellipse(x, y, r, r * 0.85, 0, 0, TAU);
        if (e === ui.lock) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(x + dx * (r - 4), y + dy * (r * 0.85 - 4)); c.lineTo(x + dx * (r + 9), y + dy * (r * 0.85 + 9)); }
        c.stroke();
      }
      c.globalAlpha = 1;
    }
    if (ui.hint) { const [x, y] = this.screen(ui.hint.x, ui.hint.y); c.font = `700 ${15 * z}px "Barlow Semi Condensed"`; const half = Math.min(this.w / 2, c.measureText(ui.hint.s).width / 2 + 6); label(ui.hint.s, Math.max(half, Math.min(this.w - half, x)), y + 8, "#fff3d0", 15); }
    if (me && !L && v.phase !== "over") this.arrows(v, now);
    if (!me) return;
    if (ui.mark) this.pointer(ui.mark.x, ui.mark.y, ui.mark.s, "#f7c12d", now, 1, 0, ui.calm);
    let n = 0; // marks on the other level all sit over The Hatch, one above the other
    for (const p of this.pings.values()) {
      const here = p.l === L, at = here ? p : v.main;
      if (at) this.pointer(at.x, at.y, `${p.name}: ${p.text.toLowerCase()}${here ? "" : p.l ? ", underground" : ", up top"}`, p.color, now, Math.min(1, PING_LIFE - (now - p.born) / 1000), here ? 0 : 1 + n++, ui.calm);
    }
  }
  // An arrow over a spot, or at the edge of the screen on the way to it.
  pointer(x, y, s, color, now, k, row, calm) {
    const c = this.c, z = Math.max(0.85, Math.min(1.5, this.zoom)), [px, py] = this.screen(x, y, 34 + row * 30), w = this.w, h = this.h;
    c.font = `700 ${14 * z}px "Barlow Semi Condensed"`;
    const half = c.measureText(s).width / 2, side = Math.min(70, w * 0.12), top = Math.min(150, h * 0.3), low = h - Math.min(150, h * 0.3), out = px < 20 || px > w - 20 || py < 50 || py > h - 110; // the gear row is down there
    const ax = out ? Math.max(side, Math.min(w - side, px)) : px, ay = out ? Math.max(top, Math.min(low, py)) : py - (calm ? 0 : 4 * Math.sin(now / 200));
    c.save(); c.globalAlpha = Math.max(0, k); c.translate(ax, ay); c.rotate(out ? Math.atan2(py - ay, px - ax) - Math.PI / 2 : 0);
    c.beginPath(); c.moveTo(0, 12); c.lineTo(-11, -6); c.lineTo(0, -1); c.lineTo(11, -6); c.closePath(); c.lineWidth = 4; c.strokeStyle = "rgba(16,14,20,.85)"; c.stroke(); c.fillStyle = color; c.fill(); c.restore();
    const tx = Math.max(half + 6, Math.min(w - half - 6, ax)), ty = ay - 14 * z;
    c.save(); c.globalAlpha = Math.max(0, k); c.textAlign = "center"; c.lineWidth = 3.5; c.strokeStyle = "rgba(16,14,20,.85)"; c.strokeText(s, tx, ty); c.fillStyle = color; c.fillText(s, tx, ty); c.restore();
  }
  reachOf(g, v, L) {
    const c = this.c, x = (g.cx + 0.5) * T, y = (g.cy + 0.5) * T, i = g.cy * W + g.cx, gun = BUILD[g.k].gun, high = v.mountable("turret", L, i) || v.over[L][i] ? 1.5 : 0, front = (g.rot * Math.PI) / 2;
    c.beginPath();
    for (let k = 0; k <= 90; k++) { const a = (k / 90) * TAU, r = (Math.cos(a - front) > 0.62 ? gun.far : gun.near) + high, [sx, sy] = this.screen(x + Math.cos(a) * r * T, y + Math.sin(a) * r * T); k ? c.lineTo(sx, sy) : c.moveTo(sx, sy); }
    c.fillStyle = "rgba(143,232,255,.08)"; c.fill(); c.strokeStyle = "rgba(143,232,255,.65)"; c.lineWidth = 2; c.stroke();
  }
  arrows(v, now) {
    if (v.phase === "wave" && !v.queued) return;
    const c = this.c, w = this.w, h = this.h;
    c.fillStyle = "#e5483a"; c.globalAlpha = 0.5 + 0.3 * Math.sin(now / 280);
    for (const d of v.dirs) for (let k = -1; k <= 1; k++) {
      c.save(); c.translate(d === 1 ? w - 34 : d === 3 ? 34 : w / 2 + k * 46, d === 0 ? 150 : d === 2 ? h - 150 : h / 2 + k * 46); c.rotate([Math.PI / 2, Math.PI, -Math.PI / 2, 0][d]);
      c.beginPath(); c.moveTo(14, 0); c.lineTo(-8, -15); c.lineTo(-2, 0); c.lineTo(-8, 15); c.fill(); c.restore();
    }
    c.globalAlpha = 1;
  }
  minimap(el, v, me) {
    const c = el.getContext("2d"), L = me ? me.l : this.cam.l, s = el.width / W;
    c.fillStyle = L ? "#1c1410" : "#55492f"; c.fillRect(0, 0, el.width, el.height);
    const colors = L ? { 0: "#8a6a4c", 2: "#c57f4b", 3: "#3b4252", 4: "#ffd75e", 5: "#5fe0c8" } : { 6: "#3d3026", 7: "#77726a", 8: "#a0604a", 9: "#5fe0c8", 10: "#3f8496", 11: "#b3a78f", 12: "#d9ccb0", 13: "#b6e07b", 14: "#ffcf6b", 15: "#ff9d92", 16: "#ffcf6b", 18: "#8fc3d6", 20: "#6d5a40" };
    if (!L) { c.fillStyle = "#6a645a"; for (const [x, y, w, h] of [[0, MID - 1, W, 3], [MID - 1, 0, 3, W], ...[-1, 1].flatMap((q) => [[0, MID + 0.5 + q * STREET - 1, W, 2], [MID + 0.5 + q * STREET - 1, 0, 2, W]])]) c.fillRect(x * s, y * s, w * s, h * s); c.fillStyle = "#7d705a"; for (const [, x, y, w, h] of v.places) c.fillRect(x * s, y * s, w * s, h * s); }
    for (let i = 0; i < W * W; i++) { const k = colors[v.terr[L][i]]; if (k) { c.fillStyle = k; c.fillRect((i % W) * s, ((i / W) | 0) * s, s + 0.3, s + 0.3); } }
    for (const q of v.structs.values()) if (q.l === 2 || q.l === L) { const b = q.k === "main" ? 3 : 1; c.fillStyle = q.done < 1 ? "#a08a50" : q.k === "breach" ? "#ff5a4a" : q.k === "main" ? "#f7c12d" : isWall(q.k) ? "#e8dcc0" : "#8fe8ff"; c.fillRect((q.cx - (b - 1) / 2) * s, (q.cy - (b - 1) / 2) * s, b * s, b * s); }
    if (!L) { c.fillStyle = "#e8c48a"; for (const a of v.animals.values()) c.fillRect((a.rx / T) * s - 1.6, (a.ry / T) * s - 1.6, 3.2, 3.2); }
    c.fillStyle = "#ff4a3a"; for (const e of v.robots.values()) if (e.l === L) { const b = e.big && e.k !== "seg" ? 20 : e.big ? 9 : BOTS[e.k].boss ? 9 : 3.4; c.fillRect((e.rx / T) * s - b / 2, (e.ry / T) * s - b / 2, b, b); }
    for (const p of this.pings.values()) if (p.l === L) { const r = 4 + 5 * (((performance.now() - p.born) / 900) % 1); c.strokeStyle = p.color; c.lineWidth = 2; c.beginPath(); c.arc((p.x / T) * s, (p.y / T) * s, r, 0, TAU); c.stroke(); c.fillStyle = p.color; c.beginPath(); c.arc((p.x / T) * s, (p.y / T) * s, 2.5, 0, TAU); c.fill(); }
    for (const p of v.players.values()) if (p.l === L) { c.fillStyle = ROLES[p.role].color; c.beginPath(); c.arc((p.rx / T) * s, (p.ry / T) * s, p === me ? 4 : 2.8, 0, TAU); c.fill(); if (p === me) { c.strokeStyle = "#fff"; c.lineWidth = 1.5; c.stroke(); } }
  }
}

// The whole crew in the lobby, on a small see-through canvas of their own.
export class Stage {
  constructor(el, calm) {
    this.el = el; this.calm = calm; this.batches = new Map(); this.cast = new Map();
    const gl = (this.gl = new THREE.WebGLRenderer({ canvas: el, antialias: true, alpha: true }));
    gl.toneMapping = THREE.NeutralToneMapping; gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap;
    const sc = (this.scene = new THREE.Scene()), room = new RoomEnvironment(), pmrem = new THREE.PMREMGenerator(gl);
    sc.environment = pmrem.fromScene(room, 0.04).texture; sc.environmentIntensity = 0.45; room.dispose(); pmrem.dispose();
    const sun = new THREE.DirectionalLight("#ffe9c8", 3), rim = new THREE.DirectionalLight("#8fb4ff", 1.6);
    sun.position.set(-50, 110, 90); rim.position.set(60, 50, -90); sun.castShadow = true; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.5; sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 20, far: 300 });
    this.sun = sun;
    sc.add(sun, rim, new THREE.HemisphereLight("#fff", "#765", 1.1));
    this.cam = new THREE.PerspectiveCamera(22, 1, 20, 2000);
    this.mats = { m: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }), s: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.35 }), g: new THREE.MeshBasicMaterial({ vertexColors: true }) };
  }
  // Turn round to show off a new pack, wave for anything else, hop for a whole new outfit.
  show(id, k) { const a = this.cast.get(id); if (a) a[k === "pack" ? "turnAt" : k ? "waveAt" : "hopAt"] = performance.now(); }
  // Fits a box this wide, between these two heights, into the canvas. False while there is nothing to draw on.
  fit(wide, low, high) {
    const w = this.el.clientWidth, h = this.el.clientHeight, dpr = Math.min(2, devicePixelRatio || 1), key = [w, h, dpr, wide, low, high].join();
    if (!w || !h) return false;
    if (key === this.key) return true;
    this.key = key; this.w = w; this.h = h; this.gl.setPixelRatio(dpr); this.gl.setSize(w, h, false);
    const tan = Math.tan((22 * Math.PI) / 360), mid = (low + high) / 2, d = Math.max((high - low) / 2 / tan, wide / 2 / tan / (w / h)), c = this.cam, sh = this.sun.shadow.camera;
    c.aspect = w / h; c.position.set(0, mid + 3 + d * 0.27, d * 0.963); c.lookAt(0, mid, 0); c.updateProjectionMatrix(); c.updateMatrixWorld();
    sh.right = Math.max(45, wide / 2 + 20); sh.left = -sh.right; sh.updateProjectionMatrix();
    return true;
  }
  // Everybody in the lobby, first in the list front and center. Returns where each name goes.
  lineup(list, now, dt) {
    const front = list.length > 8 ? Math.ceil(list.length / 2) : list.length, cols = Math.max(front, 4), two = list.length > front;
    if (!this.fit(cols * 28 + 8, -9, two ? 90 : 56)) return [];
    used = 0;
    const seen = new Set(), fresh = !this.cast.size, names = [];
    list.forEach((p, i) => {
      const back = i >= front, k = back ? i - front : i, n = back ? list.length - front : front;
      // From the middle outward: 0, 1, -1, 2, -2 ... shifted half a place when the row is even.
      const x = ((k % 2 ? (k + 1) / 2 : -k / 2) - (n % 2 ? 0 : 0.5)) * 28, y = back ? 20 : 0, z = back ? -27 : 0;
      let a = this.cast.get(p.id);
      if (!a) this.cast.set(p.id, (a = { x, y, z, role: p.role, hopAt: fresh ? -9e9 : now, waveAt: now + (fresh ? i * 90 : 250) }));
      if (a.role !== p.role) { a.role = p.role; if (!p.bot) a.hopAt = now; } // people hop when they change job, bots swap quietly
      const s = this.calm ? 1 : Math.min(1, dt * 7); a.x += (x - a.x) * s; a.y += (y - a.y) * s; a.z += (z - a.z) * s;
      seen.add(p.id);
      this.put("step", M(null, x, y, z, 0, 0, 0, 1, back ? 4.4 : 1, 1));
      const t = (now - (a.turnAt ?? -9e9)) / 2200, r = t > 0 && t < 1 ? Math.min(1, Math.min(t, 1 - t) * 5) : 0, turned = (this.calm ? Math.ceil(r) : r * r * (3 - 2 * r)) * (Math.PI - 0.5);
      const base = M(null, a.x, a.y, a.z, turned - Math.PI / 2 - a.x * 0.0022 + Math.sin((this.calm ? 0 : now / 1500) + i * 1.9) * 0.12);
      this.figure(base, p.role, p.look || lookFor(p.name), now, a, i * 1.3);
      // Front row names go on the step, back row names overhead.
      _p.set(a.x, back ? a.y + 52 : -7, back ? a.z : 14).project(this.cam);
      names.push({ x: ((_p.x + 1) / 2) * this.w, y: ((1 - _p.y) / 2) * this.h, back });
    });
    for (const id of this.cast.keys()) if (!seen.has(id)) this.cast.delete(id);
    this.finish();
    if (list.length) { const a = _p.set(0, 0, 0).project(this.cam).x, b = _p.set(28, 0, 0).project(this.cam).x; this.gap = ((b - a) / 2) * this.w; }
    return names;
  }
  // One survivor standing on `base`, holding what their job uses. `o` says when they last hopped and waved.
  figure(base, role, look, now, o, phase = 0) {
    const up = (now - o.hopAt) / 380, wv = (now - o.waveAt) / 1100, tint = ROLES[role].color;
    const air = up > 0 && up < 1 && !this.calm ? 34 * up * (1 - up) : 0, waving = wv > 0 && wv < 1 && !this.calm ? Math.sin(wv * Math.PI) : 0;
    const b = M(base, 0, POSE.up + air, 0, 0, 0, 0, POSE.size), held = HELD[role];
    this.dress(b, { role, look }, 1, GRIP[held] ? -0.6 : 0, this.calm ? 0 : Math.sin(now / 620 + phase));
    this.legs(b, 0, 0, Math.min(1, air / 4));
    if (waving) this.limb(M(b, 0, 2.4, -7.2, -0.25 - waving * 0.9, 0, -1.15 + waving * (2.2 + Math.sin(now / 85) * 0.3)));
    if (GRIP[held]) this.hold(b, held, tint, !waving);
    else if (role === "farmer" || role === "medic" || role === "armorer") {
      // Carried in front, a hand on each side.
      const farm = role === "farmer", x = farm ? 13 : 12.5;
      this.put(held, farm ? M(b, x, 0.5, 0) : M(b, x, -3.5, 0, 0, 0, 0, 0.8));
      for (const s of waving ? [1] : [1, -1]) this.grasp(b, s, x - 0.5, 0, s * 6.2, tint);
    } else {
      // Held up beside them, clear of the neighbours. A pan stays level, so dinner stays in it.
      const at = held === "pan" ? [8.5, 0, 6.4] : [8, -1.5, 9.2], tool = M(b, ...at, 0, 0, held === "pan" ? 0.12 : 1.35);
      this.put(held, M(tool, -HAFT[held], 0, 0)); this.grasp(b, 1, ...at, tint, tool);
      if (!waving) this.limb(M(b, 0, 2.4, -7.2, -0.25, 0, -1.3));
    }
  }
  finish() { for (const q of this.batches.values()) q.end(); this.gl.render(this.scene, this.cam); }
}
for (const k of ["put", "dress", "bone", "bend", "legs", "shoulder", "limb", "grasp", "hold"]) Stage.prototype[k] = Renderer.prototype[k];

// Flat icons for the few things that are not models.
export function icon(c, k, x, y, s = 1, color = "#f7c12d") {
  c.save(); c.translate(x, y); c.scale(s, s); c.lineCap = "round"; c.lineJoin = "round";
  if (k === "gen") { c.fillStyle = color; c.beginPath(); c.moveTo(4, -14); c.lineTo(-9, 3); c.lineTo(-1, 3); c.lineTo(-4, 14); c.lineTo(9, -3); c.lineTo(1, -3); c.fill(); }
  else if (k === "x") { c.strokeStyle = "#ff7a6a"; c.lineWidth = 5; c.beginPath(); c.moveTo(-9, -9); c.lineTo(9, 9); c.moveTo(9, -9); c.lineTo(-9, 9); c.stroke(); }
  c.restore();
}
