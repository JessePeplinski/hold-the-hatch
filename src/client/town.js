// The town's floors and roofs. Walls and what is inside are ordinary tiles, drawn with everything else.
// Ceilings stay on while you are inside. You see through the part right above you, and a little above anybody else
// in there, so nothing can hide. A ceiling falls in for good once half the walls are gone.
import * as THREE from "three";
import { W, T } from "../defs.js";
import { PLACES } from "../town.js";
import { hash } from "./models.js";
const TOP = 34, H = Math.PI / 2;
const LOOKS = { house: null, ruin: ["#9a8f7d", "#6f675a"], bunker: ["#9a8f7d", "#59645c"], diner: ["#d9826b", "#b9584a"], market: ["#c8b37e", "#5f8f58"], clinic: ["#c9cfc9", "#7f9c9c"], tools: ["#c79a5b", "#8a5f36"], police: ["#8fa3b8", "#47607c"], garage: ["#a9a294", "#5d5a55"], gas: ["#cfc6ae", "#b8483a"] };
const SEE = 100, PEEK = 40, HOLES = 10; // how far you see under a ceiling, how much of one opens over others, and how many at once
// The opening is worked out on the floor below, along the line you look down, so it always sits around the person.
const holes = { value: Array.from({ length: HOLES }, () => new THREE.Vector3()) };
function opens(m) {
  m.onBeforeCompile = (s) => {
    s.uniforms.holes = holes;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <project_vertex>", "#include <project_vertex>\nvAt = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vAt; uniform vec3 holes[${HOLES}];`).replace("#include <opaque_fragment>", `
      vec3 ray = vAt - cameraPosition; vec2 under = vAt.xz + ray.xz * ((14.0 - vAt.y) / ray.y); float shut = 1.0;
      for (int i = 0; i < ${HOLES}; i++) if (holes[i].z > 1.0) shut = min(shut, smoothstep(holes[i].z * 0.82, holes[i].z, distance(under, holes[i].xy)));
      diffuseColor.a *= shut; if (diffuseColor.a < 0.02) discard;
      #include <opaque_fragment>`);
  };
  return m;
}
const HOMES = [["#c9b48e", "#7d4a3a"], ["#9fb3a4", "#4f5a5e"], ["#c99b84", "#5b4a44"], ["#b9b6c4", "#6b4f3f"]];

export class Town {
  constructor(level) { this.level = level; this.tile = new Map(); this.floor = new Set(); this.roofs = []; }
  build(places) {
    for (const r of this.roofs) { this.level.remove(r.group); r.group.traverse((o) => { o.geometry?.dispose(); }); for (const m of r.mats) { m.map?.dispose(); m.dispose(); } }
    this.roofs = []; this.tile.clear(); this.floor.clear();
    for (const [k, x0, y0, w, h, walls, ...doors] of places) {
      const seed = y0 * W + x0, [wall, roof] = LOOKS[k] || HOMES[Math.floor(hash(seed) * 4)], lot = { wall, glass: new Set(), turn: new Map(), back: new Map() };
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y0 + y) * W + x0 + x, ends = x === 0 || x === w - 1, sides = y === 0 || y === h - 1;
        this.floor.add(i); this.tile.set(i, lot);
        if (ends !== sides) { lot.turn.set(i, ends ? H : 0); if (hash(i, 8) > 0.55) lot.glass.add(i); }
        // Furniture stands with its back to the nearest wall.
        else if (!ends) lot.back.set(i, y === 1 ? 0 : y === h - 2 ? Math.PI : x === 1 ? H : -H);
      }
      this.roofs.push({ x0, y0, w, h, walls, fade: 1, open: 0, ...this.roof(k, w, h, roof, seed, doors.length ? [doors[0] - x0, doors[1] - y0, doors[2] - x0, doors[3] - y0] : null, new THREE.Vector3((x0 + w / 2) * T, TOP, (y0 + h / 2) * T)) });
    }
  }
  skin(w, h, color, seed, sign, shingles, broken) {
    const c = Object.assign(document.createElement("canvas"), { width: w * T, height: h * T }), g = c.getContext("2d"), r = (k) => hash(seed, k);
    g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
    if (shingles) for (let y = 0, n = 0; y < c.height; y += 9, n++) { g.fillStyle = "rgba(0,0,0,.2)"; g.fillRect(0, y, c.width, 1.6); for (let x = n % 2 ? 7 : 0; x < c.width; x += 14) { g.fillStyle = hash(x + y * 77, seed) > 0.5 ? "rgba(255,255,255,.07)" : "rgba(0,0,0,.1)"; g.fillRect(x, y, 13, 8); } }
    else { g.strokeStyle = "rgba(0,0,0,.18)"; g.lineWidth = 2; for (let x = T; x < c.width; x += T * 1.5) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, c.height); g.stroke(); } g.strokeStyle = "rgba(255,255,255,.3)"; g.lineWidth = 5; g.strokeRect(5, 5, c.width - 10, c.height - 10); }
    for (let k = 0; k < 12; k++) { g.fillStyle = k % 2 ? "rgba(40,28,18,.16)" : "rgba(214,190,146,.15)"; g.beginPath(); g.ellipse(r(k) * c.width, r(k + 20) * c.height, 8 + r(k + 40) * 26, 5 + r(k + 60) * 14, r(k + 80) * 3, 0, 7); g.fill(); }
    // Old roofs have holes in them, with a few beams left across.
    if (broken) for (let n = 0; n < 4; n++) { const x = (0.16 + r(n + 100) * 0.68) * c.width, y = (0.16 + r(n + 110) * 0.68) * c.height, s = 13 + r(n + 120) * 17, edge = (k) => { g.beginPath(); for (let j = 0; j < 9; j++) { const a = (j / 9) * 6.28, d = s * k * (0.7 + hash(seed + j, n) * 0.6); g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8); } g.closePath(); g.fill(); }; g.fillStyle = "rgba(35,26,18,.6)"; edge(1.22); g.globalCompositeOperation = "destination-out"; g.fillStyle = "#000"; edge(1); g.globalCompositeOperation = "source-over"; g.fillStyle = "#4b3826"; g.fillRect(x - s * 1.2, y - 2, s * 2.4, 4); }
    if (sign) { let px = 46; const font = () => (g.font = `${px}px "Saira Stencil One", Impact, sans-serif`); font(); while (g.measureText(sign).width > c.width - 40) { px--; font(); } g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "rgba(0,0,0,.35)"; g.fillText(sign, c.width / 2 + 2, c.height / 2 + 5); g.fillStyle = "#e6d9b8"; g.fillText(sign, c.width / 2, c.height / 2 + 2); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }
  roof(k, w, h, color, seed, doors, at) {
    const group = new THREE.Group(), mats = [], sw = w * T + 8, sh = h * T + 8, { sign, flat } = PLACES[k];
    const mat = (o) => { const m = opens(new THREE.MeshStandardMaterial({ roughness: 0.9, transparent: true, ...o })); mats.push(m); return m; };
    const add = (geo, m, x, y, z, rx = 0) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.rotation.x = rx; q.castShadow = q.receiveShadow = true; group.add(q); return q; };
    const edge = mat({ color: new THREE.Color(color).multiplyScalar(0.62) });
    if (sign || flat) {
      const top = mat({ color: "#a8a8a8", map: this.skin(w, h, color, seed, sign, false, flat) }); // toned down, or the sun makes the sign glow
      add(new THREE.BoxGeometry(sw, 6, sh), [edge, edge, top, edge, edge, edge], 0, 3, 0);
      if (sign) { const metal = mat({ color: "#9aa5a8", roughness: 0.5 });
      add(new THREE.BoxGeometry(22, 12, 18), metal, (hash(seed, 3) > 0.5 ? 1 : -1) * (sw / 2 - 26), 12, -sh / 2 + 22); add(new THREE.CylinderGeometry(4, 4, 14, 10), metal, 0, 12, -sh / 2 + 16); }
    } else {
      const rise = 24, run = sh / 2, slope = Math.hypot(rise, run), a = Math.atan2(rise, run), top = mat({ color: "#c4c4c4", map: this.skin(w, h / 2, color, seed, null, true) });
      for (const s of [1, -1]) add(new THREE.BoxGeometry(sw, 3, slope + 3), [edge, edge, top, edge, edge, edge], 0, rise / 2 + 1, (s * run) / 2, s * a);
      const gable = new THREE.BufferGeometry(), p = [], x = sw / 2 - 5; for (const s of [1, -1]) { const q = [[s * x, 0, run - 4], [s * x, 0, -run + 4], [s * x, rise - 1, 0]]; p.push(...(s > 0 ? q : q.reverse()).flat()); }
      gable.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); gable.computeVertexNormals(); add(gable, edge, 0, 0, 0);
      add(new THREE.BoxGeometry(14, 26, 14), mat({ color: "#8a5444" }), sw * 0.27, 22, -run * 0.45);
    }
    // A striped awning over each door, so you can tell from any side where to walk in.
    if (doors) {
      const [px, dy, dx, py] = doors, light = mat({ color: "#93876e" }), dark = mat({ color: "#7d2c20" }), cx = -(w * T) / 2, cz = -(h * T) / 2;
      const awning = (x, z, ry) => { const a = new THREE.Group(); a.position.set(x, -7, z); a.rotation.y = ry; for (let n = 0; n < 6; n++) { const q = new THREE.Mesh(new THREE.BoxGeometry(11.4, 2, 26), n % 2 ? light : dark); q.position.set((n - 2.5) * 11.4, 0, 10); q.rotation.x = 0.42; q.castShadow = q.receiveShadow = true; a.add(q); } group.add(a); };
      awning(cx + (px + 1) * T, dy ? -cz : cz, dy ? 0 : Math.PI); awning(dx ? -cx : cx, cz + (py + 1) * T, dx ? H : -H);
    }
    group.position.copy(at); this.level.add(group);
    return { group, mats };
  }
  frame(v, me, dt, calm) {
    const list = []; this.inside = false;
    for (const r of this.roofs) {
      const { x0, y0, w, h } = r; r.open = 0;
      let left = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const t = v.terr[0][(y0 + y) * W + x0 + x]; if (t === 12 || t === 11) left++; }
      const to = left < r.walls / 2 ? 0 : 1;
      r.fade += (to - r.fade) * (calm ? 1 : Math.min(1, dt * 4)); if (Math.abs(to - r.fade) < 0.02) r.fade = to;
      r.group.visible = r.fade > 0;
      if (r.shown !== r.fade) { r.shown = r.fade; for (const m of r.mats) { m.opacity = r.fade; m.depthWrite = r.fade > 0.6; } r.group.traverse((q) => { if (q.isMesh) q.castShadow = r.fade > 0.5; }); }
      if (!to) continue;
      // It opens as you step through the door, and for anybody standing right behind the building.
      const look = (o, size) => {
        if (o.l) return 0;
        const deep = Math.min(o.rx - x0 * T, (x0 + w) * T - o.rx, o.ry - (y0 - 1) * T, (y0 + h) * T - o.ry), k = Math.max(0, Math.min(1, deep / (T * 0.7)));
        if (k) list.push([o === me ? 0 : 1, o.rx, o.ry, size * k]);
        return k;
      };
      if (me) { r.open = look(me, SEE); if (r.open && me.ry > y0 * T) this.inside = true; }
      for (const p of v.players.values()) if (p !== me) look(p, PEEK);
      for (const e of v.robots.values()) look(e, Math.max(PEEK, e.r * 1.8));
    }
    // You first, then whoever is nearest to you.
    const near = (q) => (me ? Math.hypot(q[1] - me.rx, q[2] - me.ry) : 0); list.sort((a, b) => a[0] - b[0] || near(a) - near(b));
    holes.value.forEach((o, i) => (list[i] ? o.set(list[i][1], list[i][2], list[i][3]) : o.set(0, 0, 0)));
  }
  // Floors, and a strip of worn paving round each building.
  paint(g, places) {
    for (const [k, x0, y0, w, h] of places) {
      const x = x0 * T, y = y0 * T, wide = w * T, tall = h * T;
      g.fillStyle = "rgba(150,143,128,.55)"; g.beginPath(); g.roundRect(x - 13, y - 13, wide + 26, tall + 26, 9); g.fill();
      const wood = k === "house" || k === "tools" || k === "ruin", [a, b] = wood ? ["#8a6540", "#7c5936"] : k === "garage" || k === "gas" ? ["#77736b", "#6f6b63"] : k === "diner" ? ["#d8cfbb", "#a4493d"] : ["#b9b8ab", "#a3a498"];
      for (let ty = 0; ty < h * 2; ty++) for (let tx = 0; tx < w * 2; tx++) { g.fillStyle = (wood ? ty : tx + ty) % 2 ? a : b; g.fillRect(x + (tx * T) / 2, y + (ty * T) / 2, T / 2, T / 2); }
      for (let n = 0; n < 14; n++) { const s = y0 * W + x0 + n * 31; g.fillStyle = n % 3 ? "rgba(48,36,24,.2)" : "rgba(170,146,104,.45)"; g.beginPath(); g.ellipse(x + hash(s, 1) * wide, y + hash(s, 2) * tall, 5 + hash(s, 3) * 17, 4 + hash(s, 4) * 10, s, 0, 7); g.fill(); }
    }
  }
}
