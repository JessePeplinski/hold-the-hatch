import { report, watch } from "./report.js"; // first, so it hears errors from everything below
import { MAPS, WIN_WAVE, W, T, MID, SIZE, ROLES, SKILLS, SKILL, KIT_REACH, KIT_AREA, ROLE_IDS, BUILD, SOLAR, NEXT, rootOf, worth, isWall, UPGRADES, EVENTS, CALLOUTS, PINGS, CHAT_MAX, AMMO, FOOD, BOT_KINDS, bossesFor, bossName, priceOf, DIRS, PLAYER_R, PLAYER_SPEED, REACH, TERR, MAX_PLAYERS, SCORES, WEAPONS, GUNS, GEAR, NADE, ANIMALS, MEAT_MAX, JUMP, BOTS, LOOK, LOOK_KEYS, cleanLook, randomLook } from "../defs.js";
import { World } from "../sim.js";
import { suggest, shortlist, topTask, DUTY } from "../tasks.js";
import { slide, onTop, outward } from "../grid.js";
import { View } from "./view.js";
import { Renderer, Stage, icon } from "./render.js";
import { PLACES, SUPPLIES } from "../town.js";
import { CARDS, CARD_TIME, NAMES, stepsFor, help } from "./guide.js";
import * as records from "./records.js";
import { drawCard, headline } from "./card.js";
import { play, wake, setMuted, isMuted } from "./audio.js";
import { expect } from "./reload.js";
import { sight, leash, SLOW } from "./sight.js";

// Where the game is served from: "/" on its own domain, "/hold-the-hatch/" on games.peptech.dev.
const BASE = new URL("./", import.meta.url).pathname;
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const show = (id, on) => { $(id).hidden = !on; };
const setText = (n, s) => { if (n.textContent !== s) n.textContent = s; };

const canvasEl = $("view");
let R;
try { R = new Renderer(canvasEl, $("over")); }
catch (e) { $("err").textContent = "This game needs WebGL, which this browser has turned off. Try another browser or turn on hardware acceleration."; $("enter").disabled = true; throw e; }
canvasEl.addEventListener("webglcontextlost", () => report("graphics", "The graphics context was lost"));
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const isTouch = matchMedia("(pointer: coarse)").matches;
document.body.classList.toggle("touch", isTouch);

let V = new View(); // what is on screen: the live game, or the title-screen demo
let crew = new Map();
let room = null, ws = null, code = null, screen = "home";
let role = ROLES[store.get("hatch-role")] ? store.get("hatch-role") : ROLE_IDS[Math.floor(Math.random() * ROLE_IDS.length)];
let look = null;
try { look = cleanLook(JSON.parse(store.get("hatch-look"))); } catch {}
if (!look) { look = randomLook(); store.set("hatch-look", JSON.stringify(look)); }
let token = null;
try { token = sessionStorage.getItem("hatch-token"); } catch {}
if (!token) { token = crypto.randomUUID(); try { sessionStorage.setItem("hatch-token", token); } catch {} }
const send = (...m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
const me = () => V.players.get(room?.you);
const playing = () => screen === "play";
watch(() => ({ screen, ...(demo ? {} : { map: V.map, wave: V.wave, layer: me()?.l }) }), () => code);

// ---------- title screen demo: the real game, played by helper bots ----------
let demo = null;
function startDemo() {
  demo = new World(Math.floor(Math.random() * 1e6));
  const names = ["Rusty", "Dot", "Gizmo", "Pickles", "Hank", "Olive", "Mabel", "Fuse", "Duke", "Moss"];
  names.forEach((n, i) => demo.addPlayer("d" + i, n, ROLE_IDS[i % ROLE_IDS.length], true));
  demo.begin();
  for (let k = 0; k < 3000; k++) demo.step(0.05);
  demo.timer = Math.min(demo.timer, 12);
  demo.wave = 2;
  V = new View();
  demo.names = new Map([...demo.players.values()].map((p) => [p.id, p]));
  demo.delta();
  V.full(demo.full());
  demo.clock = 0; demo.beat = 0;
}
function runDemo(dt) {
  demo.clock += Math.min(dt, 0.1);
  while (demo.clock > 0.05) {
    demo.clock -= 0.05;
    demo.step(0.05);
    if (++demo.beat % 2 === 0) { const d = demo.delta(); V.delta(d, demo.names); for (const f of d.F || []) R.effect(f, V, null); }
    if (demo.phase === "over" || demo.phase === "won") return startDemo();
  }
}

// ---------- connection ----------
let tour = null, steps = null; // the overview in the lobby, and the first steps in the game
let retry = 0, retryTimer = 0, dead = false, seated = false;
const busy = (on) => { for (const id of ["enter", "joinCode"]) $(id).disabled = on; };
async function host() {
  busy(true); $("err").textContent = "";
  try {
    const r = await fetch(BASE + "api/room", { method: "POST" });
    const j = await r.json();
    if (!j.code) throw new Error(j.error);
    connect(j.code);
  } catch { $("err").textContent = "Couldn't open a shelter. Check your connection and try again."; busy(false); }
}
function connect(c) {
  wake();
  busy(true); $("err").textContent = "";
  code = c; dead = seated = false; $("chatLog").replaceChildren();
  history.replaceState(null, "", BASE + c);
  open();
}
function open() {
  clearTimeout(retryTimer);
  const sock = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${BASE}api/room/${code}`);
  ws = sock;
  sock.onopen = () => { retry = 0; show("lost", false); sock.send(JSON.stringify(["hi", token, $("name").value, role, look, seated ? 0 : 1])); if (tour) send("tour", 1); };
  sock.onmessage = (e) => { if (ws === sock) receive(JSON.parse(e.data)); };
  sock.onclose = () => {
    if (ws !== sock || dead) return;
    if (!room && retry > 2) return leave("Couldn't reach that shelter. Try again in a moment.");
    if (retry > 14) { report("lost", "Gave up reconnecting"); return leave("Lost the connection to that shelter."); }
    show("lost", !!room);
    retryTimer = setTimeout(open, Math.min(5000, 400 * 1.6 ** retry++));
  };
}
function leave(why) {
  dead = true; ws?.close(); ws = null; room = null;
  show("lost", false); closeDialogs(); endTour(false); steps = null;
  history.replaceState(null, "", BASE);
  invited = null;
  startDemo(); go("home");
  $("err").textContent = why || "";
}
function receive(m) {
  if (m.k === "err") { if (m.fatal) leave(m.text); return; }
  if (m.k === "room") {
    room = m;
    crew = new Map(m.crew.map((c) => [c.id, c]));
    const mine = crew.get(m.you);
    if (mine) { seated = true; role = mine.role; store.set("hatch-role", role); }
    if (mine && !$("name").value) $("name").placeholder = mine.name;
    if ((m.state === "lobby" || m.setup) && screen !== "lobby") { joining = false; if (!demo) startDemo(); steps = null; go("lobby"); if (!store.get("hatch-toured")) startTour(); }
    drawRoom();
  } else if (m.k === "full") {
    endTour(false); // the game has started, so the first steps take it from here
    demo = null; seated = true;
    V = new View();
    R.clear();
    V.full(m);
    warp = -1; pick(null); feedSeen = "";
    $("feed").replaceChildren(); showBoard(false);
    go("play");
    if (!m.over && !steps && !store.get("hatch-stepped")) startSteps();
    if (m.over) finish(m.over);
    else if (V.won) banner("Endless mode", `You made it to dawn. Now see how far past wave ${WIN_WAVE} you get`, false, 400);
    else if (!V.wave) banner(MAPS[V.map].name, `${MAPS[V.map].text} Hold through wave ${WIN_WAVE} to win`, false, 400);
  } else if (m.k === "d" && V.live && !demo) {
    const phase = V.phase, event = V.event;
    V.delta(m, crew);
    for (const f of m.F || []) { R.effect(f, V, room?.you); sound(f); }
    for (const n of m.N || []) feed(n);
    if (V.phase !== phase) phaseChanged(phase, event);
  } else if (m.k === "chat") heard(m);
  else if (m.k === "ping") pinged(m);
  else if (m.k === "over") finish(m);
}

// What each gun sounds like, and how hard firing it shakes your view.
const GUNSHOT = { rifle: ["shot", 1.6], shotgun: ["shotgun", 5], smg: ["smg", 1.2], sniper: ["sniper", 5], flamer: ["flame", 1], rocket: ["rocket", 6], pistol: ["pistol", 1.4], fists: ["swing", 1.4], revolver: ["revolver", 3.2], nailer: ["nail", 0.9], lmg: ["lmg", 1.7], launcher: ["thump", 3], arc: ["arc", 1.4] };
function sound([k, l, x, y, a, b, c]) {
  const m = me(), near = (px, py) => (m && l === R.cam.l ? Math.max(0, 1 - Math.hypot(px - R.cam.x, py - R.cam.y) / 720) : 0);
  if (k === "s") { if (c !== room?.you) play(GUNSHOT[GUNS[arguments[0][8]]]?.[0] || "shot", near(x, y) * 0.5); }
  else if (k === "fl") { if (b !== room?.you) play("flame", near(x, y) * 0.6); }
  else if (k === "sw") { if (b !== room?.you) play("swing", near(x, y) * 0.6); }
  else if (k === "rk") play(GUNSHOT[GUNS[arguments[0][8]]]?.[0] || "rocket", near(x, y));
  else if (k === "az") { if (b !== room?.you) play("arc", near(x, y) * 0.6); }
  else if (k === "nade" || k === "jump" || k === "toss") play(k === "toss" ? "nade" : k, near(x, y) * 0.7);
  else if (k === "skill") { play("skill", a === room?.you ? 1 : near(x, y) * 0.7); if (b === "cook" && near(x, y) > 0.2) play("bell"); }
  else if (k === "shake") play("dig", near(x, y));
  else if (k === "lob") play("lob", near(x, y));
  else if (k === "bul") play("orb", near(x, y) * 0.7);
  else if (k === "tink" || k === "cook" || k === "loot") play(k, near(x, y));
  else if (k === "burst") play("boom", near(x, y) * 0.6);
  else if (k === "roar") { play("roar", 0.9); if (b) { setTimeout(() => play("roar", 1), 450); banner(bossName(BOT_KINDS[a], true), "Keep moving, get out of the red rings and shoot it together", true); } }
  else if (k === "t") play("turret", near(x, y));
  else if (k === "z") play("zap", near(x[0], x[1]));
  else if (k === "g") play("spit", near(x, y));
  else if (k === "x") play("boom", near(x, y) * Math.min(1, a / 60));
  else if (k === "die") play("die", near(x, y));
  else if (k === "hit") play("clank", near(x, y));
  else if (k === "dig") play("dig", near(x, y));
  else if (k === "put" || k === "done" || k === "hatch") play(k, near(x, y));
  else if (k === "+") play("coin", near(x, y));
  else if (k === "ow" && a === room?.you) { play("hurt"); if (!calm) R.shake = Math.min(9, R.shake + 4); }
  else if (k === "no" && l === room?.you) { play("no"); flashTip(x); }
  else if (k === "say") play("say");
  else if (k === "siren" || k === "clear" || k === "over") play(k);
  else if (k === "breach") play("boom", 0.7);
  else if (k === "up") play("done");
}

// ---------- screens ----------
function go(name) {
  screen = name;
  document.body.classList.toggle("playing", name === "play");
  document.body.classList.toggle("in-lobby", name === "lobby"); // hides the demo crew's names behind the real one
  stage?.cast.clear();
  show("home", name === "home"); show("lobby", name === "lobby"); show("hud", name === "play"); show("end", false);
  if (name !== "play") show("vote", false); else $("name").blur();
  if (name === "home") drawHome();
  if (name === "lobby" && !$("name").value && !isTouch) $("name").focus({ preventScroll: true });
}
// Everybody who will be in the game, you first, then the other people, then the helper bots that will fill in.
function lobbyCrew() {
  // Setting up to join, or waiting for a seat, you aren't in the crew yet. You still get to see yourself with them.
  const you = room.you ?? "me", crew = room.you ? room.crew.map((c) => (c.id === you ? { ...c, look } : c)) : [{ id: you, name: $("name").value.trim() || "You", role, look }, ...room.crew];
  return crew.sort((a, b) => (b.id === you) - (a.id === you)).concat((room.helpers || []).map((h) => ({ ...h, id: "helper " + h.name, bot: true })));
}
// You stand in the middle, then the other people, then the helper bots that will fill in. This is the lobby's only
// crew list, so it also says what job everybody has, who is host and lets the host kick people.
function drawLineup(now, dt) {
  const you = room.you ?? "me", list = lobbyCrew(), spots = stage.lineup(list, now, dt), box = $("lineNames");
  while (box.children.length < spots.length) box.append(el("li", {}, el("b"), el("i"), el("small"), el("button", { type: "button", textContent: "Kick" })));
  while (box.children.length > spots.length) box.lastChild.remove();
  // On a small phone with a big crew there is no room for the helper bots' names.
  const tight = stage.gap < 40, alone = tight && list.filter((p) => !p.bot).length === 1, hosting = !!room.you && room.host === room.you; box.classList.toggle("small", stage.gap < 72);
  spots.forEach((s, i) => {
    const n = box.children[i], p = list[i], mine = p.id === you, [name, job, tag, kick] = n.children, note = p.away ? "away" : p.tour && !mine ? "learning" : p.id === room.host ? "host" : "";
    setText(name, p.name); setText(job, ROLES[p.role].name); if (n.dataset.role !== p.role) { n.dataset.role = p.role; job.style.color = ROLES[p.role].color; } setText(tag, note); tag.hidden = !note; n.className = mine ? "mine" : p.bot ? "bot" : ""; n.hidden = tight && !!p.bot;
    kick.hidden = !hosting || mine || !!p.bot; if (n.dataset.id !== p.id) n.dataset.id = p.id; if (!kick.hidden && kick.title !== `Kick ${p.name}`) kick.title = kick.ariaLabel = `Kick ${p.name}`;
    n.style.maxWidth = `${alone ? 120 : stage.gap - 4}px`; n.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translate(-50%, ${s.back ? "-100%" : "0"})`;
  });
}
$("lineNames").onclick = (e) => { if (e.target.tagName === "BUTTON") send("kick", e.target.parentNode.dataset.id); };
function closeDialogs() { for (const d of document.querySelectorAll("dialog[open]")) d.close(); }
// What a job is best at on each layer, as two lines.
const strengths = (id) => [["Up top", ROLES[id].up], ["Down below", ROLES[id].down]].map(([where, what]) => el("span", {}, el("em", { textContent: `${where}: ` }), what));
const strengthLine = (id) => `Up top: ${ROLES[id].up}. Down below: ${ROLES[id].down}.`;
function roleButtons(box) {
  const button = (id) => {
    const b = el("button", { type: "button" }, el("i"), el("b", { textContent: ROLES[id].name }), ...strengths(id), el("span", {}, el("em", { textContent: `${SKILLS[id].name}: ` }), SKILLS[id].text));
    b.style.setProperty("--c", ROLES[id].color); b.dataset.role = id;
    b.onclick = () => { wake(); play("ui"); role = id; send("role", id); store.set("hatch-role", id); markRoles(); };
    return b;
  };
  box.replaceChildren(...ROLE_IDS.map(button));
}
const skillLine = (id) => `${isTouch ? "Ability" : "Q"}: ${SKILLS[id].name}. ${SKILLS[id].text}.`;
function markRoles() { for (const b of document.querySelectorAll("[data-role]")) b.setAttribute("aria-pressed", b.dataset.role === role); if ($("perk").dataset.for !== role) { $("perk").dataset.for = role; $("perk").replaceChildren(...strengths(role)); } setText($("perkSkill"), skillLine(role)); countJobs(); }
// Each job tile says how many of the crew have it, helper bots too, so people can spread out.
function countJobs() {
  if (!room) return;
  const n = {}; for (const p of lobbyCrew()) n[p.role] = (n[p.role] || 0) + 1;
  for (const b of [...$("jobTiles").children, ...$("boardJobs").children]) { const c = n[b.dataset.role] || 0, tag = b.querySelector("u"); setText(tag, String(c)); tag.classList.toggle("none", !c); b.ariaLabel = `${ROLES[b.dataset.role].name}, ${c} in the crew`; }
}
roleButtons($("playRoles"));
// The same choice again in the Tab menu, small enough to sit above the scores.
$("boardJobs").append(...ROLE_IDS.map((id) => {
  const b = el("button", { type: "button", title: strengthLine(id) }, el("i"), el("b", { textContent: ROLES[id].name }), el("u", { textContent: "0" }));
  b.style.setProperty("--c", ROLES[id].color); b.dataset.role = id;
  b.onclick = () => { wake(); play("ui"); role = id; send("role", id); store.set("hatch-role", id); markRoles(); b.blur(); };
  return b;
}));
// The server keeps everybody's job fixed during a wave, so the buttons say so instead of doing nothing.
function lockJobs() {
  const wave = V.phase === "wave";
  for (const b of [...$("boardJobs").children, ...$("playRoles").querySelectorAll("button")]) if (b.disabled !== wave) b.disabled = wave;
  setText($("crewNote"), wave ? "You can switch jobs when this wave is over." : "You can switch jobs between waves.");
  setText($("boardNote"), wave ? `You are the ${ROLES[role].name}. You can switch when this wave is over.` : `${ROLES[role].name}. ${strengthLine(role)} ${skillLine(role)}`);
}

// ---------- the crew, and your survivor, in the lobby ----------
let stage = null;
try { stage = new Stage($("stage"), calm); } catch { show("lineup", false); } // the game itself still runs without it
const JOB_PIC = { builder: "hammer", gunner: "rifle", digger: "pick", farmer: "basket", sparky: "wrench", medic: "band", armorer: "ammobox", cook: "pan" };
$("jobTiles").append(...ROLE_IDS.map((id) => {
  const cv = el("canvas", { width: 80, height: 80 }); cv.getContext("2d").drawImage(R.pics[JOB_PIC[id]], 0, 0, 80, 80);
  const b = el("button", { type: "button", title: strengthLine(id) }, cv, el("b", { textContent: ROLES[id].name }), el("u", { textContent: "0" }));
  b.style.setProperty("--c", ROLES[id].color); b.dataset.role = id;
  b.onclick = () => { wake(); play("ui"); role = id; send("role", id); store.set("hatch-role", id); markRoles(); };
  return b;
}));
let lookTimer = 0;
function wear(next, k) {
  wake(); play("ui"); look = next; store.set("hatch-look", JSON.stringify(look)); markLook();
  clearTimeout(lookTimer); lookTimer = setTimeout(() => send("look", look), 150); // flicking through hats sends only the last one
  stage?.show(room?.you ?? "me", k);
}
const LOOK_NAME = { hat: "Hat", face: "Face", pack: "Pack", color: "Color", skin: "Skin", hair: "Hair" };
$("lookRows").append(...LOOK_KEYS.map((k, i) => {
  const set = (n) => wear(look.with(i, (n + LOOK[k].length) % LOOK[k].length), k);
  const row = el("div", { className: "lookRow" }, el("span", { textContent: LOOK_NAME[k] }));
  row.setAttribute("role", "group"); row.setAttribute("aria-label", LOOK_NAME[k]); row.dataset.look = k;
  if (LOOK[k][0][0][0] === "#") row.append(el("div", { className: "swatches" }, ...LOOK[k].map(([c, name], n) => { const b = el("button", { type: "button", title: name, ariaLabel: name, onclick: () => set(n) }); b.style.setProperty("--c", c); return b; })));
  else {
    const out = el("output", {});
    row.append(el("div", { className: "stepper" }, el("button", { type: "button", textContent: "‹", ariaLabel: `Previous ${LOOK_NAME[k].toLowerCase()}`, onclick: () => set(look[i] - 1) }), out, el("button", { type: "button", textContent: "›", ariaLabel: `Next ${LOOK_NAME[k].toLowerCase()}`, onclick: () => set(look[i] + 1) })));
  }
  return row;
}));
function markLook() {
  LOOK_KEYS.forEach((k, i) => {
    const row = $("lookRows").children[i], out = row.querySelector("output");
    if (out) out.textContent = LOOK[k][look[i]][1];
    else row.querySelectorAll("button").forEach((b, n) => b.setAttribute("aria-pressed", n === look[i]));
  });
}
$("shuffle").onclick = () => wear(randomLook());
markLook(); markRoles();
const inviteUrl = () => `${location.origin}${BASE}${code}`;
function crewItems(kick) {
  const list = room.crew.map((c) => {
    const li = el("li", {}, el("i"), el("b", { textContent: c.name }));
    li.style.setProperty("--c", ROLES[c.role].color);
    const tag = c.id === room.host ? "host" : c.bot ? "bot" : c.away ? "away" : c.id === room.you ? "you" : "";
    if (tag) li.append(el("small", { textContent: tag }));
    if (kick && room.host === room.you && c.id !== room.you && !c.bot) li.append(el("button", { type: "button", textContent: "Kick", onclick: () => send("kick", c.id), ariaLabel: `Kick ${c.name}` }));
    return li;
  });
  return list;
}
// Every slot in the shelter: the people, the helper bots filling in, and what is still open.
function drawSlots() {
  const all = room.crew.concat(room.helpers || []), people = room.crew.filter((c) => !c.bot).length, bots = Math.min(all.length, MAX_PLAYERS) - people, open = MAX_PLAYERS - people - bots;
  setText($("slotHead"), `${MAX_PLAYERS} crew slots`); setText($("crewHead"), `Crew, ${people + bots} of ${MAX_PLAYERS} slots filled`);
  const pips = $("pips"); while (pips.children.length < MAX_PLAYERS) pips.append(el("i"));
  [...pips.children].forEach((p, i) => (p.className = i < people ? "person" : i < people + bots ? "bot" : ""));
  setText($("nPeople"), `${people} ${people === 1 ? "player" : "players"}`); setText($("nBots"), `${bots} helper ${bots === 1 ? "bot" : "bots"}`); setText($("nOpen"), `${open} open`);
}
function drawRoom() {
  drawSlots();
  const hosting = !!room.you && room.host === room.you;
  setText($("bigCode"), room.code);
  setText($("link"), inviteUrl().replace(/^https?:\/\//, ""));
  setText($("queue"), `${room.watchers} waiting for a seat`); show("queue", room.watchers > 0); show("crewCol", !room.setup || room.watchers > 0);
  $("lobby").classList.toggle("guest", !hosting);
  $("crew2").replaceChildren(...crewItems(true));
  setText($("target"), String(room.target));
  show("start", hosting); show("waiting", !hosting); show("less", hosting); show("more", hosting); show("jump", !!room.setup); show("helpers", !room.setup);
  const won = room.state === "won";
  show("again", hosting); show("more10", hosting && won); show("endWait", !hosting); $("again").classList.toggle("go", !won);
  setText($("endWait"), won ? "Waiting for the host to keep going or start a new shelter." : "Waiting for the host to start another round.");
  $("mapPick").value = room.map; $("mapPick").disabled = !hosting; setText($("mapNote"), MAPS[room.map]?.text || "A different one each game.");
  const people = Math.max(1, room.crew.filter((c) => !c.bot).length), { best, wins } = records.load(store), size = records.sizeOf(people), top = best[size];
  setText($("best"), `${top ? `Your best ${records.SIZES[size - 1][1]}: held ${records.waves(top.held)}` : ""}${top && wins ? ". " : ""}${wins ? `Made it to dawn ${wins === 1 ? "once" : `${wins} times`}` : ""}`);
  setText($("waiting"), room.setup ? (room.state === "over" ? "That round just ended. Jump in for the next one." : "The game has started. Get set, then jump in.") : room.you ? "Waiting for the host to start." : "The shelter is full. You'll get the next free seat.");
  for (const id of ["invite2", "invite3"]) setText($(id), `Join at ${inviteUrl().replace(/^https?:\/\//, "")}`);
  markRoles();
}
async function copy(btn, text) {
  let ok = true;
  try { await navigator.clipboard.writeText(text); } catch { ok = false; }
  const old = btn.dataset.label ||= btn.textContent;
  btn.textContent = ok ? "Copied" : "Copy failed, select it above";
  setTimeout(() => (btn.textContent = old), 1600);
}
$("copyChat").onclick = (e) => copy(e.currentTarget, `Help me hold the hatch! Jump in, no download: ${inviteUrl()} (code ${code})`);
$("copyLink").onclick = (e) => copy(e.currentTarget, inviteUrl());
$("jump").onclick = () => { wake(); send("in"); };
$("leave").onclick = () => { play("ui"); leave(); };
$("start").onclick = () => { wake(); send("start"); };
$("again").onclick = () => send("again");
$("more10").onclick = () => { wake(); send("more"); };
$("mapPick").append(el("option", { value: "any", textContent: "Surprise me" }), ...Object.entries(MAPS).map(([id, m]) => el("option", { value: id, textContent: m.name })));
$("mapPick").onchange = (e) => { send("map", e.target.value); e.target.blur(); };
// Phones open their share sheet. Computers copy the picture, or save it where the browser can't copy one.
let ended = null; // the result on screen
$("shareCard").onclick = async (e) => {
  const btn = e.currentTarget, link = `${location.origin}${BASE}`, pic = new Promise((done, no) => drawCard(ended, link.replace(/^https?:\/\/|\/$/g, "")).toBlob((b) => (b ? done(b) : no(new Error("no picture"))), "image/png")); // drawn now, while the tap still counts
  const say = (s) => { btn.textContent = s; setTimeout(() => (btn.textContent = "Share result"), 2200); };
  const keep = async () => { const a = el("a", { href: URL.createObjectURL(await pic), download: "hold-the-hatch.png" }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); say("Picture saved"); };
  try {
    if (isTouch && navigator.canShare) {
      const file = new File([await pic], "hold-the-hatch.png", { type: "image/png" });
      if (navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], text: `${headline(ended)}. ${link}` }); } catch (err) { if (err.name !== "AbortError") await keep(); } return; }
    }
    try { await navigator.clipboard.write([new ClipboardItem({ "image/png": pic })]); say("Picture copied, paste it anywhere"); } catch { await keep(); }
  } catch { say("Couldn't make the picture"); }
};
$("less").onclick = () => send("crew", Math.max(0, room.target - 1));
$("more").onclick = () => send("crew", Math.min(MAX_PLAYERS, room.target + 1));
$("name").value = store.get("hatch-name") || "";
let nameTimer = 0;
$("name").oninput = () => { store.set("hatch-name", $("name").value.trim()); clearTimeout(nameTimer); nameTimer = setTimeout(() => send("name", $("name").value), 250); };
$("name").onkeydown = (e) => { if (e.key === "Enter") e.target.blur(); };
let invited = /^([A-Za-z]{4})$/.exec(location.pathname.slice(BASE.length))?.[1].toUpperCase() || null;
let joining = false; // the title screen is asking for a code
function drawHome() {
  busy(false);
  show("enter", !joining); show("joinOpen", !joining && !invited); show("codeRow", joining); show("joinBack", joining); show("ownRoom", !!invited); show("invited", !!invited);
  $("enter").textContent = invited ? "Join game" : "Host game";
  if (invited) $("invited").textContent = `You're invited to shelter ${invited}`;
}
$("join").onsubmit = (e) => {
  e.preventDefault();
  if (!joining) return invited ? connect(invited) : host();
  const c = $("code").value.trim().toUpperCase();
  if (/^[A-Z]{4}$/.test(c)) connect(c); else $("err").textContent = "Codes are four letters.";
};
const askCode = (on) => { wake(); play("ui"); joining = on; $("err").textContent = ""; drawHome(); $(on ? "code" : "joinOpen").focus(); };
$("joinOpen").onclick = () => askCode(true);
$("joinBack").onclick = () => askCode(false);
$("ownRoom").onclick = () => { invited = null; history.replaceState(null, "", BASE); go("home"); };

// ---------- HUD ----------
const stockIcon = (id, draw) => { const c = $(id).querySelector("canvas").getContext("2d"); c.translate(22, 22); draw(c); };
stockIcon("scrap", (c) => { c.fillStyle = "#dd9a5e"; c.beginPath(); for (let k = 0; k < 16; k++) { const a = (k / 16) * 6.283, r = k % 4 < 2 ? 17 : 12.5; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.fill(); c.fillStyle = "#14171f"; c.beginPath(); c.arc(0, 0, 6, 0, 7); c.fill(); });
stockIcon("ammo", (c) => { for (const x of [-11, 0, 11]) { c.fillStyle = "#e0b04a"; c.fillRect(x - 4, -3, 8, 18); c.fillStyle = "#b8862f"; c.fillRect(x - 4, 11, 8, 4); c.fillStyle = "#d0703a"; c.beginPath(); c.moveTo(x - 4, -4); c.quadraticCurveTo(x - 3, -14, x, -17); c.quadraticCurveTo(x + 3, -14, x + 4, -4); c.fill(); } });
stockIcon("food", (c) => { c.fillStyle = "#ff5a3c"; c.beginPath(); c.arc(0, 3, 14, 0, 7); c.fill(); c.fillStyle = "#8fce5a"; for (let k = 0; k < 5; k++) { c.save(); c.translate(0, -8); c.rotate((k - 2) * 0.75); c.beginPath(); c.ellipse(0, -5, 3, 8, 0, 0, 7); c.fill(); c.restore(); } });
stockIcon("power", (c) => icon(c, "gen", 0, 0, 1.25));

let building = null, turned = null; // turned: the way you chose to face it, or null for automatic
const facing = (k, cx, cy) => { if (turned !== null) return turned; if (k !== "gate") return outward(cx - MID, cy - MID); const wall = (i) => isWall(V.structs.get(V.grid[me()?.l || 0][i])?.k), i = cy * W + cx; return wall(i - W) || wall(i + W) ? 1 : 0; };
const bar = $("build");
let barLayer = -1;
const listFor = (l) => Object.keys(BUILD).filter((k) => BUILD[k].cost && !BUILD[k].from && (BUILD[k].on === 2 || BUILD[k].on === 3 || BUILD[k].on === l) && !(l === 0 && BUILD[k].on === 3));
function drawBar(l) {
  barLayer = l;
  const items = [...listFor(l), "x"];
  // The menu takes the place of your gear, so it needs a way back you can see. On a phone the row scrolls, so it goes first there.
  const done = el("button", { type: "button", className: "shut", onclick: () => { toggleBuild(false); play("ui"); } }, el("u", { textContent: "B" }), el("span", { textContent: "Done" }));
  const things = items.map((k, i) => {
    const cv = el("canvas", { width: 72, height: 72 }), c = cv.getContext("2d");
    if (R.pics[k]) c.drawImage(R.pics[k], 0, 0, 72, 72); else { c.translate(36, 36); icon(c, k, 0, 0, 1.9); }
    const d = BUILD[k];
    const b = el("button", { type: "button" }, el("u", { textContent: k === "x" ? "X" : i < 10 ? (i + 1) % 10 : "" }), cv, el("span", { textContent: d?.name || "Dismantle" }), el("em", { textContent: d ? d.cost : "" }));
    b.dataset.k = k;
    b.onclick = () => { pick(building === k ? null : k); play("ui"); };
    if (!isTouch) { b.onmouseenter = b.onfocus = () => { pointed = k; itemTip(k); }; b.onmouseleave = b.onblur = () => { pointed = null; itemTip(building); }; }
    b.setAttribute("aria-describedby", "tip");
    return b;
  });
  bar.replaceChildren(...(isTouch ? [done, ...things] : [...things, done]));
  if (building && !items.includes(building)) pick(null);
  markBar();
}
function markBar() { for (const b of bar.children) { b.setAttribute("aria-pressed", b.dataset.k === building); b.classList.toggle("poor", !!BUILD[b.dataset.k] && V.scrap < BUILD[b.dataset.k].cost); } }
let buildOpen = false, everBuilt = false, pointed = null; // pointed: the menu button under your cursor
const placed = new Set(); // what you have put down before, which no longer needs explaining
function toggleBuild(on = !buildOpen) {
  if (on) stow();
  buildOpen = on; everBuilt ||= on; pointed = null;
  if (on) { show("craft", false); show("shout", false); } else { if (building) pick(null); itemTip(null); }
  show("build", on && !!me()); $("hud").classList.toggle("building", on);
  $("buildBtn").setAttribute("aria-expanded", on); $("buildBtn").setAttribute("aria-pressed", on);
}
function pick(k) { if (k !== building) turned = null; building = k; if (k && !buildOpen) toggleBuild(true); markBar(); show("tTurn", isTouch && !!k && k !== "x"); itemTip(k); }
let tipHold = 0;
function tip(s, card) {
  if (performance.now() < tipHold) return;
  show("tip", !!(s || card)); if (!s && !card) return;
  setText($("tipName"), card?.name || ""); setText($("tipText"), s); setText($("tipWarn"), card?.warn || "");
  $("tipFacts").replaceChildren(...(card?.facts || []).map((t) => el("span", { textContent: t }))); $("tip").classList.toggle("card", !!card); $("tip").classList.toggle("brief", !!card && !s);
  // Sit right above the build menu, however many rows it takes.
  $("tip").style.bottom = !isTouch && buildOpen ? `${innerHeight - bar.getBoundingClientRect().top + 10}px` : "";
}
// What a thing in the build menu is for. You get all of it while you point at its button and until you have placed your first,
// and after that one short line, which leaves the ground clear.
let tipOf = null;
function itemTip(k) {
  tipOf = k;
  if (!k) return tip(null);
  const full = pointed === k || (k === building && !placed.has(k));
  if (k === "x") return tip(!full ? "" : isTouch ? "Tap a structure to take it down for half its scrap back." : "Click a structure to take it down for half its scrap back, or hold on a rock to break it up.", { name: "Dismantle", facts: full ? [] : ["Half the scrap back"] });
  const d = BUILD[k], short = d.cost - V.scrap, words = (s) => (isTouch ? s.replace("Hold E", "Hold Work").replace("hold E", "hold Work") : s);
  const facts = [`${d.cost} scrap`, ...(k === "gen" ? ["Makes 8 power"] : k === "solar" ? [`Makes ${SOLAR.make} power`, `A full battery lasts ${SOLAR.last}s`] : d.power ? [`Uses ${d.power} power`] : []), ...(d.gun ? [`${Math.round(d.gun.dmg / d.gun.every)} damage a second`] : d.zap ? [`${Math.round(d.zap.dmg / d.zap.every)} damage a second to ${d.zap.hits} robots`] : d.post ? [`Reach +${Math.round((d.post.reach - 1) * 100)}%`, `Damage +${Math.round((d.post.dmg - 1) * 100)}%`, `You take ${Math.round((1 - d.post.hurt) * 100)}% less`] : []), ...(full || isWall(k) ? [`${d.hp} health`] : []), ...(!full ? [] : [...(!d.from && NEXT[k] ? [`Upgrades cost ${BUILD[NEXT[k]].cost}, then ${BUILD[NEXT[NEXT[k]]].cost}`] : []), ["Surface only", "Underground only", "Surface or underground", "Joins both levels"][d.on]])];
  const warn = short > 0 ? `You need ${short} more scrap.` : d.power && !d.from && V.demand + d.power > V.supply ? "Not enough power. Build a generator underground or a solar panel up here, or this stays off." : "";
  tip(!full ? "" : words(d.tip) + (k !== building ? "" : isTouch ? " Tap the map to place it." : " Click to place it, R to turn it."), { name: d.name, facts, warn });
}
function flashTip(s) { tipHold = 0; tip(s); tipHold = performance.now() + 1400; setTimeout(() => { tipHold = 0; itemTip(building); }, 1450); }

let feedSeen = "";
let voting = false, later = []; // messages wait while the vote is open, then the last few show
function feed(s) {
  if (voting) { later = [...later.filter((o) => o.s !== s), { s, v: V }].slice(-3); return; }
  if (s === feedSeen) return;
  feedSeen = s;
  const li = el("li", { textContent: s });
  $("feed").append(li);
  setTimeout(() => li.remove(), 9000);
  while ($("feed").children.length > 5) $("feed").firstChild.remove();
}
// The first time you walk into a building, it says what it is good for.
function arrive(m) {
  if (!m || m.l) return;
  const cx = Math.floor(body.x / T), cy = Math.floor(body.y / T), n = V.places.findIndex(([, x, y, w, h]) => cx >= x && cy >= y && cx < x + w && cy < y + h), seen = (V.visited ||= new Set());
  if (n < 0 || seen.has(n)) return;
  seen.add(n); const d = PLACES[V.places[n][0]]; feed(`${d.name}. Search it for ${d.find}`);
}
let bannerTimer = 0, bannerWait = 0;
// `wait`: ms to hold back while a new game fills in the panels it has to stay clear of.
function banner(title, text, bad, wait = 0) {
  const b = $("banner");
  clearTimeout(bannerTimer); clearTimeout(bannerWait);
  b.hidden = true;
  bannerWait = setTimeout(() => {
    b.className = bad ? "bad" : "";
    b.firstChild.textContent = title; b.lastChild.textContent = text;
    if (playing()) hud(); // so the vote and the rest are up to date
    sizeClock(); b.hidden = false; placeBanner();
    bannerTimer = setTimeout(() => (b.hidden = true), 3600);
  }, wait);
}
// Puts the banner in the clear spot nearest its usual place, off every panel, button and you. On a narrow phone that can be
// beside the panels on the left. The words shrink if nothing else fits, then lose their
// second line. The faint thumbsticks count for little, because touches go through the words.
function placeBanner() {
  const b = $("banner"), vw = innerWidth, vh = innerHeight, home = $("clock").getBoundingClientRect().bottom + 8;
  const taken = [...document.querySelectorAll("#hud > :not(#banner, #touch, #corner, #feed, #chat, #jobs, #wheel, #raidGlow), #corner > *, #feed > *, #chatLog > *, #chatForm, #jobs > *, #touch > *")]
    .map((n) => { const r = n.getBoundingClientRect(), trim = n.matches("#touch button") ? r.width * 0.14 : 0; return { left: r.left + trim, right: r.right - trim, top: r.top + trim, bottom: r.bottom - trim, cost: n.classList.contains("stick") ? 0.05 : 1 }; }) // the corners of a round button are empty
    .filter((r) => r.right > r.left && r.bottom > r.top);
  if (me()) { const [x, y] = R.screen(body.x, body.y, 10); taken.push({ left: x - 26, right: x + 26, top: y - 36, bottom: y + 40, cost: 0.5 }); }
  const side = Math.max(0, ...taken.filter((r) => r.left < 20 && r.right < vw * 0.5 && r.top < vh * 0.6).map((r) => r.right));
  const size = (c) => { b.classList.remove("small", "bare"); if (c) b.classList.add(...c.split(" ")); };
  let best = null;
  for (const [small, from] of [["", 0], ["", side], ["small", 0], ["small", side], ["small bare", 0]]) {
    size(small);
    b.style.maxWidth = `${Math.min(760, vw - from - 16)}px`;
    const w = b.offsetWidth, h = b.offsetHeight, x = from + (vw - from - w) / 2;
    const lines = [...b.children].map((n) => ({ left: x + n.offsetLeft - 3, right: x + n.offsetLeft + n.offsetWidth + 3, top: n.offsetTop - 3, bottom: n.offsetTop + n.offsetHeight + 3 }));
    let here = null;
    for (let y = 8; y + h < vh - 8; y += 2) {
      let over = 0;
      for (const l of lines) for (const r of taken) over += r.cost * Math.max(0, Math.min(l.right, r.right) - Math.max(l.left, r.left)) * Math.max(0, Math.min(y + l.bottom, r.bottom) - Math.max(y + l.top, r.top));
      const off = Math.abs(y - home);
      if (!here || over < here.over || (over === here.over && off < here.off)) here = { over, off, small, from, x, y };
    }
    if (here && (!best || here.over < best.over)) best = here;
    if (best && !best.over) break;
  }
  if (!best) return;
  size(best.small);
  b.style.maxWidth = `${Math.min(760, vw - best.from - 16)}px`; b.style.left = `${best.x}px`; b.style.top = `${best.y}px`;
}
function phaseChanged(old) {
  if (V.phase === "wave") {
    endSteps(false);
    const ev = EVENTS[V.event];
    banner(`Wave ${V.wave}`, ev ? `${ev.name}! ${ev.text}` : `Coming from the ${V.dirs.map((d) => DIRS[d].toLowerCase()).join(" and ")}`, true);
  } else if (V.phase === "won") banner("Dawn", "The Titan is scrap, and The Hatch still stands");
  else if (V.phase === "rest" && !V.vote) banner("Still standing", "Rebuild, restock and vote on an upgrade");
}
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
let lastTick = 0, noteAt = 0;
const NOTE_TIME = 12000;
// Whatever sits under the top strip follows its height, so nothing lands on it.
const sizeClock = () => $("hud").style.setProperty("--clock", `${$("clock").offsetHeight}px`);
new ResizeObserver(sizeClock).observe($("clock"));
function hud() {
  const m = me();
  setText($("scrap").querySelector("b"), String(V.scrap)); setText($("ammo").querySelector("b"), String(V.ammo)); setText($("larder").querySelector("b"), String(V.meat)); show("larder", V.meat > 0); setText($("power").querySelector("b"), `${V.demand}/${V.supply}`);
  const eaters = [...V.players.values()].filter((p) => !p.away).length * FOOD.each, goal = FOOD.goal(eaters / FOOD.each, V.wave + 1);
  // First what they need to not go hungry, then what it takes to be well fed.
  setText($("food").querySelector("b"), `${V.food}/${V.food < eaters ? eaters : goal}`); $("food").title = `Food: the crew eats ${eaters} when the next wave starts, or goes hungry. Save up ${goal} and they eat ${goal - eaters}, and everyone gets +${FOOD.hp} health for that wave`;
  $("food").classList.toggle("bad", V.food < eaters); $("food").classList.toggle("good", V.food >= goal); $("ammo").classList.toggle("bad", V.ammo < eaters * 6); $("power").classList.toggle("bad", V.demand > V.supply);
  const wave = V.phase === "wave";
  setText($("phase"), wave ? `Wave ${V.wave}${V.won || V.wave > WIN_WAVE ? "" : ` of ${WIN_WAVE}`}` : V.phase === "won" ? "Dawn" : V.wave ? `Next: wave ${V.wave + 1}` : "Build!");
  const left = V.robots.size + V.queued;
  setText($("time"), wave ? `${left} left` : mmss(Math.ceil(V.timer)));
  const soon = !wave && V.timer <= 10;
  $("time").classList.toggle("soon", soon);
  if (soon && Math.ceil(V.timer) !== lastTick) { lastTick = Math.ceil(V.timer); if (lastTick) play("tick"); }
  if (V.main) { const f = V.main.hp / V.main.max; $("hatchBar").style.transform = `scaleX(${f})`; $("hatchBar").parentNode.classList.toggle("low", f < 0.35); setText($("hatchTxt"), `The Hatch ${Math.ceil(f * 100)}%`); }
  const ev = EVENTS[V.event];
  // What is special about this wave shows for a while each time it changes. The Menu keeps all of it, with where they come from.
  const notes = wave ? [ev && `${ev.name}. ${ev.text}`, V.meal[2] && "Crew meal active", V.meal[3] && `Well fed, +${FOOD.hp} health`] : [ev && `Forecast: ${ev.name.toLowerCase()}`, nextBoss(), V.meal[0] >= V.meal[1] && "Crew meal ready", V.food >= goal && "Crew will be well fed"];
  const note = notes.filter(Boolean).join(". "), from = V.dirs.map((d) => DIRS[d].toLowerCase()).join(", ");
  if (V.vote || !$("banner").hidden || $("sub").textContent !== note) { setText($("sub"), note); noteAt = performance.now(); } // it waits for the vote and the banner, so the cards never move under a finger
  show("sub", !!note && !V.vote && $("banner").hidden && performance.now() - noteAt < NOTE_TIME);
  setText($("menuNote"), `${from ? `Robots ${wave ? "are coming" : "will come"} from the ${from}. ` : ""}${note}`); show("menuNote", !!(from || note));
  const ups = UPGRADES.filter((u) => V.taken[u.id]); setText($("menuUps"), `Upgrades: ${ups.map((u) => (V.taken[u.id] > 1 ? `${u.name} x${V.taken[u.id]}` : u.name)).join(", ")}`); show("menuUps", ups.length > 0);
  show("invite2", V.wave === 0); // after that it is in the Menu
  show("ready", !wave && V.phase !== "over" && V.phase !== "won" && !!m);
  if (m) { $("ready").classList.toggle("on", !!m.ready); const r = V.ready; setText($("ready"), `${m.ready ? "Ready" : "Ready up"}${r && r[0] ? ` ${r[0]}/${r[1]}` : ""}`); }
  if (m) {
    gear(m);
    if (m.l !== barLayer) drawBar(m.l);
  }
  show("build", !!m && buildOpen); $("buildBtn").classList.toggle("nudge", !everBuilt && V.wave === 0);
  setText($("where"), R.cam.l ? "Underground" : "Surface");
  raid(m); drawSteps(m); arrive(m); drawBoard(); lockJobs();
  if (tipOf) itemTip(tipOf); // scrap and power change while it is up
  bossBar();
  markBar();
  jobs(eaters, goal);
  drawVote();
  R.minimap($("map"), V, m);
}
// ---------- weapons, grenades, bandages and meat ----------
$("larder").querySelector("canvas").getContext("2d").drawImage(R.pics.meat, 0, 0, 44, 44);
for (const [id, k] of [["gNade", "nade"], ["gBand", "band"], ["gMeat", "meat"]]) $(id).querySelector("canvas").getContext("2d").drawImage(R.pics[k], 0, 0, 72, 72);
$("craftBtn").querySelector("canvas").getContext("2d").drawImage(R.pics.shop, 0, 0, 72, 72);
{ // a hammer
  const c = $("buildBtn").querySelector("canvas").getContext("2d");
  c.translate(36, 36); c.rotate(0.7); c.fillStyle = "#c98a4b"; c.fillRect(-5, -12, 10, 42); c.fillStyle = "#a3b3bd"; c.fillRect(-21, -27, 42, 17); c.fillStyle = "#d5dee3"; c.fillRect(-21, -27, 42, 5);
}
let gunSeen = "", craftSig = "";
const reload = () => { const m = me(); if (m && !m.down) expect(m, V.rounds()); send("l"); };
// Reload sounds come from the animation, so each one lands with the hand that makes it.
R.onBeat = (p, sound) => { if (!demo) play(sound, p === me() ? 1 : 0.45 * Math.max(0, 1 - Math.hypot(p.rx - R.cam.x, p.ry - R.cam.y) / 480)); };
// Empty, with nothing in the pool to load: it is only good for hitting things with.
const dry = (m) => { const w = WEAPONS[m.gun]; return !!w.mag && m.mag < 1 && V.rounds() < w.use; };
// What findWork needs to know about you, using the position on screen.
const doing = (m) => ({ x: body.x, y: body.y, l: m.l, inp: m.inp, meat: m.meat, fresh: true, own: new Set(m.own) });
const canCraft = (m) => World.prototype.canCraft.call(V, { x: body.x, y: body.y, l: m.l });
// Your job's own move. The button counts down until it is back.
let skillSeen = "", everSkill = !!store.get("hatch-skilled"), wasResting = false;
function skill() {
  const m = me();
  if (!m || m.down || V.phase === "over" || V.phase === "won") return;
  if (m.rest) { play("no"); return flashTip(`${SKILLS[m.role].name} is back in ${m.rest} seconds`); }
  if (m.kit) return stow();
  if (building || buildOpen) toggleBuild(false);
  keys.delete("KeyE"); letGo(); tapped = 0; rightJob = ""; // hands off whatever they were working on
  wishKit(m, true); send("q", 1);
  play("put");
}
// Everybody holds their item, and the next click says where it goes. The screen shows it at once and the server catches up.
let kitWish = null;
function wishKit(m, on) { m.kit = on; kitWish = { on, until: performance.now() + 400 }; }
function stow() { const m = me(); if (!m?.kit) return false; wishKit(m, false); send("q", 0); play("ui"); return true; }
// What a click there would do: somebody or something it would help, or a spot on the ground.
const holder = (m) => ({ id: m.id, role: m.role, l: m.l, x: body.x, y: body.y });
function kitAt(m, sx, sy) {
  const p = holder(m);
  for (const h of [20, 0]) { const [ax, ay] = R.toWorld(sx, sy, h), q = V.kitFriend(p, ax, ay); if (q) return { who: q, ax: q.x, ay: q.y }; }
  return kitDown(m, p, ...R.toWorld(sx, sy, 0));
}
function kitDown(m, p, ax, ay) {
  if (p.role === "gunner") return { who: m, ax, ay }; // nobody there, so it is for them
  const [x, y] = V.kitSpot({ ...p, inp: { ax, ay } });
  return { ax, ay, x, y, r: KIT_AREA[p.role], no: V.kitNo(p, null, x, y) };
}
// The Use button on a phone picks for you: robots for things that are thrown, then whoever or whatever needs it most nearby,
// or else the ground in front of you.
function kitAuto(m) {
  const p = holder(m), far = KIT_REACH[m.role], ahead = (d) => kitDown(m, p, body.x + Math.cos(m.aim) * d, body.y + Math.sin(m.aim) * d);
  if (far) { const e = foe(m, far); return e ? kitDown(m, p, e.rx, e.ry) : ahead(far * 0.7); }
  if (m.role === "gunner") return ahead(SKILL.kit.drop); // your own gun. Tap a friend to load theirs
  if (m.role === "sparky") { const q = V.kitFriend(p, body.x, body.y); return q ? { who: q, ax: q.x, ay: q.y } : ahead(SKILL.kit.drop); }
  let best = null, bd = 1e9;
  for (const o of (m.role === "builder" ? V.structs : V.players).values()) {
    const d = Math.hypot(o.x - body.x, o.y - body.y) + (m.role !== "medic" ? 0 : o.down ? -1e4 : o.hp * 10);
    if (d < bd && V.kitFriend(p, o.x, o.y) === o) (bd = d), (best = o);
  }
  return best ? { who: best, ax: best.x, ay: best.y } : ahead(SKILL.kit.drop * 0.6);
}
// What using it does, in words.
function kitSays(m, { who, no }) {
  if (no) return no;
  const it = SKILLS[m.role].name.toLowerCase(), go = isTouch ? "Tap Use to" : "Click to";
  if (who === m) return `${go} load your own gun, or ${isTouch ? "tap" : "pick"} a friend`;
  if (!who) return `${go} ${KIT_REACH[m.role] ? "throw" : "set down"} the ${it}`;
  if (who.k) return `${go} ${m.role === "sparky" ? "charge" : "mend"} the ${BUILD[who.k].name.toLowerCase()}${who.l === 2 || who.l === m.l ? "" : m.l ? " up top" : " down below"}`;
  return `${go} ${{ medic: who.down ? "help up" : "patch up", cook: "feed" }[m.role] || "load up"} ${who.name}`;
}
function useKit(m, o) {
  if (!o) return;
  if (o.no) { play("no"); return flashTip(o.no); }
  const r = (v) => Math.round(v * 10) / 10;
  send("i", r(body.x), r(body.y), Math.round(o.ax), Math.round(o.ay), 0); send("u", r(o.ax), r(o.ay));
  wishKit(m, false); play("put");
}
function skillButton(m) {
  const b = $("gSkill"), o = SKILLS[m.role];
  if (skillSeen !== m.role) {
    skillSeen = m.role; b.held = undefined;
    const c = b.querySelector("canvas").getContext("2d"); c.clearRect(0, 0, 72, 72); c.drawImage(R.pics[o.hold], 0, 0, 72, 72);
    setText(b.querySelector("span"), o.name); b.title = `${o.name}. ${o.text}`; b.style.setProperty("--c", ROLES[m.role].color);
  }
  if (b.held !== m.kit) { b.held = m.kit; setText(b.querySelector("span"), m.kit ? "Put away" : o.name); b.setAttribute("aria-pressed", !!m.kit); }
  setText(b.querySelector("b"), m.rest ? String(m.rest) : "");
  b.style.setProperty("--left", `${(m.rest / o.cd) * 100}%`); b.classList.toggle("resting", !!m.rest);
  if (m.rest && !everSkill) { everSkill = true; store.set("hatch-skilled", "1"); }
  if (wasResting && !m.rest) play("ready");
  wasResting = !!m.rest;
  b.classList.toggle("nudge", !everSkill && !m.down);
  b.ariaLabel = m.kit ? `Put away the ${o.name.toLowerCase()}` : `${o.name}, ${m.rest ? `back in ${m.rest} seconds` : "ready"}`;
}
function gear(m) {
  skillButton(m);
  for (const [id, n] of [["gNade", m.nade], ["gBand", m.band], ["gMeat", m.meat]]) { setText($(id).querySelector("b"), String(n)); $(id).classList.toggle("none", !n); }
  show("gMeat", m.meat > 0); show("craftBtn", !m.down && (canCraft(m) || !$("craft").hidden));
  if (isTouch) { show("tNade", m.nade > 0 && !m.down); setText($("tNade").lastChild, String(m.nade)); }
  const held = m.gun + m.own, max = WEAPONS[m.gun].mag;
  if (gunSeen !== held) {
    gunSeen = held;
    $("guns").replaceChildren(...m.own.map((k, i) => {
      const cv = el("canvas", { width: 72, height: 72 }); cv.getContext("2d").drawImage(R.pics[k], 0, 0, 72, 72);
      const b = el("button", { type: "button", title: WEAPONS[k].tip, onclick: () => { me()?.gun === k ? reload() : (equip(k), play("ui")); } }, el("u", { textContent: i + 1 }), cv, el("span", { textContent: { flamer: "Flamer", rocket: "Rockets", launcher: "Launcher" }[k] || WEAPONS[k].name }), ...(m.gun === k && max ? [el("b")] : []));
      b.setAttribute("aria-pressed", m.gun === k);
      return b;
    }));
  }
  const left = $("guns").querySelector("b");
  if (left) { setText(left, m.load ? "..." : String(m.mag)); left.classList.toggle("low", m.mag <= max * 0.25); }
  if (isTouch) show("tLoad", !!max && m.mag < max && !m.load && !m.down && !building && (V.rounds() >= WEAPONS[m.gun].use));
  if ($("craft").hidden) return;
  const ok = canCraft(m), items = ["band", "nade"], sig = [ok, m.role, ...items.flatMap((k) => [m[k], V.scrap >= priceOf(k, m.role)])].join();
  if (sig === craftSig) return;
  craftSig = sig;
  setText($("craftNote"), ok ? "Paid from the crew's scrap." : "Stand by The Hatch or a workshop to make these.");
  $("craftList").replaceChildren(...items.map((k) => {
    const d = GEAR[k], full = m[k] >= d.max, cv = el("canvas", { width: 84, height: 84 }); cv.getContext("2d").drawImage(R.pics[k], 0, 0, 84, 84);
    const b = el("button", { type: "button", disabled: !ok || full || V.scrap < priceOf(k, m.role) }, cv, el("b", { textContent: d.name }), el("em", { textContent: full ? "full" : `${priceOf(k, m.role)} scrap` }), el("span", { textContent: d.tip }));
    b.onclick = () => { play("ui"); send("g", k); };
    return b;
  }));
}
function equip(k) { const m = me(); if (!m || !m.own.includes(k)) return; stow(); if (m.gun !== k) { m.mag = WEAPONS[k].mag || 0; m.load = 0; } m.gun = k; send("w", k); }
function nextGun(d = 1) { const m = me(); if (stow()) return; if (!m || m.own.length < 2) return m && flashTip("Find another gun in the town, a wreck or a supply drop"); equip(m.own[(m.own.indexOf(m.gun) + d + m.own.length) % m.own.length]); play("ui"); }
// C makes bandages and grenades.
const toggleCraft = () => { craftSig = ""; const on = $("craft").hidden; if (on) toggleBuild(false); show("craft", on); show("shout", false); };
// The leaderboard: Tab opens and closes it, and the game carries on behind it.
let boardBy = 0, boardSig = "";
const showBoard = (on) => { show("board", on); boardSig = ""; if (on) { drawBoard(); lockJobs(); } };
function drawBoard() {
  if ($("board").hidden) return;
  const rows = V.scores.filter(([id]) => crew.has(id)).map(([id, ...n]) => ({ c: crew.get(id), n })), sig = JSON.stringify([boardBy, rows.map((r) => [r.c.name, r.c.role, r.n])]);
  if (sig === boardSig) return;
  boardSig = sig;
  const best = SCORES.map((_, i) => Math.max(0, ...rows.map((r) => r.n[i])));
  rows.sort((a, b) => b.n[boardBy] - a.n[boardBy] || b.n[0] - a.n[0] || a.c.name.localeCompare(b.c.name));
  // The headings stay put, so a click on one is never lost to a redraw.
  if (!$("boardRows").firstChild) $("boardRows").append(el("thead", {}, el("tr", {}, el("th", { textContent: "Name", scope: "col" }), ...SCORES.map(([, t], i) => el("th", { scope: "col" }, el("button", { type: "button", textContent: t, onclick: (e) => { boardBy = i; play("ui"); drawBoard(); e.currentTarget.blur(); } }))))), el("tbody"));
  const [head, body] = $("boardRows").children;
  [...head.firstChild.children].slice(1).forEach((th, i) => th.setAttribute("aria-sort", i === boardBy ? "descending" : "none"));
  body.replaceChildren(...rows.map(({ c, n }) => {
    const name = el("td", {}, el("i"), el("b", { textContent: c.name })); name.style.setProperty("--c", ROLES[c.role].color);
    if (c.bot || c.id === room?.you) name.append(el("small", { textContent: c.bot ? "bot" : "you" }));
    return el("tr", { className: c.id === room?.you ? "me" : "" }, name, ...n.map((v, i) => el("td", { textContent: String(v), className: v && v === best[i] ? "best" : "" })));
  }));
}
// Robots inside the bunker: everybody hears about it, wherever they are, until the last one is gone.
let raidSeen = -9e9, raidBeep = -9e9, raidView = null;
function raid(m) {
  const now = performance.now(), inside = V.phase === "over" ? [] : [...V.robots.values()].filter((e) => e.l === 1), on = inside.length > 0;
  if (raidView !== V) { raidView = V; raidSeen = raidBeep = -9e9; }
  show("raid", on); show("raidGlow", on); document.body.classList.toggle("raided", on);
  if (!on) { setText($("raid").firstChild, ""); return; }
  if (now - raidSeen > 10000) { clearTimeout(bannerWait); show("banner", false); } // one alert at a time, and this one matters most
  if (now - raidBeep > 12000) { raidBeep = now; play("alarm", now - raidSeen > 10000 ? 1 : 0.5); }
  raidSeen = now;
  // What they hit in the last few seconds. The Hatch is on both layers, so it only counts with a robot beside it down there.
  let hit = null;
  for (const s of V.structs.values()) if (s.flash && now - s.flash < 3000 && s.k !== "breach" && (s.l === 1 || inside.some((e) => Math.hypot(e.x - s.x, e.y - s.y) < T * 3)) && (!hit || s.k === "main" || (hit.k !== "main" && s.flash > hit.flash))) hit = s;
  setText($("raid").firstChild, "Bunker under attack!");
  setText($("raidWhat"), `${inside.length} inside`);
  setText($("raidHit"), hit ? `Wrecking ${hit.k === "main" ? "The Hatch" : `your ${BUILD[hit.k].name.toLowerCase()}`}` : ""); // no room for it on a phone
  let go = "";
  if (m?.l === 1) {
    const e = inside.reduce((a, b) => (Math.hypot(b.x - m.x, b.y - m.y) < Math.hypot(a.x - m.x, a.y - m.y) ? b : a));
    go = `Nearest: ${DIRS[(Math.round(Math.atan2(e.y - m.y, e.x - m.x) / 1.571) + 5) % 4].toLowerCase()}`;
  }
  setText($("raidGo"), go);
}
function nextBoss() { const { titan, minis } = bossesFor(V.wave + 1); return titan ? `${bossName(titan, true)} is coming!` : minis.length ? `${minis.map((k) => bossName(k)).join(" and ")} next` : ""; }
function bossBar() {
  const b = [...V.robots.values()].filter((e) => BOTS[e.k].boss);
  show("boss", b.length > 0);
  if (!b.length) return;
  setText($("bossName"), b.map((e) => bossName(e.k, e.big) + (e.l !== R.cam.l ? (e.l ? ", underground" : ", on the surface") : "")).join(" and "));
  const lead = b.find((e) => e.big), f = (lead ? lead.hp : b.reduce((a, e) => a + e.hp, 0) / b.length) / 100; // the bar is the Titan's when there is one
  $("boss").classList.toggle("titan", b.some((e) => e.big));
  $("bossFill").style.transform = `scaleX(${f})`; $("boss").classList.toggle("rage", b.some((e) => e.hp < 50));
}
// Your own tasks, on both layers at once. Whoever suits a task best gets it, and every job always has something.
// It is only a suggestion: anyone can do anything.
const TRADE = { gen: "e", solar: "e", turret: "e", tesla: "e", garden: "g", stove: "k" }, TRADES = [["", ""], ["e", "electrical "], ["g", "garden "], ["k", "cookfire "]];
function jobs(eaters, goal) {
  const here = me()?.l ?? R.cam.l, out = [], n = (c, one, many) => (c === 1 ? one : many.replace("#", c));
  const add = (key, l, text, hot) => out.push({ key, l, text, hot }); // no key: only you have to do it
  let sparks = 0, breach = 0, beds = 0, ripe = 0, guns = 0, dark = 0, low = 0, gens = 0, stoves = 0, fires = 0, presses = 0, pressing = 0, towers = 0, lowTowers = 0, walls = 0, steels = 0, lesser = 0, bays = 0, lit = 0;
  const work = {}, down = [0, 0]; // work: things to finish, rebuild or repair, by kind of work, layer and trade
  for (const s of V.structs.values()) {
    const l = s.l === 2 ? here : s.l;
    const tally = (what) => { const k = what + l + (TRADE[rootOf(s.k)] || ""); work[k] = (work[k] || 0) + 1; };
    if (s.k === "breach") breach++; else if (s.spark) sparks++; else if (s.done < 1 && s.k === "mine" && V.taken.mines) continue; else if (s.done < 1 || s.up) tally(s.ruin ? "broken" : "frames"); else if (s.k !== "main" && s.hp < s.max * 0.6) tally("hurt");
    if (BUILD[s.k].post && s.done >= 1) { towers++; if (NEXT[s.k] && !s.up) lowTowers++; } if (s.k === "wall" && s.done >= 1) walls++; if (s.k === "steel" && s.done >= 1) steels++; if (BUILD[s.k].gun && NEXT[s.k] && s.done >= 1 && !s.up) lesser++; if (s.k === "medbay") { bays++; if (s.done >= 1 && !s.off) lit++; } if (s.k === "press" && s.done >= 1) pressing++;
    if (s.k === "garden" && s.done >= 1) { beds++; if (s.grow >= 1) ripe++; } if (BUILD[s.k].gun || BUILD[s.k].zap) { guns++; if (s.off) dark++; } if (s.k === "gen") gens++; if (s.k === "stove") { fires++; if (s.done >= 1) stoves++; } if (s.k === "press") presses++;
  }
  for (const p of V.players.values()) if (p.down) down[p.l]++;
  for (const e of V.robots.values()) if (e.l === 1) low++;
  const hungry = V.food < eaters, carrying = me()?.meat;
  let packed = 0; // raw meat in everybody's packs
  for (const p of V.players.values()) packed += p.meat || 0;
  const m = me();
  // Only a pistol so far: say where the better guns are, with an arrow to the nearest one between waves.
  let gun = null;
  if (m && !V.handsFull({ own: new Set(m.own) })) {
    const loot = V.strays.filter((o) => V.canLoot(doing(m), o)), off = (o) => Math.hypot(o.x - body.x, o.y - body.y);
    for (const l of [here, 1 - here]) { const c = loot.filter((o) => o.l === l).length; if (c) { add("", l, l ? n(c, "Dig up the buried gun", "Dig up a better gun, # are buried") : n(c, "Find the gun lying around", "Find a better gun, # are lying around")); break; } }
    if (V.phase !== "wave" && !m.down) gun = loot.filter((o) => o.l === here).reduce((a, o) => (!a || off(o) < off(a) ? o : a), null);
  }
  if (!steps) ui.mark = gun && { x: gun.x, y: gun.y, s: "Gun" };
  const [cooked, need] = V.meal;
  if (!presses) add("press", 1, "Build an ammo press", V.ammo < eaters * 6); else if (V.ammo < eaters * 15) add(V.scrap < AMMO.floor + AMMO.scrap ? "dig" : "ammo", 1, V.scrap < AMMO.floor + AMMO.scrap ? `Dig up scrap for the ammo press, ${V.ammo} ammo left` : `Speed up the ammo press, ${V.ammo} left`, V.ammo < eaters * 6);
  if (breach) add("breach", 1, n(breach, "Seal the breach", "Seal # breaches"), 1);
  if (low) add("tunnels", 1, n(low, "1 robot in the tunnels", "# robots in the tunnels"), 1);
  for (const l of [0, 1]) if (down[l]) add("down" + l, l, n(down[l], "Someone is down, go help", "# people are down, go help"), 1);
  if (V.main && V.main.hp < V.main.max * 0.5) add("weld", here, "Weld The Hatch back together", 1);
  if (sparks) add("spark", 1, n(sparks, "Fix the sparking generator", "Fix # sparking generators"), 1);
  if (V.demand > V.supply) add("gen", 1, dark ? n(dark, "A turret or coil has no power, build a generator", "# turrets and coils have no power, build a generator") : "Not enough power, build a generator", 1);
  if (carrying) add("", here, `Take your ${carrying} raw meat to The Hatch`);
  if (V.meat) add("cook", 1, stoves ? cooked < need ? `Cook the crew meal, ${cooked} of ${need} meat done` : `Cook ${V.meat} raw meat for food` : `Build a cookfire, ${V.meat} raw meat is waiting`);
  const chores = (what, verb, state, noun) => { for (const l of [0, 1]) for (const [t, word] of TRADES) { const k = what + l + t, c = work[k]; if (c) add(k, l, `${verb} ${c} ${state}${word}${noun}${c === 1 ? "" : "s"}`); } };
  chores("broken", "Rebuild", "wrecked ", "build"); chores("frames", "Finish", "", "blueprint");
  if (ripe) add("harvest", 1, n(ripe, "Harvest a garden bed", "Harvest # garden beds"));
  chores("hurt", "Repair", "damaged ", "build");
  if (!beds) add("beds", 1, "Plant a garden bed"); else if (hungry) add("grow", 1, `Grow food, ${V.food} of ${eaters} for the next wave`); else if (V.food < goal) add("grow", 1, `Grow more food for +${FOOD.hp} health, ${V.food} of ${goal}`);
  if (cooked + V.meat + packed < need && V.phase !== "wave" && V.animals.size) add("hunt", 0, `Hunt for the crew meal, ${cooked + V.meat} of ${need} meat`);
  else if (hungry && !packed && V.phase !== "wave" && V.animals.size) add("hunt", 0, "Hunt deer for food");
  if (V.scrap < 30) { if (!out.some((o) => o.key === "dig")) add("dig", 1, "Dig up more scrap"); add("salvage", 0, "Salvage wrecks for scrap"); }
  if (V.phase !== "wave" && V.terr[0].some((t) => SUPPLIES.includes(t))) add("town", 0, me()?.role === "farmer" ? "Search the town, you find double the food" : "Search the town for supplies");
  if (!gens && !out.some((o) => o.key === "gen")) add("gen", 1, "Build a generator to power turrets"); else if (gens && !guns) add("guns", 0, "Wire up some turrets");
  for (let i = 0; i < W * W; i++) if (V.terr[0][i] === 9) { add("drop", 0, "Grab the supply drop"); break; }
  const crewNow = [...V.players.values()].filter((p) => !p.down && !p.away);
  const picks = suggest([...out.filter((o) => o.key && o.hot), ...out.filter((o) => o.key && !o.hot)].map((o) => o.key), crewNow);
  // Standing duties, only for jobs with nothing better to do.
  const wave = V.phase === "wave", spare = V.firm - V.demand, sore = crewNow.filter((p) => p.hp < p.max * 0.7), low1 = (list) => (list.filter((p) => p.l).length > list.length / 2 ? 1 : 0);
  const duties = {
    fort: () => [0, wave ? "Keep the walls standing" : V.wave > 2 && walls ? "Upgrade barricades to steel" : V.wave > 4 && steels ? "Upgrade steel to blast walls" : "Build more walls around The Hatch"],
    guard: () => [0, wave ? "Shoot robots before they reach The Hatch" : V.animals.size ? "Hunt for extra food" : towers ? (V.wave > 2 && lowTowers ? "Upgrade a guard tower" : "Man a guard tower") : "Build a guard tower"],
    seam: () => [1, "Dig for more scrap"],
    tend: () => [1, beds ? "Tend the garden beds" : "Plant more garden beds"],
    wire: () => (spare >= BUILD.turret.power ? [0, V.wave > 2 && lesser ? "Upgrade a turret" : "Put up another turret"] : [1, "Build another generator"]),
    heal: () => (wave && lit && sore.some((p) => p.l) ? [1, "Stand by the med bay, it heals twice as fast with you there"] : sore.length ? [low1(sore), sore.length === 1 ? `Heal ${sore[0].name} with your med bag or a bandage` : `Heal ${sore.length} hurt crew with your med bag`] : !wave && !bays && spare >= BUILD.medbay.power ? [1, "Build a med bay"] : [low1(crewNow), "Stay near the crew to heal them"]),
    feed: () => (!fires ? [1, "Build a cookfire"] : V.meat && stoves ? [1, "Help cook the raw meat"] : !wave && V.animals.size ? [0, "Hunt for meat to cook"] : [1, beds ? "Help tend the garden beds" : "Plant a garden bed"]),
    arm: () => (wave ? [0, "Stand by the shooters, they reload faster"] : pressing && V.ammo < V.ammoMax ? [1, "Make more ammo at the press"] : [0, "Search the town for ammo and guns"]),
  };
  for (const key of Object.values(DUTY)) if (picks.has(key)) add(key, ...duties[key]());
  // Only yours are listed. Everybody else sees their own.
  const mine = m ? out.filter((o) => !o.key || picks.get(o.key)?.includes(m.id)) : [];
  const lists = shortlist(mine, 8), top = topTask(mine, here), more = mine.length - 1, box = $("jobs");
  // One in the corner. The menu has them all.
  const sig = here + (top?.text || "") + lists.map((list) => list.map((o) => [o.text, o.hot].join()).join("|")).join("/");
  show("jobs", mine.length > 0);
  if (box.dataset.sig === sig) return;
  box.dataset.sig = sig;
  box.replaceChildren(...(top ? [
    el("h2", { textContent: `Next, ${top.l ? (here ? "down here" : "down below") : here ? "up top" : "up here"}`, className: top.l === here ? "here" : "" }, ...(more ? [el("small", { textContent: `+${more} in Menu` })] : [])),
    el("ul", {}, el("li", { className: top.hot ? "hot" : "", textContent: top.text })),
  ] : []));
  $("menuJobs").replaceChildren(...lists.flatMap((list, l) => (list.length ? [
    el("h2", { textContent: l ? `Needs doing ${here ? "down here" : "down below"}` : `Needs doing ${here ? "up top" : "up here"}`, className: l === here ? "here" : "" }),
    el("ul", {}, ...list.map((o) => el("li", { className: o.hot ? "hot" : "", textContent: o.text }))),
  ] : [])));
}
let voteSig = "", myVote = -1, revote = false;
// On a phone the cards can land on the round buttons. Those hide until you have voted, when the cards fold into one line.
function clearVote() {
  const r = $("vote").getBoundingClientRect();
  for (const b of $("touch").querySelectorAll("button")) { const q = b.getBoundingClientRect(); b.classList.toggle("under", r.width > 0 && !(workHeld && b.id === "tWork") && !(shootHeld && b.id === "tShoot") && q.left < r.right && r.left < q.right && q.top < r.bottom && r.top < q.bottom); }
}
$("voted").onclick = () => { revote = true; play("ui"); drawVote(); };
function drawVote() {
  const v = V.vote;
  const done = !!v && myVote >= 0 && !revote && voteSig === v[0].join();
  show("vote", !!v && !!me()); voting = !!v && !!me() && !done; $("hud").classList.toggle("voting", voting);
  if (!voting && later.length) { const kept = later; later = []; for (const o of kept) if (o.v === V) feed(o.s); }
  if (!v) { voteSig = ""; myVote = -1; if (isTouch) clearVote(); return; }
  const [cards, counts, left] = v, box = $("vote").lastElementChild;
  setText($("voteLeft"), `${left}s`);
  if (voteSig !== cards.join()) {
    voteSig = cards.join(); myVote = -1; revote = false;
    box.replaceChildren(...cards.map((id, i) => { const u = UPGRADES.find((q) => q.id === id), b = el("button", { type: "button" }, el("b", { textContent: u.name }), el("span", { textContent: u.text }), el("em")); b.onclick = () => { myVote = i; revote = false; send("v", i); play("ui"); drawVote(); }; return b; }));
  }
  [...box.children].forEach((b, i) => { setText(b.lastChild, counts[i] === 1 ? "1 vote" : `${counts[i]} votes`); b.setAttribute("aria-pressed", myVote === i); });
  $("vote").classList.toggle("done", done); show("voted", done);
  if (done) setText($("voted").firstChild, `${UPGRADES.find((u) => u.id === cards[myVote]).name}, ${left}s`);
  if (isTouch) clearVote();
}
function finish(m) {
  closeDialogs();
  setTimeout(() => {
    if (room?.state !== "over" && room?.state !== "won") return; // left, or already playing again
    show("end", true); show("hud", false);
    ended = m;
    $("endTitle").textContent = !m.ended ? "You made it to dawn" : m.held ? `You held for ${records.waves(m.held)}` : "The Hatch fell on wave 1";
    $("endSub").textContent = `${m.kills} robots scrapped, ${m.wrecked} defenses wrecked. ${!m.ended ? `The Hatch stood through all ${WIN_WAVE} waves.` : `The Hatch fell on wave ${m.wave}${m.won ? ", after you made it to dawn" : ""}.`}`;
    const mine = m.rows.find((r) => r.id === room.you), r = mine && records.save(store, m, `${room.code}-${m.run}`, mine.from), who = r && records.SIZES[r.size - 1][1];
    $("record").textContent = !r ? "" : r.late ? `You joined after wave ${mine.from} began, so this one doesn't count toward your records.` : r.isNew ? `New best ${who}!${r.was === null ? "" : ` Your old one was ${records.waves(r.was)}.`}` : r.best?.held ? `Your best ${who} is ${records.waves(r.best.held)}.` : "";
    $("awards").replaceChildren(...m.awards.map((a) => { const li = el("li", {}, el("span", { textContent: a.title }), el("b", { textContent: a.name }), el("small", { textContent: `${a.value} ${a.unit}` })); li.style.setProperty("--c", ROLES[a.role].color); return li; }));
    const head = el("tr", {}, ...["Name", "Kills", "Built", "Repaired", "Dug", "Food", "Revives"].map((t) => el("th", { textContent: t })));
    $("rows").replaceChildren(head, ...m.rows.sort((a, b) => b.kills + b.built * 3 + b.dug / 5 - (a.kills + a.built * 3 + a.dug / 5)).map((r) => el("tr", { className: r.id === room?.you ? "me" : "" }, ...[r.name, r.kills, r.built, r.fixed, r.dug, r.food, r.revived].map((t) => el("td", { textContent: t })))));
  }, screen === "play" && !$("hud").hidden ? 2600 : 0);
}

// ---------- input ----------
const keys = new Set();
let tapped = 0; // a quick tap of E counts for this long, so the server always hears it
const mouse = { x: innerWidth / 2, y: innerHeight / 2, left: false, right: false };
const typing = () => /INPUT|TEXTAREA/.test(document.activeElement?.tagName) || document.querySelector("dialog[open]");
// ---------- typed chat ----------
let saidAt = 0;
function heard({ id, name, role, text }) {
  const who = el("b", { textContent: name + " " }), li = el("li", {}, who, text), log = $("chatLog");
  who.style.color = ROLES[role]?.color || "";
  const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 30;
  log.append(li);
  while (log.children.length > 50) log.firstChild.remove();
  if (atEnd || !chatting() || id === room?.you) log.scrollTop = log.scrollHeight;
  setTimeout(() => li.classList.add("old"), 14000); // old messages only show while the box is open
  R.say(id, text);
  if (id !== room?.you) play("say");
}
const chatting = () => $("chat").classList.contains("open");
function openChat() {
  if (!room?.you) return;
  show("shout", false); keys.clear(); mouse.left = mouse.right = false;
  $("chat").classList.add("open"); show("chatForm", true); $("chatText").focus();
  $("chatLog").scrollTop = $("chatLog").scrollHeight;
}
function closeChat() {
  if (!chatting()) return;
  $("chat").classList.remove("open"); $("chatText").blur(); show("chatForm", false);
  $("chatLog").scrollTop = $("chatLog").scrollHeight;
}
$("chatText").maxLength = CHAT_MAX;
$("chatForm").onsubmit = (e) => {
  e.preventDefault();
  const text = $("chatText").value.trim();
  if (text) {
    // Keep what they wrote if it cannot go out right now.
    if (ws?.readyState !== 1) return flashTip("Not connected. Try again in a moment");
    if (performance.now() - saidAt < 1000) return flashTip("One message a second");
    saidAt = performance.now(); send("say", text);
  }
  $("chatText").value = ""; closeChat();
};
$("chatText").addEventListener("keydown", (e) => { if (e.key === "Escape" && !e.isComposing) { e.stopPropagation(); $("chatText").value = ""; closeChat(); } });
$("chatText").addEventListener("blur", () => { if (document.hasFocus()) closeChat(); }); // a click back into the game closes it and keeps the draft
$("chatBtn").onclick = openChat;

const callout = (i) => { if (CALLOUTS[i]) send("c", i); show("shout", false); };
$("shout").append(...CALLOUTS.map((s, i) => el("button", { type: "button", textContent: `${isTouch ? "" : i + 1 + "  "}${s}`, onclick: () => callout(i) })));
// ---------- pings: point at something to show the crew ----------
let pingAt = 0, held = null, arming = false, armed = null; // held: V is down. arming: the next tap or click places one, and `armed` is its label
const WHEEL = [["robots", 0, -1], ["build", 1, 0], ["help", 0, 1], ["look", -1, 0]]; // which way to move the mouse for each
// What you most likely mean, from what is under the pointer.
function guess(x, y) {
  const m = me(), l = m.l, by = (o, r) => Math.hypot((o.rx ?? o.x) - x, (o.ry ?? o.y) - y) < r;
  for (const p of V.players.values()) if (p !== m && p.l === l && p.down && by(p, T * 1.2)) return "help";
  for (const e of V.robots.values()) if (e.l === l && by(e, e.r + T)) return "robots";
  if (V.strays.some((g) => g.l === l && by(g, T))) return "gun";
  const i = Math.floor(y / T) * W + Math.floor(x / T), s = V.structs.get(V.over[l][i]) || V.structs.get(V.grid[l][i]);
  if (s) return s.k === "breach" || s.spark || s.ruin || (s.done >= 1 && s.hp < s.max * 0.9) ? "fix" : s.done < 1 ? "build" : "look";
  return [2, 4, 5, 8, 9, 21, ...SUPPLIES].includes(V.terr[l][i]) ? "scrap" : "look";
}
function ping(x, y, kind) {
  const now = performance.now();
  if (!me() || V.phase === "over" || V.phase === "won" || now - pingAt < 350) return;
  pingAt = now; x = Math.max(0, Math.min(SIZE, x)); y = Math.max(0, Math.min(SIZE, y));
  send("ping", kind || guess(x, y), Math.round(x), Math.round(y));
}
function pinged(m) {
  if (!playing() || !PINGS[m.kind]) return;
  R.ping(m); play("ping", m.id === room?.you ? 0.7 : 1);
  if (m.id === room?.you) { if (steps) steps.did.pinged = true; } else feed(`${m.name}: ${PINGS[m.kind].text.toLowerCase()}${m.l === me()?.l ? "" : m.l ? ", underground" : ", up top"}`);
}
$("wheel").append(...WHEEL.map(([k, x, y]) => { const b = el("b", { textContent: PINGS[k].text }); b.style.setProperty("--c", PINGS[k].color); b.style.left = `${x * 92}px`; b.style.top = `${y * 46}px`; return b; }));
function pingDown() { if (!me()) return; const [x, y] = R.toWorld(mouse.x, mouse.y); held = { x, y, sx: mouse.x, sy: mouse.y, at: performance.now(), kind: null }; }
function pingUp() { if (!held) return; const h = held; dropPing(); ping(h.x, h.y, h.kind); }
function dropPing() { held = null; show("wheel", false); }
// Held for a moment, V opens the choices around the pointer. Move toward one and let go.
function pingWheel(now) {
  if (!held || now - held.at < 220) return;
  const box = $("wheel"), dx = mouse.x - held.sx, dy = mouse.y - held.sy;
  if (box.hidden) { box.style.left = `${Math.max(150, Math.min(innerWidth - 150, held.sx))}px`; box.style.top = `${Math.max(80, Math.min(innerHeight - 80, held.sy))}px`; show("wheel", true); }
  const i = Math.hypot(dx, dy) < 22 ? -1 : WHEEL.reduce((a, [, x, y], n) => (dx * x + dy * y > dx * WHEEL[a][1] + dy * WHEEL[a][2] ? n : a), 0);
  held.kind = i < 0 ? null : WHEEL[i][0];
  [...box.children].forEach((b, n) => b.classList.toggle("on", n === i));
}
// The Ping button: pick a label if you like, then tap the spot.
function armPing(on = !arming) { arming = on; armed = null; show("pingBar", on); $("hud").classList.toggle("pinging", on); letGo(); if (on) { toggleBuild(false); show("shout", false); show("craft", false); } markPings(); }
const markPings = () => { for (const b of $("pingKinds").children) b.setAttribute("aria-pressed", (b.dataset.kind || null) === armed); };
$("pingKinds").append(...[["", "Auto"], ...["robots", "build", "help"].map((k) => [k, isTouch ? PINGS[k].text.split(" ")[0] : PINGS[k].text])].map(([k, text]) => { const b = el("button", { type: "button", textContent: text, onclick: () => { armed = k || null; play("ui"); markPings(); } }); b.dataset.kind = k; return b; }));
$("pingBtn").onclick = (e) => { armPing(); play("ui"); e.currentTarget.blur(); };
$("pingShut").onclick = () => armPing(false);
$("map").addEventListener("pointerdown", (e) => { if (!me()) return; e.preventDefault(); const n = $("map"), b = n.getBoundingClientRect(); ping(((e.clientX - b.left - n.clientLeft) / n.clientWidth) * SIZE, ((e.clientY - b.top - n.clientTop) / n.clientHeight) * SIZE, armed); armPing(false); });

// ---------- the one-minute overview, in the lobby ----------
$("tourDots").append(...CARDS.map(() => el("i", {}, el("b"))));
function startTour() {
  if (screen !== "lobby") return;
  tour = { n: 0, t: 0, auto: !calm, x: R.cam.x, y: R.cam.y }; show("tour", true); $("lobby").inert = true; document.body.classList.add("touring");
  send("tour", 1); card(0); $("tourNext").focus({ preventScroll: true });
}
function card(n) {
  const c = CARDS[n]; tour.n = n; tour.t = 0; tour.spot = null;
  setText($("tourTitle"), c.title); setText($("tourText"), c.text(isTouch, role)); setText($("tourCount"), `${n + 1} of ${CARDS.length}`);
  $("tourPics").replaceChildren(...c.pics.filter((k) => R.pics[k]).map((k) => { const cv = el("canvas", { width: 112, height: 112 }); cv.getContext("2d").drawImage(R.pics[k], 0, 0); return cv; }));
  $("tourBack").disabled = !n; setText($("tourNext"), n === CARDS.length - 1 ? "Got it" : "Next"); show("tourSkip", n < CARDS.length - 1);
}
// Finished or skipped, it won't open by itself again. Cut short by the game starting, it will.
function endTour(seen) {
  if (!tour) return;
  tour = null; show("tour", false); $("lobby").inert = false; document.body.classList.remove("touring"); send("tour", 0);
  if (seen) store.set("hatch-toured", "1");
}
// Turning a card yourself stops them turning on their own.
function turnCard(d) { if (!tour) return; play("ui"); tour.auto = false; const n = tour.n + d; if (n >= CARDS.length) endTour(true); else if (n >= 0) card(n); }
function runTour(dt) {
  if (tour.auto) { tour.t += dt; if (tour.t >= CARD_TIME && tour.n < CARDS.length - 1) card(tour.n + 1); }
  [...$("tourDots").children].forEach((d, i) => (d.firstChild.style.transform = `scaleX(${i < tour.n || (i === tour.n && !tour.auto) ? 1 : i > tour.n ? 0 : Math.min(1, tour.t / CARD_TIME)})`));
  const c = (MID + 0.5) * T, at = (tour.spot ||= (({ x, y, l }) => ({ x, y, l: l === 1 ? 1 : 0 }))(CARDS[tour.n].look(V) || { x: c, y: c, l: 0 })), k = R.cam.l !== at.l ? 1 : Math.min(1, dt * 3);
  R.cam.l = at.l; tour.x += (at.x - tour.x) * k; tour.y += (at.y - tour.y) * k;
  R.cam.x = tour.x; R.cam.y = tour.y + (R.h / R.zoom) * 0.2; // the card covers the bottom, so the subject sits above it
}
$("tourNext").onclick = () => turnCard(1); $("tourBack").onclick = () => turnCard(-1); $("tourSkip").onclick = () => { play("ui"); endTour(true); };
$("tourBtn").onclick = () => { wake(); play("ui"); startTour(); };
addEventListener("keydown", (e) => { if (!tour) return; if (e.code === "Escape") endTour(true); else if (e.code === "ArrowRight") turnCard(1); else if (e.code === "ArrowLeft") turnCard(-1); });

// ---------- first steps, in the game ----------
const STEPS_TIME = 150; // seconds, for people who join halfway
function startSteps() { steps = { did: {}, at: 0, sig: "" }; }
function endSteps(seen) { if (!steps) return; steps = null; ui.mark = null; show("steps", false); document.body.classList.remove("stepping"); if (seen) store.set("hatch-stepped", "1"); }
function drawSteps(m) {
  if (!steps) { show("steps", false); document.body.classList.remove("stepping"); return; }
  if (!m) return;
  steps.at ||= performance.now();
  if (performance.now() - steps.at > STEPS_TIME * 1000) return endSteps(false);
  const d = steps.did, score = V.scores.find(([id]) => id === m.id);
  steps.from ||= { x: body.x, y: body.y };
  if (m.l || Math.hypot(body.x - steps.from.x, body.y - steps.from.y) > T * 2.5) d.move = true;
  if (V.handsFull({ own: new Set(m.own) }) || !V.strays.some((o) => V.canLoot(doing(m), o))) d.gun = true; // nothing left to find is fine too
  if (m.l) d.down = true; if (score?.[2] > 0) d.dig = true; if (score?.[3] > 0) d.build = true; if (d.pinged) d.ping = true;
  const list = stepsFor(m.role), now = list.find((k) => !d[k]), count = list.filter((k) => d[k]).length;
  if (count > (steps.count ?? count)) play("done"); steps.count = count;
  if (!now) { endSteps(true); return banner("You're all set", "Your next task is at the top left from here on"); }
  const h = help(now, V, { x: body.x, y: body.y, l: m.l, role: m.role }, isTouch, (o) => V.canLoot(doing(m), o));
  ui.mark = m.down || !h.at ? null : h.at;
  show("steps", true); document.body.classList.add("stepping");
  const sig = [now, h.text, count].join("|");
  if (sig === steps.sig) return;
  steps.sig = sig;
  setText($("stepCount"), `${count + 1} of ${list.length}`);
  $("stepList").replaceChildren(...list.map((k) => el("li", { className: k === now ? "now" : d[k] ? "done" : "" }, el("b", { textContent: NAMES[k] }), ...(k === now ? [el("span", { textContent: h.text })] : d[k] ? [el("small", { textContent: "done" })] : []))));
}
$("stepsShut").onclick = () => { play("ui"); endSteps(true); };
$("stepsAgain").onclick = () => { $("helpBox").close(); endSteps(false); if (me()) startSteps(); };

addEventListener("keydown", (e) => {
  if (!playing() || typing() || e.ctrlKey || e.metaKey || e.altKey) return;
  const enter = e.code === "Enter" || e.code === "NumpadEnter";
  // Enter opens the chat, so it must not also press whichever button was clicked last.
  if (enter || e.code === "Space" || e.code.startsWith("Arrow") || e.code === "Tab") e.preventDefault();
  if (e.repeat) return;
  wake(); keys.add(e.code);
  const n = /^Digit(\d)$/.exec(e.code)?.[1];
  if (n !== undefined) { if (!$("shout").hidden) return callout(+n - 1); if (!buildOpen) { const g = me()?.own[+n - 1]; if (g) { equip(g); play("ui"); } return; } const k = listFor(barLayer)[(+n + 9) % 10]; if (k) { pick(building === k ? null : k); play("ui"); } return; }
  if (["KeyE", "KeyG", "KeyH", "KeyR", "KeyC", "Escape"].includes(e.code)) stow();
  if (e.code === "KeyE") tapped = performance.now() + 130;
  if (e.code === "Space") jump(); else if (e.code === "KeyQ") skill(); else if (e.code === "KeyV") pingDown(); else if (e.code === "KeyG") send("n"); else if (e.code === "KeyH") send("h"); else if (e.code === "KeyC") toggleCraft(); else if (e.code === "KeyB") { toggleBuild(); play("ui"); } else if (e.code === "KeyZ") nextGun(); else if (e.code === "KeyR") building || buildOpen ? turn() : reload();
  else if (e.code === "KeyF") send("f"); else if (e.code === "KeyX") pick(building === "x" ? null : "x");
  else if (enter) openChat(); else if (e.code === "KeyT") show("shout", $("shout").hidden); else if (e.code === "Escape") { dropPing(); armPing(false); toggleBuild(false); show("shout", false); show("craft", false); showBoard(false); } else if (e.code === "Tab") { showBoard($("board").hidden); play("ui"); } else if (e.code === "KeyM") toggleMute();
});
let wheelAt = 0;
canvasEl.addEventListener("wheel", (e) => { if (!playing() || typing() || performance.now() - wheelAt < 130 || Math.abs(e.deltaY) < 4) return; wheelAt = performance.now(); building && building !== "x" ? turn(e.deltaY > 0 ? 1 : -1) : nextGun(e.deltaY > 0 ? 1 : -1); }, { passive: true });
// Turns what you are about to build, or whatever finished thing you are pointing at.
function turn(d = 1) {
  const m = me();
  if (!m) return;
  const [x, y] = R.toWorld(mouse.x, mouse.y), cx = Math.floor(x / T), cy = Math.floor(y / T);
  play("ui");
  if (building && building !== "x") turned = (facing(building, cx, cy) + d + 4) % 4;
  else if (!isTouch) send("o", cx, cy);
}
function jump() {
  const m = me(), now = performance.now();
  if (!m || m.down || now < body.next) return;
  body.air = JUMP; body.next = now + JUMP * 1000 + 160; m.jumpAt = now;
  send("j"); play("jump", 0.7); R.puff(m.l, body.x, body.y, 5, "#c9b790", 26, 0.4, 9, 2, 6);
}
addEventListener("keyup", (e) => { keys.delete(e.code); if (e.code === "KeyV") pingUp(); });
addEventListener("blur", () => { dropPing(); keys.clear(); mouse.left = mouse.right = false; });
canvasEl.addEventListener("contextmenu", (e) => e.preventDefault());
$("build").addEventListener("contextmenu", (e) => { e.preventDefault(); if (!isTouch) { toggleBuild(false); play("ui"); } });
const press = (e) => {
  wake();
  if (!playing()) return;
  document.activeElement?.blur?.();
  mouse.x = e.clientX; mouse.y = e.clientY;
  if (arming || e.button === 1) { e.preventDefault(); const [x, y] = R.toWorld(e.clientX, e.clientY); ping(x, y, armed); return armPing(false); }
  // The click that uses it never also shoots.
  const m = me();
  if (m?.kit && !building && (e.pointerType === "touch" || e.button === 0)) return useKit(m, kitAt(m, e.clientX, e.clientY));
  if (e.pointerType === "touch") { painted = ""; if (building) placeAt(e.clientX, e.clientY); else if (m) lockOn(m, e.clientX, e.clientY); return; }
  canvasEl.setPointerCapture(e.pointerId);
  if (e.button === 0) { mouse.left = true; painted = ""; if (building) placeAt(e.clientX, e.clientY); } else if (e.button === 2) { if (buildOpen) { toggleBuild(false); play("ui"); } else mouse.right = true; } // the click that puts the build menu away does nothing else
};
const release = (e) => { if (e.pointerType === "touch") return; if (e.button === 0) mouse.left = false; else if (e.button === 2) mouse.right = false; };
canvasEl.addEventListener("pointerdown", press);
addEventListener("pointermove", (e) => {
  if (e.pointerType === "touch") return;
  mouse.x = e.clientX; mouse.y = e.clientY;
  // With one button already down, a browser reports the others as moves. Without this you couldn't shoot while looking ahead.
  if (e.button >= 0) { if (!(e.buttons & [1, 4, 2][e.button])) release(e); else if (e.target === canvasEl) press(e); }
});
addEventListener("pointerup", release);
addEventListener("pointercancel", () => (mouse.left = mouse.right = false));
// Browsers keep a page silent until it is used, so the music starts at the first click or key anywhere.
for (const type of ["click", "keydown"]) addEventListener(type, wake, true);
// The title screen and the game each have a Sound and a Music switch, and both pairs always agree.
const muteBtns = document.querySelectorAll("[data-mute]");
const markMutes = () => { for (const b of muteBtns) { const off = isMuted(b.dataset.mute); setText(b, `${b.dataset.mute === "music" ? "Music" : "Sound"} ${off ? "off" : "on"}`); b.classList.toggle("off", off); } };
for (const b of muteBtns) b.onclick = () => { wake(); setMuted(b.dataset.mute, !isMuted(b.dataset.mute)); markMutes(); play("ui"); };
// M is the quick way to silence everything, or bring it all back.
const toggleMute = () => { const on = !isMuted("sound") || !isMuted("music"); for (const k of ["sound", "music"]) setMuted(k, on); markMutes(); };
markMutes();
$("menuBtn").onclick = (e) => { e.currentTarget.blur(); play("ui"); show("shout", false); $("menuBox").showModal(); };
const fromMenu = (f) => () => { $("menuBox").close(); f(); };
$("help").onclick = fromMenu(() => $("helpBox").showModal()); $("crewBtn").onclick = fromMenu(() => $("crewBox").showModal());
$("scoreBtn").onclick = fromMenu(() => { showBoard(true); play("ui"); }); $("boardShut").onclick = () => showBoard(false); $("crewScores").onclick = () => { $("crewBox").close(); showBoard(true); };
$("buildBtn").onclick = () => { toggleBuild(); play("ui"); }; $("craftBtn").onclick = () => toggleCraft(); $("craftShut").onclick = () => show("craft", false); $("gNade").onclick = throwNade; $("gSkill").onclick = skill; $("gBand").onclick = () => { stow(); send("h"); }; $("tTurn").onclick = () => turn(); $("tLoad").onclick = () => { stow(); reload(); };
for (const [id, f] of [["tJump", jump], ["tNade", throwNade]]) $(id).addEventListener("pointerdown", (e) => { e.preventDefault(); wake(); f(); });
$("ready").onclick = (e) => { e.currentTarget.blur(); send("r"); }; $("talk").onclick = () => show("shout", $("shout").hidden); $("tHatch").onclick = () => send("f");
addEventListener("resize", () => R.resize());

let stick = [0, 0], workHeld = false, shootHeld = false;
const letGo = () => { workHeld = shootHeld = false; };
// Who the Shoot button aims at: the nearest robot in reach, or an animal if there are none. Dirt gets in the way underground.
// It stays on the same one unless another is clearly closer, so your aim doesn't flicker.
let aimed = null;
// Tapping a robot or animal stays on that one while your gun can reach it. Tap it again to let go.
let locked = null, lostAt = 0;
const LOCK_WAIT = 2000; // ms it can be out of reach, or behind dirt, before you let go of it
const inReach = (m, e, reach) => e.l === m.l && !e.dead && Math.hypot(e.rx - body.x, e.ry - body.y) - (e.r || 9) <= reach && clearTo(m.l, e.rx, e.ry);
function lockOn(m, sx, sy) {
  const e = R.pick(V, m.l, sx, sy, 24);
  if (!e || m.down) return;
  locked = e === locked ? null : e; lostAt = 0; play("ui");
}
function keepLock(m, now) {
  if (!locked) return;
  if (locked.dead || locked.l !== m.l || (V.robots.get(locked.id) || V.animals.get(locked.id)) !== locked) return (locked = null);
  if (inReach(m, locked, gunReach(m))) lostAt = 0; else if (!lostAt) lostAt = now; else if (now - lostAt > LOCK_WAIT) locked = null;
}
function foe(m, reach, animals = false) {
  if (locked && (animals || V.robots.has(locked.id)) && inReach(m, locked, reach)) return locked;
  for (const list of animals ? [V.robots, V.animals] : [V.robots]) {
    let best = null, bd = 1e9;
    for (const e of list.values()) {
      if (e.l !== m.l || e.dead) continue;
      const far = Math.hypot(e.rx - body.x, e.ry - body.y), d = far * (e === aimed ? 0.75 : 1) * (e.k === "seg" ? 1.3 : 1);
      if (d < bd && far - (e.r || 9) <= reach && clearTo(m.l, e.rx, e.ry)) (bd = d), (best = e);
    }
    if (best) return best;
  }
  return null;
}
function clearTo(l, x, y) {
  if (!l) return true;
  const d = Math.hypot(x - body.x, y - body.y);
  for (let k = 12; k < d; k += 10) if (V.terr[1][Math.floor((body.y + ((y - body.y) * k) / d) / T) * W + Math.floor((body.x + ((x - body.x) * k) / d) / T)]) return false;
  return true;
}
function gunReach(m) {
  const s = V.structs.get(V.grid[m.l][Math.floor(body.y / T) * W + Math.floor(body.x / T)]), w = inHand(m);
  return w.range * T * (s && BUILD[s.k].post && s.done >= 1 && !w.melee ? BUILD[s.k].post.reach : 1);
}
// On a phone a grenade goes to the nearest robot, or a few steps ahead of you.
function throwNade() {
  const m = me(); stow();
  if (isTouch && m && !m.down) { const e = foe(m, NADE.reach), r = Math.round; send("i", r(body.x * 10) / 10, r(body.y * 10) / 10, r(e ? e.rx : body.x + Math.cos(m.aim) * 5 * T), r(e ? e.ry : body.y + Math.sin(m.aim) * 5 * T), 0); }
  send("n");
}
if (isTouch) {
  show("touch", true);
  {
    const n = $("moveStick"), knob = n.firstElementChild; let pid = null;
    n.style.pointerEvents = "auto"; n.style.touchAction = "none";
    const set = (e) => { const b = n.getBoundingClientRect(); let x = (e.clientX - b.left - b.width / 2) / 46, y = (e.clientY - b.top - b.height / 2) / 46; const d = Math.hypot(x, y); if (d > 1) (x /= d), (y /= d); stick = [x, y]; knob.style.transform = `translate(${x * 36}px,${y * 36}px)`; };
    n.addEventListener("pointerdown", (e) => { wake(); pid = e.pointerId; n.setPointerCapture(pid); set(e); });
    n.addEventListener("pointermove", (e) => { if (e.pointerId === pid) set(e); });
    const end = (e) => { if (e.pointerId === pid) { pid = null; stick = [0, 0]; knob.style.transform = ""; } };
    n.addEventListener("pointerup", end); n.addEventListener("pointercancel", end); n.addEventListener("lostpointercapture", end);
  }
  $("tWork").addEventListener("pointerdown", (e) => { wake(); stow(); workHeld = true; $("tWork").setPointerCapture(e.pointerId); });
  for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) $("tWork").addEventListener(t, () => (workHeld = false));
  $("tShoot").addEventListener("pointerdown", (e) => { e.preventDefault(); wake(); const m = me(); if (m?.kit) return useKit(m, kitAuto(m)); shootHeld = true; $("tShoot").setPointerCapture(e.pointerId); });
  for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) $("tShoot").addEventListener(t, () => (shootHeld = false));
  addEventListener("blur", letGo); document.addEventListener("visibilitychange", letGo);
}

let painted = "", stroke = null;
// Using the barricade or turret tool on a finished one upgrades it to its next tier.
const toolAt = (cx, cy) => { const l = me()?.l || 0, i = cy * W + cx, s = [V.over[l][i], V.grid[l][i]].map((id) => V.structs.get(id)).find((q) => q && q.done >= 1 && rootOf(q.k) === building && NEXT[q.k]); return s ? NEXT[s.k] : building; };
function placeAt(sx, sy) {
  const m = me();
  if (!m || !building) return;
  const [x, y] = R.toWorld(sx, sy), cx = Math.floor(x / T), cy = Math.floor(y / T), first = !painted;
  // One drag either places or upgrades, so a new line never spends scrap on walls it crosses.
  if (first) stroke = toolAt(cx, cy);
  const key = stroke + cx + "," + cy;
  if (painted === key) return;
  painted = key;
  if (building === "x") { placed.add("x"); return send("x", cx, cy); }
  const no = World.prototype.canPlace.call(V, m, stroke, cx, cy);
  if (!no) { placed.add(building); itemTip(stroke); send("b", stroke, cx, cy, facing(stroke, cx, cy)); V.scrap -= BUILD[stroke].cost; }
  else if (first) { play("no"); flashTip(no); }
}

// ---------- own movement: predicted here, checked by the server ----------
let dryAt = -9999, warp = -1, sentAt = 0, shotAt = 0, hammerAt = 0;
const body = { x: 0, y: 0, l: 0, air: 0, next: 0 };
// Right click works on what you point at, or else looks ahead. It is settled when you press and stays that way until you let go.
let rightJob = "";
const inHand = (m) => WEAPONS[dry(m) ? "fists" : m.gun];
const looking = (m) => rightJob === "look" && !building && !m.down && !!inHand(m).look && V.phase !== "over" && V.phase !== "won";
function rightFor(m, job) {
  if (m.kit) return "look";
  if (building || m.down || !inHand(m).look) return "work";
  if (!job || R.target(V, m.l, mouse.x, mouse.y) || (job.up && V.phase === "wave")) return "look"; // a click over your own wall mid-fight shouldn't spend scrap
  for (const h of [0, 20]) { // its foot, or the top of it
    const [x, y] = R.toWorld(mouse.x, mouse.y, h), i = Math.floor(y / T) * W + Math.floor(x / T), o = job.g || job.q || job.a;
    if (o ? Math.hypot(x - (o.rx ?? o.x), y - (o.ry ?? o.y)) < T : job.s ? V.grid[m.l][i] === job.s.id || V.over[m.l][i] === job.s.id : i === job.i) return "work";
  }
  return "look";
}
// The view's slide off its usual spot: where it is heading, and how much of it the last frame really used.
const slid = { x: 0, y: 0, usedX: 0, usedY: 0 };
function lookAhead(m, dt) {
  const gun = inHand(m), on = looking(m), tower = World.prototype.towerOf.call(V, { x: body.x, y: body.y, l: m.l });
  const { slide, zoom } = on ? sight(gun, tower ? BUILD[tower.k].post.reach : 1, innerHeight, R.near / R.back) : { slide: 0, zoom: 1 };
  const px = mouse.x - innerWidth / 2, py = mouse.y - innerHeight / 2, far = Math.hypot(px, py) || 1, pull = (slide * Math.min(1, far / (Math.min(innerWidth, innerHeight) * 0.42))) / far;
  const k = 1 - Math.exp(-dt * (on && gun.look[0] > 6 ? 13 : 20));
  slid.x += (px * pull - slid.x) * k; slid.y += (py * pull - slid.y) * k;
  const want = calm ? Math.min(1, zoom) : zoom; // reduced motion never zooms in, only out when the range needs it
  let z = R.scope + (want - R.scope) * k; if (Math.abs(z - want) < 0.002) z = want;
  if (z !== R.scope) { R.scope = z; R.lens(); }
}
function control(dt, now) {
  const m = me();
  if (!m) return;
  if (warp !== m.warp || Math.hypot(body.x - m.x, body.y - m.y) > T * 3.5) { warp = m.warp; body.x = m.x; body.y = m.y; }
  body.l = m.l; body.air -= dt;
  if (kitWish) { if (now < kitWish.until) m.kit = kitWish.on; else kitWish = null; }
  let dx = 0, dy = 0;
  if (!typing()) {
    dx = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
    dy = (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) - (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0);
  }
  if (isTouch) [dx, dy] = stick;
  const d = Math.hypot(dx, dy);
  if (d > 0.12 && V.phase !== "over" && V.phase !== "won") {
    const v = PLAYER_SPEED * (m.hungry ? 0.82 : 1) * (m.down ? 0.2 : m.kit ? 1 : WEAPONS[m.gun].walk || 1) * (looking(m) ? SLOW : 1) * dt * Math.min(1, d);
    slide(V, body, (dx / d) * v, (dy / d) * v, PLAYER_R, false, !m.down && (body.air > 0 || onTop(V, body)));
  }
  m.rx = body.x; m.ry = body.y;
  let ax, ay, fire = false, work = keys.has("KeyE") || (now < tapped && !typing()) || workHeld;
  if (isTouch) {
    const a = d > 0.12 ? Math.atan2(dy, dx) : m.aim;
    keepLock(m, now); ui.lock = locked;
    aimed = m.down || m.kit ? null : foe(m, gunReach(m), true);
    ui.aim = aimed;
    // Nobody in reach: hold fire, so no ammo is wasted, and turn toward the nearest one you could walk to.
    fire = shootHeld && !!aimed;
    const e = shootHeld && (aimed || foe(m, T * 11));
    if (e) [ax, ay] = [e.rx, e.ry]; else { const r = 36; ax = body.x + Math.cos(a) * r; ay = body.y + Math.sin(a) * r; }
    setText($("tShoot"), m.kit ? "Use" : "Shoot"); $("tShoot").classList.toggle("far", !m.kit && !aimed);
  } else {
    [ax, ay] = (!building && R.target(V, m.l, mouse.x, mouse.y)) || R.toWorld(mouse.x, mouse.y, building ? 0 : 12);
    if (building) { if (mouse.left) placeAt(mouse.x, mouse.y); }
    else fire = mouse.left && !typing();
  }
  ui.kit = m.kit && !m.down ? (isTouch ? kitAuto(m) : kitAt(m, mouse.x, mouse.y)) : null;
  if (m.kit) fire = false;
  m.aim = Math.atan2(ay - body.y, ax - body.x);
  m.inp = { ax, ay };
  // Left click also works on whatever you point at, as long as no robot is close.
  const job = World.prototype.findWork.call(V, doing(m));
  if (!mouse.right) rightJob = ""; else if (!rightJob) rightJob = rightFor(m, job);
  if (rightJob === "work") work = true;
  if (fire && !work && rightJob !== "look" && job && !job.up && !job.swap) {
    let close = false;
    for (const e of V.robots.values()) if (e.l === m.l && Math.hypot(e.rx - body.x, e.ry - body.y) < T * 9) { close = true; break; }
    const o = job.g || job.q || job.a || job.s || { x: ((job.i % W) + 0.5) * T, y: (Math.floor(job.i / W) + 0.5) * T };
    if (!close && Math.hypot(ax - o.x, ay - o.y) < T * (job.s?.k === "main" ? 1.8 : 1.1)) work = true;
  }
  // The dismantle tool breaks up rocks, trees and wrecks too, for as long as you hold it on them.
  if (building === "x" && mouse.left && job?.i !== undefined && job.i === Math.floor(ay / T) * W + Math.floor(ax / T)) work = true;
  if (now - sentAt > 48) { sentAt = now; send("i", Math.round(body.x * 10) / 10, Math.round(body.y * 10) / 10, Math.round(ax), Math.round(ay), (fire ? 1 : 0) | (work ? 2 : 0)); }
  const club = dry(m), gun = club ? "fists" : m.gun, w = WEAPONS[gun];
  if (fire && !work && !m.down && !m.load && !(m.asked && m.rl) && (!w.mag || m.mag > 0) && now - shotAt > w.cd * (m.buff.rapid ? SKILL.rapid.cd : 1) * 1000 && V.phase !== "over" && V.phase !== "won") {
    shotAt = now; if (!w.blast) play(GUNSHOT[gun][0], 0.8); shoot(m, ax, ay, gun);
    if (w.mag && !m.buff.rapid) m.mag--; // the server's count replaces this in a moment
    if (club && now - dryAt > 5000) { dryAt = now; play("empty"); flashTip("Out of ammo! Speed up the ammo press underground"); }
  }
  if (work && m.act && now - hammerAt > 240) { hammerAt = now; play(m.act && V.terr[m.l][Math.floor(m.act[1] / T) * W + Math.floor(m.act[0] / T)] ? "dig" : "hammer", 0.8); }
  hint(m, job, work);
}
function shoot(m, ax, ay, gun) {
  // Tracer only. The server decides what was hit.
  const s = V.structs.get(V.grid[m.l][Math.floor(body.y / T) * W + Math.floor(body.x / T)]), up = !!s && !!BUILD[s.k].post && s.done >= 1;
  const a = Math.atan2(ay - body.y, ax - body.x), ux = Math.cos(a), uy = Math.sin(a);
  const w = WEAPONS[gun];
  if (!calm) R.shake = Math.max(R.shake, GUNSHOT[gun][1]);
  if (w.blast) return;
  if (w.melee) { m.swungAt = performance.now(); return R.swing(m.l, body.x, body.y, 16 + (m.lift || 0), a); }
  if (w.cone || w.chain) return void R.gunfire(m, gun, a, body.x, body.y);
  if (w.pellets) { for (let n = 0; n < w.pellets; n++) { const b = a + (n / (w.pellets - 1) - 0.5) * w.spread, far = w.range * T * (up ? BUILD[s.k].post.reach : 1) * (0.8 + Math.random() * 0.2); R.shot(m, gun, a, body.x + Math.cos(b) * far, body.y + Math.sin(b) * far, body.x, body.y); } return; }
  let reach = w.range * T * (up ? BUILD[s.k].post.reach : 1);
  if (m.l) for (let d = 12; d < reach; d += 12) if (V.terr[1][Math.floor((body.y + uy * d) / T) * W + Math.floor((body.x + ux * d) / T)]) { reach = d; break; }
  if (!w.pierce) for (const e of V.robots.values()) if (e.l === m.l) { const rx = e.rx - body.x, ry = e.ry - body.y, t = rx * ux + ry * uy; if (t > 0 && t < reach && Math.abs(rx * uy - ry * ux) < e.r + 7) reach = t; }
  const b = w.spread ? a + (Math.random() - 0.5) * w.spread : a;
  R.shot(m, gun, a, body.x + Math.cos(b) * reach, body.y + Math.sin(b) * reach, body.x, body.y);
}
const ui = { calm, hint: null, ghost: null, kit: null, aim: null, lock: null };
let workAt = -9e9;
function hint(m, job, work) {
  ui.hint = null;
  const key = isTouch ? "Work" : "Hold E";
  const hatch = World.prototype.hatchNear.call(V, { x: body.x, y: body.y, l: m.l });
  if (job || workHeld) workAt = performance.now(); // it lingers a moment, so it doesn't blink between two tiles
  if (isTouch) { show("tWork", !m.down && performance.now() - workAt < 500); show("tHatch", !!hatch && !m.down); setText($("tHatch"), m.l ? "Go up" : "Go down"); }
  if (m.down || work || building) return;
  if (m.kit) {
    const o = ui.kit, q = o?.who, there = q && q !== m && (q.l === m.l || q.l === 2) && Math.hypot(q.x - body.x, q.y - body.y) < 8 * T;
    ui.hint = !o ? { s: `Aim, or tap where it should go, to use the ${SKILLS[m.role].name.toLowerCase()}`, x: body.x, y: body.y + 44 } : there ? { s: kitSays(m, o), x: q.rx ?? q.x, y: (q.ry ?? q.y) + 44 } : { s: kitSays(m, o), x: body.x, y: body.y + 56 };
    return;
  }
  if (job) {
    const s = job.s, name = s && BUILD[s.k].name.toLowerCase();
    const buried = job.i !== undefined && V.strays.some((o) => o.l === m.l && o.i === job.i);
    const verb = job.swap ? `swap your ${WEAPONS[m.gun].name.toLowerCase()} for the ${WEAPONS[job.g.k].name.toLowerCase()}` : job.g ? `pick up the ${WEAPONS[job.g.k].name.toLowerCase()}` : buried ? "dig out the gun" : job.q ? `help ${job.q.name}` : job.a ? (m.meat >= MEAT_MAX ? "nothing, your pack is full of meat" : `butcher the ${ANIMALS[job.a.k].name}`) : !s ? (TERR[V.terr[m.l][job.i]].name === "dirt" ? "dig" : V.terr[m.l][job.i] === 6 ? "chop" : V.terr[m.l][job.i] === 7 ? "break up the rock" : [11, 12, 20].includes(V.terr[m.l][job.i]) ? `knock down the ${V.terr[m.l][job.i] === 20 ? "fence" : "wall"}` : V.terr[m.l][job.i] >= 13 && V.terr[m.l][job.i] <= 16 ? `search the ${TERR[V.terr[m.l][job.i]].name}` : V.terr[m.l][job.i] >= 17 ? `take apart the ${TERR[V.terr[m.l][job.i]].name}` : `take the ${TERR[V.terr[m.l][job.i]].name}`)
      : job.up ? `upgrade to a ${BUILD[NEXT[s.k]].name.toLowerCase()} for ${BUILD[NEXT[s.k]].cost} scrap` : s.k === "breach" ? "seal the breach" : s.spark ? "fix it" : s.ruin ? `rebuild for ${Math.ceil(worth(s.k) / 2)} scrap` : s.done < 1 ? "build" : s.up ? `finish the ${BUILD[NEXT[s.k]].name.toLowerCase()}` : s.hp < s.max ? "repair" : s.k === "stove" ? `cook ${V.meat} raw meat` : s.k === "press" ? "speed up the ammo press" : s.grow >= 1 ? "harvest" : "tend the plants";
    const x = job.g ? job.g.x : job.q ? job.q.rx : job.a ? job.a.rx : s ? s.x : ((job.i % W) + 0.5) * T, y = job.g ? job.g.y : job.q ? job.q.ry : job.a ? job.a.ry : s ? s.y : (Math.floor(job.i / W) + 0.5) * T;
    // Plain dirt only gets a label for new diggers, or it would follow you everywhere.
    if (s || job.g || job.q || job.a || buried || V.terr[m.l][job.i] !== 1 || V.wave === 0) ui.hint = { s: `${job.swap && !isTouch ? "Press E" : key} to ${verb}`, x, y: y + (s?.k === "main" ? 66 : 32), name };
  }
  if (!ui.hint && hatch) ui.hint = { s: isTouch ? `Tap Go ${m.l ? "up" : "down"}` : `F to go ${m.l ? "up to the surface" : "underground"}`, x: hatch.x, y: hatch.y + (hatch.k === "main" ? 68 : 34) };
  else if (ui.hint && hatch && !isTouch && job?.s?.k === "main") ui.hint.s += ", F to go " + (m.l ? "up" : "down");
}

// ---------- main loop ----------
let last = performance.now(), hudAt = 0, toolTip = null;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (demo) runDemo(dt);
  V.tween(now, dt);
  const m = demo ? null : me();
  if (m) {
    control(dt, now);
    const lead = isTouch ? [0, 0] : [(mouse.x - innerWidth / 2) * 0.13, (mouse.y - innerHeight / 2) * 0.13], k = R.cam.l !== m.l ? 1 : Math.min(1, dt * 9);
    R.cam.l = m.l; R.cam.x -= slid.usedX; R.cam.y -= slid.usedY;
    R.cam.x += (body.x + lead[0] - R.cam.x) * k; R.cam.y += (body.y + lead[1] - R.cam.y) * k;
    lookAhead(m, dt);
    const eye = [R.cam.x, R.cam.y];
    if (Math.hypot(slid.x, slid.y) > 0.05) { const [ox, oy] = leash(eye[0] + slid.x - body.x, eye[1] + slid.y - body.y, innerWidth, innerHeight, R.zoom); R.cam.x = body.x + ox; R.cam.y = body.y + oy; }
    const PAST = 280; // how far past the map the view may go, so you are never stuck behind the panels out there
    const edge = (v, half) => (SIZE + PAST * 2 < half * 2 ? SIZE / 2 : Math.max(half - PAST, Math.min(SIZE + PAST - half, v)));
    R.cam.x = edge(R.cam.x, R.w / R.zoom / 2); R.cam.y = edge(R.cam.y, R.h / R.zoom / 2);
    const [sx, sy] = R.screen(body.x, body.y); $("clock").classList.toggle("veil", looking(m) && sy < $("clock").offsetTop + $("clock").offsetHeight + 60 && Math.abs(sx - innerWidth / 2) < 200);
    slid.usedX = R.cam.x - edge(eye[0], R.w / R.zoom / 2); slid.usedY = R.cam.y - edge(eye[1], R.h / R.zoom / 2);
    ui.ghost = null;
    if (!building) toolTip = null;
    if (building && !isTouch) { const [x, y] = R.toWorld(mouse.x, mouse.y), cx = Math.floor(x / T), cy = Math.floor(y / T); const k = mouse.left && painted ? stroke : toolAt(cx, cy); ui.ghost = { k, cx, cy, rot: k === "x" ? 0 : facing(k, cx, cy), no: k !== "x" && World.prototype.canPlace.call(V, { ...m, x: body.x, y: body.y }, k, cx, cy) }; if (NEXT[building] && k !== toolTip) itemTip(k); toolTip = k; }
  } else {
    ui.ghost = ui.hint = ui.kit = null; slid.x = slid.y = slid.usedX = slid.usedY = 0; if (R.scope !== 1) { R.scope = 1; R.lens(); }
    const c = (MID + 0.5) * T, a = now / 9000;
    if (tour) runTour(dt);
    else { R.cam.l = 0; R.cam.x = c + Math.cos(a) * 90 - (screen === "home" && innerWidth > innerHeight ? (R.w / R.zoom) * 0.17 : 0); R.cam.y = c + Math.sin(a * 1.3) * 60; }
  }
  R.frame(V, m, ui, now, dt);
  pingWheel(now);
  if (screen === "lobby" && stage && room && !tour) drawLineup(now, dt);
  if (playing() && now - hudAt > 120) { hudAt = now; hud(); }
}
window.__hatch = () => ({ card: (m) => drawCard(m, "games.peptech.dev/hold-the-hatch").toDataURL(), me: me(), x: body.x, y: body.y, l: body.l, demo, crew: room?.crew, cast: stage?.cast, V, R }); // read by the browser tests
startDemo();
go("home");
document.fonts?.load('40px "Saira Stencil One"').then(() => (V.redraw = "all"));
requestAnimationFrame(loop);
