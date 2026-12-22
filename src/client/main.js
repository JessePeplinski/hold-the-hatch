import { W, T, MID, SIZE, ROLES, ROLE_IDS, BUILD, UPGRADES, EVENTS, CALLOUTS, DIRS, PLAYER_R, PLAYER_SPEED, REACH, TERR, MAX_PLAYERS } from "../defs.js";
import { World } from "../sim.js";
import { slide } from "../grid.js";
import { View } from "./view.js";
import { Renderer, icon } from "./render.js";
import { play, wake, setMuted, isMuted, setMood } from "./audio.js";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const show = (id, on) => { $(id).hidden = !on; };
const setText = (n, s) => { if (n.textContent !== s) n.textContent = s; };

const canvasEl = $("view");
const R = new Renderer(canvasEl);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const isTouch = matchMedia("(pointer: coarse)").matches;
document.body.classList.toggle("touch", isTouch);

let V = new View(); // what is on screen: the live game, or the title-screen demo
let crew = new Map();
let room = null, ws = null, code = null, screen = "home";
let role = ROLES[store.get("hatch-role")] ? store.get("hatch-role") : ROLE_IDS[Math.floor(Math.random() * ROLE_IDS.length)];
let token = null;
try { token = sessionStorage.getItem("hatch-token"); } catch {}
if (!token) { token = crypto.randomUUID(); try { sessionStorage.setItem("hatch-token", token); } catch {} }
const send = (...m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
const me = () => V.players.get(room?.you);
const playing = () => screen === "play";

// ---------- title screen demo: the real game, played by helper bots ----------
let demo = null;
function startDemo() {
  demo = new World(Math.floor(Math.random() * 1e6));
  const names = ["Rusty", "Dot", "Gizmo", "Pickles", "Hank", "Olive", "Mabel", "Fuse", "Duke", "Moss"];
  names.forEach((n, i) => demo.addPlayer("d" + i, n, ROLE_IDS[i % 6], true));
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
    if (demo.phase === "over") return startDemo();
  }
}

// ---------- connection ----------
let retry = 0, retryTimer = 0, dead = false;
async function host() {
  $("enter").disabled = true; $("err").textContent = "";
  try {
    const r = await fetch("/api/room", { method: "POST" });
    const j = await r.json();
    if (!j.code) throw new Error(j.error);
    connect(j.code);
  } catch { $("err").textContent = "Couldn't open a shelter. Check your connection and try again."; }
  $("enter").disabled = false;
}
function connect(c) {
  wake();
  store.set("hatch-name", $("name").value.trim());
  store.set("hatch-role", role);
  code = c; dead = false;
  history.replaceState(null, "", "/" + c);
  open();
}
function open() {
  clearTimeout(retryTimer);
  const sock = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/room/${code}`);
  ws = sock;
  sock.onopen = () => { retry = 0; show("lost", false); sock.send(JSON.stringify(["hi", token, $("name").value, role])); };
  sock.onmessage = (e) => { if (ws === sock) receive(JSON.parse(e.data)); };
  sock.onclose = () => {
    if (ws !== sock || dead) return;
    if (!room && retry > 2) return leave("Couldn't reach that shelter. Try again in a moment.");
    if (retry > 14) return leave("Lost the connection to that shelter.");
    show("lost", !!room);
    retryTimer = setTimeout(open, Math.min(5000, 400 * 1.6 ** retry++));
  };
}
function leave(why) {
  dead = true; ws?.close(); ws = null; room = null;
  show("lost", false); closeDialogs();
  history.replaceState(null, "", "/");
  invited = null;
  startDemo(); go("home");
  $("err").textContent = why || "";
}
function receive(m) {
  if (m.k === "err") { if (m.fatal) leave(m.text); return; }
  if (m.k === "room") {
    const was = room?.state;
    room = m;
    crew = new Map(m.crew.map((c) => [c.id, c]));
    const mine = crew.get(m.you);
    if (mine) { role = mine.role; store.set("hatch-role", role); }
    if (m.state === "lobby") { if (was !== "lobby") { if (!demo) startDemo(); go("lobby"); } }
    drawRoom();
  } else if (m.k === "full") {
    demo = null;
    V = new View();
    R.bits = []; R.lines = []; R.text = []; R.rings = [];
    V.full(m);
    warp = -1; pick(null); feedSeen = "";
    $("feed").replaceChildren();
    go("play");
    if (m.over) finish(m.over);
  } else if (m.k === "d" && V.live && !demo) {
    const phase = V.phase, event = V.event;
    V.delta(m, crew);
    for (const f of m.F || []) { R.effect(f, V, room?.you); sound(f); }
    for (const n of m.N || []) feed(n);
    if (V.phase !== phase) phaseChanged(phase, event);
  } else if (m.k === "over") finish(m);
}

function sound([k, l, x, y, a, b, c]) {
  const m = me(), near = (px, py) => (m && l === R.cam.l ? Math.max(0, 1 - Math.hypot(px - R.cam.x, py - R.cam.y) / 720) : 0);
  if (k === "s") { if (c !== room?.you) play("shot", near(x, y) * 0.5); }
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
  show("home", name === "home"); show("lobby", name === "lobby"); show("hud", name === "play"); show("end", false);
  if (name !== "play") { show("vote", false); setMood("calm"); }
  if (name === "home") { show("codeRow", !invited); show("ownRoom", !!invited); show("invited", !!invited); $("enter").textContent = invited ? "Jump in" : "Host a shelter"; if (invited) $("invited").textContent = `You're invited to shelter ${invited}`; }
}
function closeDialogs() { for (const d of document.querySelectorAll("dialog[open]")) d.close(); }
function roleButtons(box) {
  box.replaceChildren(...ROLE_IDS.map((id) => {
    const b = el("button", { type: "button" }, el("i"), el("b", { textContent: ROLES[id].name }), el("span", { textContent: ROLES[id].perk }));
    b.style.setProperty("--c", ROLES[id].color); b.dataset.role = id;
    b.onclick = () => { wake(); play("ui"); role = id; send("role", id); store.set("hatch-role", id); markRoles(); };
    return b;
  }));
}
function markRoles() { for (const b of document.querySelectorAll("[data-role]")) b.setAttribute("aria-pressed", b.dataset.role === role); }
for (const id of ["homeRoles", "lobbyRoles", "playRoles"]) roleButtons($(id));
markRoles();
const inviteUrl = () => `${location.origin}/${code}`;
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
function drawRoom() {
  const hosting = room.host === room.you, people = room.crew.filter((c) => !c.bot).length;
  setText($("bigCode"), room.code);
  setText($("link"), inviteUrl().replace(/^https?:\/\//, ""));
  setText($("crewHead"), `Crew, ${people} of ${MAX_PLAYERS}${room.watchers ? `, ${room.watchers} waiting` : ""}`);
  $("crew").replaceChildren(...crewItems(true)); $("crew2").replaceChildren(...crewItems(true));
  setText($("target"), String(room.target));
  show("start", hosting); show("waiting", !hosting); show("less", hosting); show("more", hosting);
  show("again", hosting); show("endWait", !hosting);
  setText($("waiting"), room.you ? "Waiting for the host to start." : "The shelter is full. You'll get the next free seat.");
  setText($("invite2"), `Join at ${inviteUrl().replace(/^https?:\/\//, "")}`);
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
$("start").onclick = () => { wake(); send("start"); };
$("again").onclick = () => send("again");
$("less").onclick = () => send("crew", Math.max(0, room.target - 1));
$("more").onclick = () => send("crew", Math.min(MAX_PLAYERS, room.target + 1));
$("name").value = store.get("hatch-name") || "";
let invited = /^\/([A-Za-z]{4})$/.exec(location.pathname)?.[1].toUpperCase() || null;
$("join").onsubmit = (e) => { e.preventDefault(); if (document.activeElement === $("code") && $("code").value) return joinTyped(); invited ? connect(invited) : host(); };
const joinTyped = () => { const c = $("code").value.trim().toUpperCase(); if (/^[A-Z]{4}$/.test(c)) connect(c); else $("err").textContent = "Codes are four letters."; };
$("joinCode").onclick = joinTyped;
$("ownRoom").onclick = () => { invited = null; history.replaceState(null, "", "/"); go("home"); };

// ---------- HUD ----------
const stockIcon = (id, draw) => { const c = $(id).querySelector("canvas").getContext("2d"); c.translate(22, 22); draw(c); };
stockIcon("scrap", (c) => { c.fillStyle = "#dd9a5e"; c.beginPath(); for (let k = 0; k < 16; k++) { const a = (k / 16) * 6.283, r = k % 4 < 2 ? 17 : 12.5; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.fill(); c.fillStyle = "#14171f"; c.beginPath(); c.arc(0, 0, 6, 0, 7); c.fill(); });
stockIcon("food", (c) => { c.fillStyle = "#ff5a3c"; c.beginPath(); c.arc(0, 3, 14, 0, 7); c.fill(); c.fillStyle = "#8fce5a"; for (let k = 0; k < 5; k++) { c.save(); c.translate(0, -8); c.rotate((k - 2) * 0.75); c.beginPath(); c.ellipse(0, -5, 3, 8, 0, 0, 7); c.fill(); c.restore(); } });
stockIcon("power", (c) => icon(c, "gen", 0, 0, 1.25));

let building = null;
const bar = $("build");
let barLayer = -1;
const listFor = (l) => Object.keys(BUILD).filter((k) => BUILD[k].cost && (BUILD[k].on === 2 || BUILD[k].on === 3 || BUILD[k].on === l) && !(l === 0 && BUILD[k].on === 3));
function drawBar(l) {
  barLayer = l;
  const items = [...listFor(l), "x"];
  bar.replaceChildren(...items.map((k, i) => {
    const cv = el("canvas", { width: 72, height: 72 }), c = cv.getContext("2d");
    c.translate(36, 36); icon(c, k, 0, 0, 1.9);
    const d = BUILD[k];
    const b = el("button", { type: "button" }, el("u", { textContent: k === "x" ? "X" : (i + 1) % 10 }), cv, el("span", { textContent: d?.name || "Dismantle" }), el("em", { textContent: d ? d.cost : "" }));
    b.dataset.k = k;
    b.onclick = () => { pick(building === k ? null : k); play("ui"); };
    b.onmouseenter = () => { if (!isTouch) tip(d ? d.tip : "Take a structure down for half its scrap back."); };
    b.onmouseleave = () => tip(null);
    return b;
  }));
  if (building && !items.includes(building)) pick(null);
  markBar();
}
function markBar() { for (const b of bar.children) { b.setAttribute("aria-pressed", b.dataset.k === building); b.classList.toggle("poor", !!BUILD[b.dataset.k] && V.scrap < BUILD[b.dataset.k].cost); } }
function pick(k) { building = k; markBar(); tip(k ? (k === "x" ? "Click a structure to take it down." : BUILD[k].tip + (isTouch ? " Tap the map to place it." : "")) : null); }
let tipHold = 0;
function tip(s) { if (performance.now() < tipHold) return; show("tip", !!s); if (s) setText($("tip"), s); }
function flashTip(s) { tipHold = 0; tip(s); tipHold = performance.now() + 1400; setTimeout(() => { tipHold = 0; tip(building ? (BUILD[building]?.tip ?? null) : null); }, 1450); }

let feedSeen = "";
function feed(s) {
  if (s === feedSeen) return;
  feedSeen = s;
  const li = el("li", { textContent: s });
  $("feed").append(li);
  setTimeout(() => li.remove(), 9000);
  while ($("feed").children.length > 5) $("feed").firstChild.remove();
}
let bannerTimer = 0;
function banner(title, text, bad) {
  const b = $("banner");
  b.hidden = true; void b.offsetWidth; b.hidden = false;
  b.className = bad ? "bad" : "";
  b.firstChild.textContent = title; b.lastChild.textContent = text;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => (b.hidden = true), 3600);
}
function phaseChanged(old) {
  if (V.phase === "wave") {
    setMood("fight");
    const ev = EVENTS[V.event];
    banner(`Wave ${V.wave}`, ev ? `${ev.name}! ${ev.text}` : `Coming from the ${V.dirs.map((d) => DIRS[d].toLowerCase()).join(" and ")}`, true);
  } else if (V.phase === "rest") { setMood("calm"); banner("Still standing", "Rebuild, restock and vote on an upgrade"); }
  else setMood("off");
}
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
let lastTick = 0;
function hud() {
  const m = me();
  setText($("scrap").querySelector("b"), String(V.scrap)); setText($("food").querySelector("b"), String(V.food)); setText($("power").querySelector("b"), `${V.demand}/${V.supply}`);
  const eaters = [...V.players.values()].filter((p) => !p.away).length * 2;
  $("food").classList.toggle("bad", V.food < eaters); $("power").classList.toggle("bad", V.demand > V.supply);
  const wave = V.phase === "wave";
  setText($("phase"), wave ? `Wave ${V.wave}` : V.wave ? `Next: wave ${V.wave + 1}` : "Build!");
  const left = V.robots.size + V.queued;
  setText($("time"), wave ? `${left} left` : mmss(Math.ceil(V.timer)));
  const soon = !wave && V.timer <= 10;
  $("time").classList.toggle("soon", soon);
  if (soon && Math.ceil(V.timer) !== lastTick) { lastTick = Math.ceil(V.timer); if (lastTick) play("tick"); }
  if (V.main) { const f = V.main.hp / V.main.max; $("hatchBar").style.transform = `scaleX(${f})`; $("hatchBar").parentNode.classList.toggle("low", f < 0.35); setText($("hatchTxt"), `The Hatch ${Math.ceil(f * 100)}%`); }
  const ev = EVENTS[V.event];
  setText($("sub"), wave ? (ev ? `${ev.name}. ${ev.text}` : "Protect The Hatch") : `Robots will come from the ${V.dirs.map((d) => DIRS[d].toLowerCase()).join(", ")}${ev ? `. Forecast: ${ev.name.toLowerCase()}` : ""}`);
  show("ready", !wave && V.phase !== "over" && !!m);
  if (m) { $("ready").classList.toggle("on", !!m.ready); const r = V.ready; setText($("ready").firstChild, r && r[0] ? `Ready ${r[0]}/${r[1]} ` : "Ready up "); }
  if (m) {
    setText($("selfName"), `${m.name}, ${ROLES[m.role].name}`); $("selfName").style.color = ROLES[m.role].color;
    $("hpBar").style.transform = `scaleX(${m.hp / 100})`; $("hpBar").parentNode.classList.toggle("low", m.hp < 35);
    setText($("hpTxt"), m.down ? `Down, back in ${m.down}` : m.hungry ? `${m.hp} hungry` : String(m.hp));
    if (m.l !== barLayer) drawBar(m.l);
  }
  show("self", !!m); show("build", !!m);
  setText($("where"), R.cam.l ? "Underground" : "Surface");
  markBar();
  jobs(eaters);
  drawVote();
  R.minimap($("map"), V, m);
}
function jobs(eaters) {
  let broken = 0, sparks = 0, hurt = 0, breach = 0, frames = 0, beds = 0, ripe = 0, guns = 0, down = 0, low = 0, gens = 0;
  for (const s of V.structs.values()) {
    if (s.k === "breach") breach++; else if (s.spark) sparks++; else if (s.done < 1) s.ruin ? broken++ : frames++; else if (s.k !== "main" && s.hp < s.max * 0.6) hurt++;
    if (s.k === "garden" && s.done >= 1) { beds++; if (s.grow >= 1) ripe++; } if (s.k === "turret" || s.k === "tesla") guns++; if (s.k === "gen") gens++;
  }
  for (const p of V.players.values()) if (p.down) down++;
  for (const e of V.robots.values()) if (e.l === 1) low++;
  const out = [], n = (c, one, many) => (c === 1 ? one : many.replace("#", c));
  if (breach) out.push([n(breach, "Seal the breach underground", "Seal # breaches underground"), 1]);
  if (low) out.push([n(low, "A robot is underground", "# robots are underground"), 1]);
  if (down) out.push([n(down, "Someone is down, go help", "# people are down, go help"), 1]);
  if (V.main && V.main.hp < V.main.max * 0.5) out.push(["Weld The Hatch back together", 1]);
  if (sparks) out.push([n(sparks, "Fix the sparking generator", "Fix # sparking generators"), 1]);
  if (V.demand > V.supply) out.push(["Not enough power, build a generator", 1]);
  if (broken) out.push([n(broken, "Rebuild 1 wrecked defense", "Rebuild # wrecked defenses")]);
  if (frames) out.push([n(frames, "Finish 1 blueprint", "Finish # blueprints")]);
  if (ripe) out.push([n(ripe, "Harvest a garden bed", "Harvest # garden beds")]);
  if (hurt) out.push([n(hurt, "Repair 1 damaged defense", "Repair # damaged defenses")]);
  if (!beds) out.push(["Plant a garden bed underground"]); else if (V.food < eaters) out.push([`Grow food, ${V.food} of ${eaters} for the next wave`]);
  if (V.scrap < 30) out.push(["Dig up more scrap underground"]);
  if (!gens) out.push(["Build a generator underground"]); else if (!guns) out.push(["Wire up some turrets"]);
  for (let i = 0; i < W * W; i++) if (V.terr[0][i] === 9) { out.push(["Grab the supply drop outside"]); break; }
  const ul = $("jobs").querySelector("ul"), sig = out.slice(0, 4).map((o) => o.join()).join("|");
  show("jobs", out.length > 0);
  if (ul.dataset.sig === sig) return;
  ul.dataset.sig = sig;
  ul.replaceChildren(...out.slice(0, 4).map(([s, hot]) => el("li", { textContent: s, className: hot ? "hot" : "" })));
}
let voteSig = "", myVote = -1;
function drawVote() {
  const v = V.vote;
  show("vote", !!v && !!me());
  if (!v) { voteSig = ""; myVote = -1; return; }
  const [cards, counts, left] = v, box = $("vote").lastElementChild;
  setText($("voteLeft"), `${left}s`);
  if (voteSig !== cards.join()) {
    voteSig = cards.join();
    box.replaceChildren(...cards.map((id, i) => { const u = UPGRADES.find((q) => q.id === id), b = el("button", { type: "button" }, el("b", { textContent: u.name }), el("span", { textContent: u.text }), el("em")); b.onclick = () => { myVote = i; send("v", i); play("ui"); drawVote(); }; return b; }));
  }
  [...box.children].forEach((b, i) => { setText(b.lastChild, counts[i] === 1 ? "1 vote" : `${counts[i]} votes`); b.setAttribute("aria-pressed", myVote === i); });
}
function finish(m) {
  setMood("off"); closeDialogs();
  setTimeout(() => {
    if (room?.state === "lobby") return;
    show("end", true); show("hud", false);
    $("endTitle").textContent = m.wave <= 1 ? "The Hatch fell on wave 1" : `You held for ${m.wave - 1} wave${m.wave === 2 ? "" : "s"}`;
    $("endSub").textContent = `${m.kills} robots scrapped, ${m.wrecked} defenses wrecked. The Hatch fell on wave ${m.wave}.`;
    $("awards").replaceChildren(...m.awards.map((a) => { const li = el("li", {}, el("span", { textContent: a.title }), el("b", { textContent: a.name }), el("small", { textContent: `${a.value} ${a.unit}` })); li.style.setProperty("--c", ROLES[a.role].color); return li; }));
    const head = el("tr", {}, ...["Name", "Kills", "Built", "Repaired", "Dug", "Food", "Revives"].map((t) => el("th", { textContent: t })));
    $("rows").replaceChildren(head, ...m.rows.sort((a, b) => b.kills + b.built * 3 + b.dug / 5 - (a.kills + a.built * 3 + a.dug / 5)).map((r) => el("tr", { className: r.id === room?.you ? "me" : "" }, ...[r.name, r.kills, r.built, r.fixed, r.dug, r.food, r.revived].map((t) => el("td", { textContent: t })))));
  }, screen === "play" && !$("hud").hidden ? 2600 : 0);
}

// ---------- input ----------
const keys = new Set();
const mouse = { x: innerWidth / 2, y: innerHeight / 2, left: false, right: false };
const typing = () => /INPUT|TEXTAREA/.test(document.activeElement?.tagName) || document.querySelector("dialog[open]");
const callout = (i) => { if (CALLOUTS[i]) send("c", i); show("shout", false); };
$("shout").append(...CALLOUTS.map((s, i) => el("button", { type: "button", textContent: `${isTouch ? "" : i + 1 + "  "}${s}`, onclick: () => callout(i) })));
addEventListener("keydown", (e) => {
  if (!playing() || typing() || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === "Space" || e.code.startsWith("Arrow") || e.code === "Tab") e.preventDefault();
  if (e.repeat) return;
  wake(); keys.add(e.code);
  const n = /^Digit(\d)$/.exec(e.code)?.[1];
  if (n !== undefined) { if (!$("shout").hidden) return callout(+n - 1); const k = listFor(barLayer)[(+n + 9) % 10]; if (k) { pick(building === k ? null : k); play("ui"); } return; }
  if (e.code === "KeyF") send("f"); else if (e.code === "KeyQ") send("q"); else if (e.code === "KeyR") send("r"); else if (e.code === "KeyX") pick(building === "x" ? null : "x");
  else if (e.code === "KeyT") show("shout", $("shout").hidden); else if (e.code === "Escape") { pick(null); show("shout", false); } else if (e.code === "KeyM") toggleMute();
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => { keys.clear(); mouse.left = mouse.right = false; });
canvasEl.addEventListener("contextmenu", (e) => e.preventDefault());
canvasEl.addEventListener("pointerdown", (e) => {
  wake();
  if (!playing()) return;
  document.activeElement?.blur?.();
  mouse.x = e.clientX; mouse.y = e.clientY;
  if (e.pointerType === "touch") { if (building) placeAt(e.clientX, e.clientY); return; }
  canvasEl.setPointerCapture(e.pointerId);
  if (e.button === 0) { mouse.left = true; painted = ""; } else if (e.button === 2) mouse.right = true;
});
addEventListener("pointermove", (e) => { if (e.pointerType !== "touch") { mouse.x = e.clientX; mouse.y = e.clientY; } });
addEventListener("pointerup", (e) => { if (e.pointerType === "touch") return; if (e.button === 0) mouse.left = false; else if (e.button === 2) mouse.right = false; });
addEventListener("pointercancel", () => (mouse.left = mouse.right = false));
const toggleMute = () => { wake(); setMuted(!isMuted()); setText($("mute"), isMuted() ? "Muted" : "Sound"); };
$("mute").onclick = toggleMute; setText($("mute"), isMuted() ? "Muted" : "Sound");
$("help").onclick = () => $("helpBox").showModal(); $("crewBtn").onclick = () => $("crewBox").showModal();
$("ready").onclick = () => send("r"); $("eat").onclick = () => send("q"); $("talk").onclick = () => show("shout", $("shout").hidden); $("tHatch").onclick = () => send("f");
addEventListener("resize", () => R.resize());

const sticks = { move: [0, 0], aim: [0, 0] };
let workHeld = false;
if (isTouch) {
  show("touch", true);
  for (const [id, k] of [["moveStick", "move"], ["aimStick", "aim"]]) {
    const n = $(id), knob = n.firstElementChild; let pid = null;
    n.style.pointerEvents = "auto"; n.style.touchAction = "none";
    const set = (e) => { const b = n.getBoundingClientRect(); let x = (e.clientX - b.left - b.width / 2) / 46, y = (e.clientY - b.top - b.height / 2) / 46; const d = Math.hypot(x, y); if (d > 1) (x /= d), (y /= d); sticks[k] = [x, y]; knob.style.transform = `translate(${x * 36}px,${y * 36}px)`; };
    n.addEventListener("pointerdown", (e) => { wake(); pid = e.pointerId; n.setPointerCapture(pid); set(e); });
    n.addEventListener("pointermove", (e) => { if (e.pointerId === pid) set(e); });
    const end = (e) => { if (e.pointerId === pid) { pid = null; sticks[k] = [0, 0]; knob.style.transform = ""; } };
    n.addEventListener("pointerup", end); n.addEventListener("pointercancel", end);
  }
  $("tWork").addEventListener("pointerdown", (e) => { wake(); workHeld = true; $("tWork").setPointerCapture(e.pointerId); });
  for (const t of ["pointerup", "pointercancel"]) $("tWork").addEventListener(t, () => (workHeld = false));
}

let painted = "";
function placeAt(sx, sy) {
  const m = me();
  if (!m || !building) return;
  const [x, y] = R.toWorld(sx, sy), cx = Math.floor(x / T), cy = Math.floor(y / T), key = building + cx + "," + cy;
  if (painted === key) return;
  const first = !painted;
  painted = key;
  if (building === "x") return send("x", cx, cy);
  const no = World.prototype.canPlace.call(V, m, building, cx, cy);
  if (!no) { send("b", building, cx, cy); V.scrap -= BUILD[building].cost; }
  else if (first) { play("no"); flashTip(no); }
}

// ---------- own movement: predicted here, checked by the server ----------
let warp = -1, sentAt = 0, shotAt = 0, hammerAt = 0;
const body = { x: 0, y: 0, l: 0 };
function control(dt, now) {
  const m = me();
  if (!m) return;
  if (warp !== m.warp || Math.hypot(body.x - m.x, body.y - m.y) > T * 3.5) { warp = m.warp; body.x = m.x; body.y = m.y; }
  body.l = m.l;
  let dx = 0, dy = 0;
  if (!typing()) {
    dx = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
    dy = (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) - (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0);
  }
  if (isTouch) [dx, dy] = sticks.move;
  const d = Math.hypot(dx, dy);
  if (d > 0.12 && !m.down && V.phase !== "over") {
    const v = PLAYER_SPEED * V.boots * (m.hungry ? 0.82 : 1) * dt * Math.min(1, d);
    slide(V, body, (dx / d) * v, (dy / d) * v, PLAYER_R);
  }
  m.rx = body.x; m.ry = body.y; m.walk += (d > 0.12 ? 1 : 0) * dt * 14; m.moving = d > 0.12 ? 150 : 0;
  let ax, ay, fire = false, work = keys.has("KeyE") || mouse.right || workHeld;
  if (isTouch) {
    const [px, py] = sticks.aim, pull = Math.hypot(px, py);
    let a = pull > 0.2 ? Math.atan2(py, px) : d > 0.12 ? Math.atan2(dy, dx) : m.aim;
    fire = pull > 0.35;
    if (fire) { // gentle aim help for thumbs
      let best = 0.32;
      for (const e of V.robots.values()) if (e.l === m.l && Math.hypot(e.rx - body.x, e.ry - body.y) < T * 11) { const q = Math.atan2(e.ry - body.y, e.rx - body.x) - a, w = Math.abs(Math.atan2(Math.sin(q), Math.cos(q))); if (w < best) (best = w), (ax = e.rx), (ay = e.ry); }
    }
    if (ax === undefined) { const r = fire ? 200 : 36; ax = body.x + Math.cos(a) * r; ay = body.y + Math.sin(a) * r; }
  } else {
    [ax, ay] = R.toWorld(mouse.x, mouse.y);
    if (building) { if (mouse.left) placeAt(mouse.x, mouse.y); }
    else fire = mouse.left && !typing();
  }
  m.aim = Math.atan2(ay - body.y, ax - body.x);
  m.inp = { ax, ay };
  // Left click also works on whatever you point at, as long as no robot is close.
  const job = World.prototype.findWork.call(V, { x: body.x, y: body.y, l: m.l, inp: m.inp });
  if (fire && !work && job) {
    let close = false;
    for (const e of V.robots.values()) if (e.l === m.l && Math.hypot(e.rx - body.x, e.ry - body.y) < T * 9) { close = true; break; }
    const o = job.q || job.s || { x: ((job.i % W) + 0.5) * T, y: (Math.floor(job.i / W) + 0.5) * T };
    if (!close && Math.hypot(ax - o.x, ay - o.y) < T * (job.s?.k === "main" ? 1.8 : 1.1)) work = true;
  }
  if (now - sentAt > 48) { sentAt = now; send("i", Math.round(body.x * 10) / 10, Math.round(body.y * 10) / 10, Math.round(ax), Math.round(ay), (fire ? 1 : 0) | (work ? 2 : 0)); }
  if (fire && !work && !m.down && now - shotAt > 220 && V.phase !== "over") {
    shotAt = now; play("shot", 0.8); shoot(m, ax, ay);
  }
  if (work && m.act && now - hammerAt > 240) { hammerAt = now; play(m.act && V.terr[m.l][Math.floor(m.act[1] / T) * W + Math.floor(m.act[0] / T)] ? "dig" : "hammer", 0.8); }
  hint(m, job, work);
}
function shoot(m, ax, ay) {
  // Tracer only. The server decides what was hit.
  const s = V.structs.get(V.grid[m.l][Math.floor(body.y / T) * W + Math.floor(body.x / T)]), up = s?.k === "tower" && s.done >= 1;
  const a = Math.atan2(ay - body.y, ax - body.x), ux = Math.cos(a), uy = Math.sin(a);
  let reach = (up ? 15 : 9) * T;
  if (m.l) for (let d = 12; d < reach; d += 12) if (V.terr[1][Math.floor((body.y + uy * d) / T) * W + Math.floor((body.x + ux * d) / T)]) { reach = d; break; }
  for (const e of V.robots.values()) if (e.l === m.l) { const rx = e.rx - body.x, ry = e.ry - body.y, t = rx * ux + ry * uy; if (t > 0 && t < reach && Math.abs(rx * uy - ry * ux) < e.r + 7) reach = t; }
  const y = body.y - (up ? 26 : 0);
  R.shot(m.l, body.x + ux * 22, y + uy * 22, body.x + ux * reach, body.y + uy * reach);
  if (!calm) R.shake = Math.max(R.shake, 1.6);
}
const ui = { calm, hint: null, ghost: null };
function hint(m, job, work) {
  ui.hint = null;
  const key = isTouch ? "Work" : "Hold E";
  const hatch = World.prototype.hatchNear.call(V, { x: body.x, y: body.y, l: m.l });
  if (isTouch) { show("tHatch", !!hatch && !m.down); setText($("tHatch"), m.l ? "Go up" : "Go down"); }
  if (m.down || work || building) return;
  if (job) {
    const s = job.s, name = s && BUILD[s.k].name.toLowerCase();
    const verb = job.q ? `help ${job.q.name}` : !s ? (TERR[V.terr[m.l][job.i]].name === "dirt" ? "dig" : V.terr[m.l][job.i] === 6 ? "chop" : `take the ${TERR[V.terr[m.l][job.i]].name}`)
      : s.k === "breach" ? "seal the breach" : s.spark ? "fix it" : s.ruin ? `rebuild for ${Math.ceil(BUILD[s.k].cost / 2)} scrap` : s.done < 1 ? "build" : s.hp < s.max ? "repair" : s.grow >= 1 ? "harvest" : "tend the plants";
    const x = job.q ? job.q.rx : s ? s.x : ((job.i % W) + 0.5) * T, y = job.q ? job.q.ry : s ? s.y : (Math.floor(job.i / W) + 0.5) * T;
    // Plain dirt only gets a label for new diggers, or it would follow you everywhere.
    if (s || job.q || V.terr[m.l][job.i] !== 1 || V.wave === 0) ui.hint = { s: `${key} to ${verb}`, x, y: y + (s?.k === "main" ? 66 : 32), name };
  }
  if (!ui.hint && hatch) ui.hint = { s: `${isTouch ? "Tap Hatch" : "F"} to go ${m.l ? "up to the surface" : "underground"}`, x: hatch.x, y: hatch.y + (hatch.k === "main" ? 68 : 34) };
  else if (ui.hint && hatch && !isTouch && job?.s?.k === "main") ui.hint.s += ", F to go " + (m.l ? "up" : "down");
}

// ---------- main loop ----------
let last = performance.now(), hudAt = 0;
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
    R.cam.l = m.l;
    R.cam.x += (body.x + lead[0] - R.cam.x) * k; R.cam.y += (body.y + lead[1] - R.cam.y) * k;
    const edge = (v, half) => (SIZE + 120 < half * 2 ? SIZE / 2 : Math.max(half - 60, Math.min(SIZE + 60 - half, v)));
    R.cam.x = edge(R.cam.x, R.w / R.zoom / 2); R.cam.y = edge(R.cam.y, R.h / R.zoom / 2);
    ui.ghost = null;
    if (building && !isTouch) { const [x, y] = R.toWorld(mouse.x, mouse.y), cx = Math.floor(x / T), cy = Math.floor(y / T); ui.ghost = { k: building, cx, cy, no: building !== "x" && World.prototype.canPlace.call(V, { ...m, x: body.x, y: body.y }, building, cx, cy) }; }
  } else {
    ui.ghost = ui.hint = null;
    const c = (MID + 0.5) * T, a = now / 9000;
    R.cam.l = 0; R.cam.x = c + Math.cos(a) * 90 - (screen === "home" && innerWidth > 760 ? 40 : 0); R.cam.y = c + Math.sin(a * 1.3) * 60;
  }
  R.frame(V, m, ui, now, dt);
  if (playing() && now - hudAt > 120) { hudAt = now; hud(); }
}
window.__hatch = () => ({ x: body.x, y: body.y, l: body.l, demo, V, R }); // read by the browser tests
startDemo();
go("home");
if (invited && !isTouch) $("name").focus({ preventScroll: true });
document.fonts?.load('40px "Saira Stencil One"').then(() => (V.redraw = "all"));
requestAnimationFrame(loop);
