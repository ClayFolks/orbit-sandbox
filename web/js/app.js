import { computeOrbitalElements } from "./physics.js";
// Made by Farbod Yekta.
// Orbit Sandbox web app: canvas renderer, slingshot launching, presets, inspector, and saved scenes.
import {
  advance,
  centerOfMass,
  cloneBodies,
  createBody,
  dominantPrimary,
  formatNumber,
  mergeCollisions,
  orbitInfo,
  radiusForMass,
  recordTrails,
  removeDrift,
  slingshotVelocity,
  totalEnergy,
} from "./physics.js";

/* ---------- Free vs Pro ----------
 * Free: Solar System preset, play/pause, reset, zoom, slingshot launch of Planets only, orbital trails.
 * Pro (license key): the other 4 presets, Moon/Comet/Star launches with mass and color, single-step, gravity and
 *       speed, velocity vectors, labels, collision merging, follow center of mass, stop drift, body inspector, saved scenes.
 */
const FREE_PRESET = "solar-system";
const gate = window.ClayFolksGate;
let pro = null;
let pendingProPreset = null;
function isPro() { return !!(pro && pro.isUnlocked()); }
function unlock(feature) { if (pro) pro.requirePro(feature); }
function pill() { return gate ? " " + gate.pill : " 🔒 Pro"; }
function lockAttr(feature) { return isPro() ? "" : ' data-cf-locked="1" data-cf-feature="' + feature + '"'; }

const $ = (id) => document.getElementById(id);
const KEYS = { saved: "orbit-sandbox:saved", prefs: "orbit-sandbox:prefs" };

const state = {
  presets: [],
  settings: null,
  bodies: [],
  presetId: null,
  running: true,
  time: 0,
  gravity: 1,
  timeScale: 1,
  trails: true,
  vectors: false,
  merge: true,
  labels: true,
  follow: false,
  zoom: 1,
  cam: { x: 0, y: 0 },
  selectedId: null,
  launchKind: "planet",
  launchMass: 1,
  launchColor: "#60a5fa",
  drag: null,
  stars: [],
};

function loadJSON(key, fallback) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}
function saveJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

let toastTimer;
function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
}

async function fetchJSON(url) {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.json();
}

async function loadData() {
  const badge = $("data-badge");
  try {
    const health = await fetch("./api/health", { cache: "no-store" });
    if (health.ok && (health.headers.get("content-type") || "").includes("json")) {
      const [presets, settings] = await Promise.all([
        fetchJSON("./api/presets?full=1").then((b) => b.presets),
        fetchJSON("./api/settings"),
      ]);
      badge.textContent = "Data: REST API";
      badge.classList.add("api");
      return { presets, settings };
    }
  } catch {}
  const [presets, settings] = await Promise.all([fetchJSON("./data/presets.json"), fetchJSON("./data/settings.json")]);
  badge.textContent = "Data: bundled JSON";
  return { presets, settings };
}

function onProChange(unlocked) {
  if (unlocked && pendingProPreset) {
    const id = pendingProPreset;
    pendingProPreset = null;
    loadPreset(id, true);
  }
  if (!unlocked) {
    if (state.presetId && state.presetId !== FREE_PRESET) loadPreset(FREE_PRESET, false);
    if (state.launchKind !== "planet") {
      const pk = state.settings && state.settings.kinds.find((k) => k.id === "planet");
      state.launchKind = "planet";
      if (pk) { state.launchMass = pk.mass; state.launchColor = pk.color; }
    }
    state.selectedId = null;
  }
  renderKinds();
  renderPresets();
  renderBodies();
  renderSaved();
  syncControls();
  applyGating();
  updateInspector(true);
}

// Lock pills and disabled states for Pro-only controls.
function applyGating() {
  const locked = !isPro();
  const mark = (el, feature, on) => {
    if (!el) return;
    if (on) { el.setAttribute("data-cf-locked", "1"); el.setAttribute("data-cf-feature", feature); }
    else { el.removeAttribute("data-cf-locked"); el.removeAttribute("data-cf-feature"); }
  };
  const btn = (id, feature) => { const b = $(id); if (!b) return; if (gate) gate.markTab(b, locked); mark(b, feature, locked); };
  btn("step-btn", "Single-step");
  btn("center-btn", "Stop drift");
  btn("save-btn", "Save scene");
  const slider = (id, feature) => {
    const inp = $(id);
    if (!inp) return;
    inp.disabled = locked;
    const lab = inp.closest("label");
    mark(lab, feature, locked);
    if (lab && gate) gate.markTab(lab, locked);
  };
  slider("launch-mass", "Launch mass");
  slider("gravity", "Gravity strength");
  slider("time-scale", "Simulation speed");
  const pal = $("palette");
  mark(pal, "Launch colors", locked);
  let pp = $("palette-pill");
  if (locked && !pp) { pal.insertAdjacentHTML("afterend", '<div id="palette-pill" class="small muted" data-cf-locked="1" data-cf-feature="Launch colors">Color' + pill() + "</div>"); }
  if (!locked && pp) pp.remove();
  for (const [id, feature] of [["opt-vectors", "Velocity vectors"], ["opt-merge", "Collision merging"], ["opt-labels", "Name labels"], ["opt-follow", "Follow center of mass"]]) {
    const inp = $(id);
    const lab = inp.closest("label");
    inp.disabled = locked;
    mark(lab, feature, locked);
    if (gate) gate.markTab(lab, locked);
    if (locked) inp.checked = false;
    else inp.checked = !!state[{ "opt-vectors": "vectors", "opt-merge": "merge", "opt-labels": "labels", "opt-follow": "follow" }[id]];
  }
  const bodies = $("bodies-title");
  if (gate) gate.markTab(bodies, locked);
  const savedWrap = $("saved");
  if (gate) {
    if (locked && !savedWrap.hidden) gate.overlay(savedWrap, "Saved scenes", "Load and manage the scenes you saved.");
    else gate.removeOverlay(savedWrap);
  }
}

// ---------- Scene setup ----------
function applyPresetSettings(p) {
  const s = (p && p.settings) || {};
  const d = state.settings.defaults;
  state.gravity = s.gravity ?? d.gravity;
  state.timeScale = s.timeScale ?? d.timeScale;
  state.merge = s.merge ?? d.merge;
  state.trails = s.trails ?? d.trails;
  state.vectors = s.vectors ?? d.vectors ?? false;
  state.zoom = (p && p.view && p.view.zoom) || 1;
}

function loadPreset(id, announce) {
  const p = state.presets.find((x) => x.id === id) || state.presets[0];
  if (!p) return;
  state.presetId = p.id;
  state.bodies = cloneBodies(p.bodies);
  state.time = 0;
  state.selectedId = null;
  state.cam = { x: 0, y: 0 };
  applyPresetSettings(p);
  $("preset-desc").textContent = p.description;
  syncControls();
  renderPresets();
  renderBodies();
  if (announce) toast("Loaded " + p.name);
}

function currentScene() {
  return {
    presetId: state.presetId,
    gravity: state.gravity,
    timeScale: state.timeScale,
    merge: state.merge,
    trails: state.trails,
    bodies: state.bodies.map((b) => ({ id: b.id, name: b.name, kind: b.kind, mass: b.mass, x: b.x, y: b.y, vx: b.vx, vy: b.vy, color: b.color, radius: b.radius })),
  };
}

function loadScene(scene) {
  state.bodies = cloneBodies(scene.bodies || []);
  state.presetId = scene.presetId || null;
  state.gravity = scene.gravity ?? 1;
  state.timeScale = scene.timeScale ?? 1;
  state.merge = scene.merge ?? true;
  state.trails = scene.trails ?? true;
  state.time = 0;
  state.selectedId = null;
  syncControls();
  renderPresets();
  renderBodies();
}

// ---------- Rendering ----------
const canvas = $("space");
const ctx = canvas.getContext("2d");

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(280, Math.round(rect.width));
  const h = Math.max(280, Math.round(rect.height));
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  canvas._w = w;
  canvas._h = h;
}

function viewScale() {
  // Base scale fits ~1000 world units across the canvas width at zoom 1.
  return (canvas._w / 1000) * state.zoom;
}
function toScreen(x, y) {
  const s = viewScale();
  return [canvas._w / 2 + (x - state.cam.x) * s, canvas._h / 2 + (y - state.cam.y) * s];
}
function toWorld(px, py) {
  const s = viewScale();
  return { x: (px - canvas._w / 2) / s + state.cam.x, y: (py - canvas._h / 2) / s + state.cam.y };
}
function pointerPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function makeStars() {
  state.stars = [];
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 220; i++) state.stars.push({ x: rnd(), y: rnd(), r: rnd() * 1.3 + 0.3, a: rnd() * 0.6 + 0.25 });
}

function draw() {
  const w = canvas._w, h = canvas._h;
  const bg = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, Math.max(w, h) * 0.75);
  bg.addColorStop(0, "#0c1430");
  bg.addColorStop(1, "#02040d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  for (const st of state.stars) {
    ctx.globalAlpha = st.a;
    ctx.fillStyle = "#dbe4ff";
    ctx.beginPath();
    ctx.arc(st.x * w, st.y * h, st.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const s = viewScale();
  if (state.trails) {
    for (const b of state.bodies) {
      if (b.trail.length < 2) continue;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      b.trail.forEach((p, i) => {
        const [x, y] = toScreen(p[0], p[1]);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.globalAlpha = 0.55;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  for (const b of state.bodies) {
    const [x, y] = toScreen(b.x, b.y);
    const r = Math.max(2.5, b.radius * Math.max(0.6, Math.min(1.6, s)));
    if (b.kind === "star") {
      const glow = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * 3.2);
      glow.addColorStop(0, b.color + "cc");
      glow.addColorStop(1, b.color + "00");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, r * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = b.color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (b.kind === "planet") {
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      ctx.beginPath();
      ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    if (b.id === state.selectedId) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(x, y, r + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (state.vectors && isPro()) {
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = 1.2;
      const k = 14;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + b.vx * k, y + b.vy * k);
      ctx.stroke();
      const ang = Math.atan2(b.vy, b.vx);
      const ex = x + b.vx * k, ey = y + b.vy * k;
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex - 6 * Math.cos(ang - 0.4), ey - 6 * Math.sin(ang - 0.4));
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex - 6 * Math.cos(ang + 0.4), ey - 6 * Math.sin(ang + 0.4));
      ctx.stroke();
    }
    if (state.labels && isPro()) {
      ctx.fillStyle = "rgba(232, 236, 255, 0.85)";
      ctx.font = "12px ui-sans-serif, system-ui, sans-serif";
      ctx.fillText(b.name, x + r + 5, y - r - 3);
    }
  }

  if (state.drag && state.drag.moved) {
    const a = state.drag.startPx, bpt = state.drag.curPx;
    ctx.strokeStyle = "rgba(251, 191, 36, 0.9)";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(bpt.x, bpt.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // Predicted launch arrow (opposite to the pull).
    const lx = a.x + (a.x - bpt.x), ly = a.y + (a.y - bpt.y);
    ctx.strokeStyle = "#5eead4";
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(lx, ly);
    ctx.stroke();
    ctx.fillStyle = state.launchColor;
    ctx.beginPath();
    ctx.arc(a.x, a.y, Math.max(3, radiusForMass(state.launchMass, state.launchKind) * Math.max(0.6, Math.min(1.6, s))), 0, Math.PI * 2);
    ctx.fill();
  }
}

function updateHud() {
  $("hud-time").textContent = "t = " + state.time.toFixed(1) + " s";
  $("hud-bodies").textContent = state.bodies.length + (state.bodies.length === 1 ? " body" : " bodies");
  $("hud-energy").textContent = "E = " + formatNumber(totalEnergy(state.bodies, state.gravity).total, 1);
}

// ---------- Simulation ----------
let last = performance.now();
let uiTick = 0;
function frame(now) {
  const dtReal = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state.running && state.bodies.length) {
    const simDt = dtReal * 30 * state.timeScale;
    advance(state.bodies, simDt, state.gravity, 0.05);
    if (state.merge && isPro()) {
      const events = mergeCollisions(state.bodies);
      if (events.length) {
        toast(events[0].survivor + " absorbed " + events[0].absorbed);
        if (!state.bodies.some((b) => b.id === state.selectedId)) state.selectedId = null;
        renderBodies();
      }
    }
    if (state.trails) recordTrails(state.bodies);
    state.time += simDt;
    if (state.follow && isPro()) {
      const c = centerOfMass(state.bodies);
      state.cam.x += (c.x - state.cam.x) * 0.08;
      state.cam.y += (c.y - state.cam.y) * 0.08;
    }
  }
  // Drop bodies that flew extremely far away.
  const before = state.bodies.length;
  state.bodies = state.bodies.filter((b) => Math.hypot(b.x, b.y) < 20000);
  if (state.bodies.length !== before) renderBodies();
  draw();
  uiTick++;
  if (uiTick % 6 === 0) { updateHud(); updateInspector(); }
  requestAnimationFrame(frame);
}

// ---------- UI ----------
function setFill(input) {
  const min = +input.min, max = +input.max;
  input.style.setProperty("--fill", ((+input.value - min) / (max - min)) * 100 + "%");
}

function syncControls() {
  $("gravity").value = state.gravity;
  $("gravity-value").textContent = state.gravity.toFixed(2) + "×";
  $("time-scale").value = state.timeScale;
  $("time-scale-value").textContent = state.timeScale.toFixed(1) + "×";
  $("opt-trails").checked = state.trails;
  $("opt-vectors").checked = state.vectors;
  $("opt-merge").checked = state.merge;
  $("opt-labels").checked = state.labels;
  $("opt-follow").checked = state.follow;
  $("launch-mass").value = state.launchMass;
  $("launch-mass-value").textContent = formatNumber(state.launchMass, state.launchMass < 1 ? 2 : 1);
  for (const el of [$("gravity"), $("time-scale"), $("launch-mass")]) setFill(el);
  document.querySelectorAll(".kind").forEach((k) => k.classList.toggle("active", k.dataset.kind === state.launchKind));
  document.querySelectorAll(".swatch").forEach((k) => k.classList.toggle("active", k.dataset.color === state.launchColor));
  $("play-label").textContent = state.running ? "Pause" : "Play";
  $("play-icon").textContent = state.running ? "❚❚" : "▶";
  $("play-toggle").setAttribute("aria-pressed", String(state.running));
}

function renderPresets() {
  const wrap = $("presets");
  wrap.innerHTML = "";
  for (const p of state.presets) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "preset" + (p.id === state.presetId ? " active" : "");
    btn.dataset.preset = p.id;
    btn.innerHTML = '<span class="p-title"></span><span class="p-desc"></span>';
    const lockedP = !isPro() && p.id !== FREE_PRESET;
    if (lockedP) { btn.setAttribute("data-cf-locked", "1"); btn.setAttribute("data-cf-feature", p.name); btn.classList.add("cf-preset-locked"); }
    btn.querySelector(".p-title").textContent = (p.icon ? p.icon + " " : "") + p.name;
    if (lockedP && gate) btn.querySelector(".p-title").insertAdjacentHTML("beforeend", pill());
    btn.querySelector(".p-desc").textContent = p.description;
    btn.addEventListener("click", () => { if (!isPro() && p.id !== FREE_PRESET) { unlock(p.name); return; } loadPreset(p.id, true); });
    wrap.appendChild(btn);
  }
}

function renderKinds() {
  const wrap = $("kinds");
  wrap.innerHTML = "";
  for (const k of state.settings.kinds) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "kind";
    b.dataset.kind = k.id;
    b.setAttribute("role", "radio");
    b.textContent = k.icon + " " + k.label;
    if (!isPro() && k.id !== "planet") { b.setAttribute("data-cf-locked", "1"); b.setAttribute("data-cf-feature", k.label + " launches"); b.insertAdjacentHTML("beforeend", pill()); }
    b.addEventListener("click", () => {
      if (!isPro() && k.id !== "planet") { unlock(k.label + " launches"); return; }
      state.launchKind = k.id;
      state.launchMass = k.mass;
      state.launchColor = k.color;
      syncControls();
    });
    wrap.appendChild(b);
  }
  const pal = $("palette");
  pal.innerHTML = "";
  for (const c of state.settings.palette) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "swatch";
    b.dataset.color = c;
    b.style.background = c;
    b.setAttribute("aria-label", "Color " + c);
    b.addEventListener("click", () => { if (!isPro()) { unlock("Launch colors"); return; } state.launchColor = c; syncControls(); });
    pal.appendChild(b);
  }
}

function renderBodies() {
  const list = $("body-list");
  list.innerHTML = "";
  $("body-count").textContent = state.bodies.length;
  for (const b of state.bodies) {
    const li = document.createElement("li");
    li.className = "body-item" + (b.id === state.selectedId ? " active" : "");
    li.innerHTML = '<span class="body-dot"></span><span class="body-name"></span><span class="body-meta"></span><button class="body-del" type="button" aria-label="Remove body">✕</button>';
    li.querySelector(".body-dot").style.background = b.color;
    li.querySelector(".body-name").textContent = b.name;
    li.querySelector(".body-meta").textContent = "m " + formatNumber(b.mass, b.mass < 1 ? 3 : 1);
    li.addEventListener("click", () => { if (!isPro()) { unlock("Body inspector"); return; } state.selectedId = b.id; renderBodies(); updateInspector(true); });
    li.querySelector(".body-del").addEventListener("click", (e) => {
      e.stopPropagation();
      state.bodies = state.bodies.filter((x) => x !== b);
      if (state.selectedId === b.id) state.selectedId = null;
      renderBodies();
      updateInspector(true);
    });
    list.appendChild(li);
  }
  updateInspector(true);
}

let inspectorFor = null;
function updateInspector(force) {
  const box = $("inspector");
  const b = state.bodies.find((x) => x.id === state.selectedId);
  if (!isPro()) {
    if (inspectorFor !== "cf-locked" || force) {
      inspectorFor = "cf-locked";
      box.innerHTML = gate ? gate.panel("Body inspector", "Orbital diagnostics and editing for the selected body.") : "";
    }
    return;
  }
  if (!b) {
    if (inspectorFor !== null || force) box.innerHTML = '<p class="muted small">No body selected.</p>';
    inspectorFor = null;
    return;
  }
  const primary = dominantPrimary(b, state.bodies);
  const info = primary ? orbitInfo(b, primary, state.gravity) : null;
  if (inspectorFor !== b.id || force) {
    inspectorFor = b.id;
    box.innerHTML = '<h3></h3><dl></dl><div class="edit-row">' +
      '<label>Mass<input type="number" id="insp-mass" min="0.0001" step="any"></label>' +
      '<label>Speed<input type="number" id="insp-speed" min="0" step="any"></label>' +
      '<label>Velocity X<input type="number" id="insp-vx" step="any"></label>' +
      '<label>Velocity Y<input type="number" id="insp-vy" step="any"></label></div>';
    box.querySelector("h3").textContent = b.name;
    const bind = (id, fn) => $(id).addEventListener("change", (e) => { const v = Number(e.target.value); if (Number.isFinite(v)) fn(v); updateInspector(); });
    bind("insp-mass", (v) => { if (v > 0) { b.mass = v; b.radius = radiusForMass(v, b.kind); renderBodies(); } });
    bind("insp-vx", (v) => { b.vx = v; });
    bind("insp-vy", (v) => { b.vy = v; });
    bind("insp-speed", (v) => {
      const cur = Math.hypot(b.vx, b.vy);
      if (cur > 0 && v >= 0) { b.vx *= v / cur; b.vy *= v / cur; }
    });
  }
  const dl = box.querySelector("dl");
  const rows = [
    ["Type", b.kind],
    ["Mass", formatNumber(b.mass, 3)],
    ["Speed", formatNumber(Math.hypot(b.vx, b.vy), 3)],
  ];
  if (info) {
    rows.push(["Orbits", info.primary]);
    rows.push(["Distance", formatNumber(info.distance, 1)]);
    rows.push(["Eccentricity", formatNumber(info.eccentricity, 3)]);
    rows.push(["Period", info.period ? formatNumber(info.period, 1) + " s" : "—"]);
  }
  dl.innerHTML = rows.map(([k]) => "<dt></dt><dd></dd>").join("");
  dl.querySelectorAll("dt").forEach((dt, i) => { dt.textContent = rows[i][0]; });
  dl.querySelectorAll("dd").forEach((dd, i) => {
    if (rows[i][0] === "Type") dd.textContent = rows[i][1];
    else dd.textContent = rows[i][1];
  });
  if (info) {
    const dd = document.createElement("dd");
    const tag = document.createElement("span");
    tag.className = "tag " + info.type;
    tag.textContent = info.type;
    dd.appendChild(tag);
    const dt = document.createElement("dt");
    dt.textContent = "Orbit";
    dl.appendChild(dt);
    dl.appendChild(dd);
  }
  const active = document.activeElement;
  const set = (id, v) => { const el = $(id); if (el && el !== active) el.value = v; };
  set("insp-mass", +b.mass.toFixed(4));
  set("insp-speed", +Math.hypot(b.vx, b.vy).toFixed(4));
  set("insp-vx", +b.vx.toFixed(4));
  set("insp-vy", +b.vy.toFixed(4));
}

// ---------- Saved scenes ----------
function renderSaved() {
  const saved = loadJSON(KEYS.saved, []);
  const wrap = $("saved");
  const list = $("saved-list");
  wrap.hidden = saved.length === 0;
  list.innerHTML = "";
  saved.forEach((s, i) => {
    const li = document.createElement("li");
    const open = document.createElement("button");
    open.type = "button";
    open.textContent = s.name;
    open.addEventListener("click", () => { if (!isPro()) { unlock("Saved scenes"); return; } loadScene(s.scene); toast("Loaded " + s.name); });
    const del = document.createElement("button");
    del.type = "button";
    del.className = "del";
    del.textContent = "✕";
    del.setAttribute("aria-label", "Delete " + s.name);
    del.addEventListener("click", () => {
      const next = loadJSON(KEYS.saved, []);
      next.splice(i, 1);
      saveJSON(KEYS.saved, next);
      renderSaved();
    });
    li.append(open, del);
    list.appendChild(li);
  });
}

// ---------- Pointer interaction ----------
function hitBody(world) {
  const s = viewScale();
  let best = null, bestD = Infinity;
  for (const b of state.bodies) {
    const d = Math.hypot(b.x - world.x, b.y - world.y);
    const hitR = Math.max(b.radius, 12 / s);
    if (d <= hitR && d < bestD) { best = b; bestD = d; }
  }
  return best;
}

canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId);
  const px = pointerPos(e);
  const world = toWorld(px.x, px.y);
  const hit = hitBody(world);
  state.drag = { startPx: px, curPx: px, startWorld: world, moved: false, hit };
});
canvas.addEventListener("pointermove", (e) => {
  if (!state.drag) return;
  const px = pointerPos(e);
  state.drag.curPx = px;
  if (Math.hypot(px.x - state.drag.startPx.x, px.y - state.drag.startPx.y) > 6) state.drag.moved = true;
});
function endDrag(e) {
  const d = state.drag;
  if (!d) return;
  state.drag = null;
  if (d.hit && !d.moved) {
    if (!isPro()) { unlock("Body inspector"); return; }
    state.selectedId = d.hit.id;
    renderBodies();
    return;
  }
  if (d.hit || !d.moved) {
    if (!d.hit && !d.moved) { state.selectedId = null; renderBodies(); }
    return;
  }
  const endWorld = toWorld(d.curPx.x, d.curPx.y);
  const v = slingshotVelocity(d.startWorld, endWorld, 0.035, 12);
  if (!isPro() && state.launchKind !== "planet") {
    const pk = state.settings.kinds.find((k) => k.id === "planet");
    state.launchKind = "planet";
    if (pk) { state.launchMass = pk.mass; state.launchColor = pk.color; }
  }
  if (!isPro()) { state.launchMass = 1; }
  const count = state.bodies.filter((b) => b.kind === state.launchKind).length + 1;
  const body = createBody({
    kind: state.launchKind,
    mass: state.launchMass,
    x: d.startWorld.x,
    y: d.startWorld.y,
    vx: v.vx,
    vy: v.vy,
    color: state.launchColor,
    name: state.launchKind[0].toUpperCase() + state.launchKind.slice(1) + " " + count,
  });
  state.bodies.push(body);
  state.selectedId = body.id;
  state.presetId = null;
  renderPresets();
  renderBodies();
}
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", () => { state.drag = null; });
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
  state.zoom = Math.min(6, Math.max(0.2, state.zoom * factor));
}, { passive: false });

// ---------- Controls ----------
function bindControls() {
  $("play-toggle").addEventListener("click", () => { state.running = !state.running; syncControls(); });
  $("step-btn").addEventListener("click", () => {
    if (!isPro()) { unlock("Single-step"); return; }
    state.running = false;
    advance(state.bodies, 1 * state.timeScale, state.gravity, 0.05);
    if (state.merge && isPro()) mergeCollisions(state.bodies);
    if (state.trails) recordTrails(state.bodies);
    state.time += state.timeScale;
    syncControls();
    renderBodies();
  });
  $("reset-btn").addEventListener("click", () => {
    if (!isPro() && state.presetId && state.presetId !== FREE_PRESET) { loadPreset(FREE_PRESET, false); toast("Reset"); return; }
    if (state.presetId) loadPreset(state.presetId, false);
    else { state.bodies = []; renderBodies(); }
    toast("Reset");
  });
  $("clear-btn").addEventListener("click", () => {
    state.bodies = [];
    state.selectedId = null;
    state.presetId = null;
    state.time = 0;
    $("preset-desc").textContent = "Empty space. Press and drag to launch a body with the slingshot.";
    renderPresets();
    renderBodies();
  });
  $("zoom-in").addEventListener("click", () => { state.zoom = Math.min(6, state.zoom * 1.2); });
  $("zoom-out").addEventListener("click", () => { state.zoom = Math.max(0.2, state.zoom / 1.2); });
  $("gravity").addEventListener("input", (e) => { if (!isPro()) { syncControls(); return; } state.gravity = +e.target.value; syncControls(); });
  $("time-scale").addEventListener("input", (e) => { if (!isPro()) { syncControls(); return; } state.timeScale = +e.target.value; syncControls(); });
  $("launch-mass").addEventListener("input", (e) => { if (!isPro()) { syncControls(); return; } state.launchMass = +e.target.value; syncControls(); });
  const toggles = { "opt-trails": "trails", "opt-vectors": "vectors", "opt-merge": "merge", "opt-labels": "labels", "opt-follow": "follow" };
  for (const [id, key] of Object.entries(toggles)) {
    $(id).addEventListener("change", (e) => {
      if (!isPro() && key !== "trails") { unlock("This visual option"); syncControls(); return; }
      state[key] = e.target.checked;
      if (key === "trails" && !state.trails) state.bodies.forEach((b) => { b.trail = []; });
    });
  }
  $("center-btn").addEventListener("click", () => { if (!isPro()) { unlock("Stop drift"); return; } removeDrift(state.bodies); toast("Center-of-mass drift removed"); });
  $("clear-trails-btn").addEventListener("click", () => { state.bodies.forEach((b) => { b.trail = []; }); });
  $("save-btn").addEventListener("click", () => {
    if (!isPro()) { unlock("Saved scenes"); return; }
    if (!state.bodies.length) { toast("Add at least one body before saving."); return; }
    const saved = loadJSON(KEYS.saved, []);
    saved.unshift({ name: "Scene " + (saved.length + 1) + " · " + state.bodies.length + " bodies", scene: currentScene() });
    saveJSON(KEYS.saved, saved.slice(0, 12));
    renderSaved();
    toast("Scene saved");
  });
  window.addEventListener("resize", resizeCanvas);
  window.addEventListener("keydown", (e) => {
    if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.code === "Space") { e.preventDefault(); state.running = !state.running; syncControls(); }
  });
}

async function init() {
  makeStars();
  resizeCanvas();
  try {
    const data = await loadData();
    state.presets = data.presets;
    state.settings = data.settings;
  } catch (err) {
    $("data-badge").textContent = "Data failed to load";
    return;
  }
  const d = state.settings.defaults;
  state.launchKind = d.launchKind;
  state.launchMass = d.launchMass;
  state.labels = d.labels;
  state.follow = d.followCenter;
  if (window.ClayFolksPro && window.ClayFolksProConfig) {
    const cfg = window.ClayFolksProConfig;
    pro = window.ClayFolksPro.init({
      app: cfg.slug, buyAppUrl: cfg.buyAppUrl, buyAllUrl: cfg.buyAllUrl,
      freeLabel: "Free · Solar System",
      onChange: function (st) { onProChange(st.unlocked); }
    });
  }
  document.addEventListener("click", function (e) {
    const el = e.target.closest && e.target.closest("[data-cf-locked]");
    if (el && !isPro()) { e.preventDefault(); e.stopPropagation(); unlock(el.getAttribute("data-cf-feature") || "This"); }
  }, true);
  renderKinds();
  bindControls();
  let wanted = new URLSearchParams(location.search).get("preset");
  if (wanted && !isPro() && wanted !== FREE_PRESET && state.presets.some((p) => p.id === wanted)) {
    pendingProPreset = wanted;
    wanted = FREE_PRESET;
  }
  loadPreset(wanted || state.presets[0].id, false);
  renderSaved();
  applyGating();
  updateInspector(true);
  if (pendingProPreset) {
    const pp = state.presets.find((p) => p.id === pendingProPreset);
    setTimeout(() => unlock(pp ? pp.name : "This preset"), 300);
  }
  requestAnimationFrame((t) => { last = t; frame(t); });
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}

init();

// ---------- v2 Time-Warp Quick Buttons, Telemetry & Shortcuts ----------
(function wireOsV2() {
  const speedSlider = document.getElementById("time-scale");
  document.querySelectorAll(".warp-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const w = btn.getAttribute("data-warp");
      document.querySelectorAll(".warp-btn").forEach(b => b.classList.toggle("active", b === btn));
      if (speedSlider) {
        speedSlider.value = w;
        speedSlider.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
  });
  document.addEventListener("keydown", (e) => {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT")) return;
    if (e.code === "Space") { e.preventDefault(); document.getElementById("play-toggle")?.click(); }
    else if (e.key === ".") { document.getElementById("step-btn")?.click(); }
    else if (e.key === "r" || e.key === "R") { document.getElementById("reset-btn")?.click(); }
    else if (e.key === "+" || e.key === "=") { document.getElementById("zoom-in")?.click(); }
    else if (e.key === "-") { document.getElementById("zoom-out")?.click(); }
  });
  setInterval(() => {
    const hud = document.getElementById("hud-telemetry");
    if (!hud || typeof state === "undefined" || !state.bodies || state.bodies.length < 2) return;
    const sorted = state.bodies.slice().sort((a, b) => b.mass - a.mass);
    const primary = sorted[0];
    const target = state.bodies.find(b => b.id === state.selectedId && b !== primary) || sorted[1];
    const el = computeOrbitalElements(target, primary, state.G || 1);
    if (!el) return;
    hud.textContent = el.bound
      ? "r_p " + el.periapsis + " · r_a " + el.apoapsis + " · e " + el.eccentricity + " · T " + el.period + "s"
      : "Unbound · e " + el.eccentricity + " · v " + el.speed;
  }, 400);
})();
