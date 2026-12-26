// Made by Farbod Yekta.
// Orbital Mechanics & Astrodynamics Workbench - UI, renderer and simulation loop.
import * as A from "./astro-core.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const AU = 1.495978707e8;
const DAY = 86400;
const B = A.BODIES;

/* ---------------- presets ---------------- */
function circular(primary, radius, angle = 0, retro = false) {
  const v = Math.sqrt(primary.mu / radius) * (retro ? -1 : 1);
  return { x: primary.x + radius * Math.cos(angle), y: primary.y + radius * Math.sin(angle), vx: primary.vx - v * Math.sin(angle), vy: primary.vy + v * Math.cos(angle) };
}
function fromElements(primary, el) {
  const s = A.stateFromElements({ ...el, mu: primary.mu });
  return { x: primary.x + s.rx, y: primary.y + s.ry, vx: primary.vx + s.vx, vy: primary.vy + s.vy };
}
const body = (name, ref, st, extra = {}) => ({ name, mu: ref ? ref.mu : 0, radius: ref ? ref.radius : 1, color: ref ? ref.color : "#e5685c", ...st, ...extra });

export const PRESETS = [
  {
    id: "leo", name: "LEO · 400 km (ISS-class)", free: true, group: "Earth orbits", dt: 5, view: 14000,
    desc: "A 400 km circular low Earth orbit. Period ≈ 92.6 min, speed ≈ 7.67 km/s. Compare the integrators against the exact Kepler propagator.",
    build() { const earth = body("Earth", B.earth, { x: 0, y: 0, vx: 0, vy: 0 }, { fixed: true }); return [earth, body("Satellite", null, circular(earth, B.earth.radius + 400), { color: "#e5685c", radius: 50 })]; },
    select: 1,
  },
  {
    id: "geo", name: "GEO · geostationary", free: false, group: "Earth orbits", dt: 30, view: 90000,
    desc: "Geostationary orbit at 42,164 km radius (35,786 km altitude). Period equals one sidereal day (23 h 56 min).",
    build() { const earth = body("Earth", B.earth, { x: 0, y: 0, vx: 0, vy: 0 }, { fixed: true }); return [earth, body("GEO satellite", null, circular(earth, 42164), { radius: 80 })]; },
    select: 1,
  },
  {
    id: "molniya", name: "Molniya · e = 0.74", free: false, group: "Earth orbits", dt: 10, view: 60000,
    desc: "Highly elliptical 12-hour Molniya orbit: perigee ≈ 527 km altitude, apogee ≈ 39,800 km. The satellite lingers near apogee.",
    build() { const earth = body("Earth", B.earth, { x: 0, y: 0, vx: 0, vy: 0 }, { fixed: true }); return [earth, body("Molniya", null, fromElements(earth, { a: 26560, e: 0.74, nu: Math.PI, argPeriapsis: -Math.PI / 2 }), { radius: 80 })]; },
    select: 1,
  },
  {
    id: "gto", name: "GTO · transfer ellipse", free: false, group: "Earth orbits", dt: 10, view: 60000,
    desc: "Geostationary transfer orbit from a 250 km perigee to GEO apogee, the trajectory after the departure burn.",
    build() { const earth = body("Earth", B.earth, { x: 0, y: 0, vx: 0, vy: 0 }, { fixed: true }); const rp = B.earth.radius + 250, ra = 42164; return [earth, body("GTO stage", null, fromElements(earth, { a: (rp + ra) / 2, e: (ra - rp) / (ra + rp), nu: 0, argPeriapsis: 0 }), { radius: 80 })]; },
    select: 1,
  },
  {
    id: "earth-moon", name: "Earth–Moon system", free: false, group: "Multi-body", dt: 120, view: 520000,
    desc: "Earth and Moon orbiting their barycenter (Moon at 384,400 km), plus a spacecraft on a free-return-style translunar ellipse.",
    build() {
      const d = 384400, mt = B.earth.mu + B.moon.mu;
      const vrel = Math.sqrt(mt / d);
      const earth = body("Earth", B.earth, { x: -d * B.moon.mu / mt, y: 0, vx: 0, vy: -vrel * B.moon.mu / mt });
      const moon = body("Moon", B.moon, { x: d * B.earth.mu / mt, y: 0, vx: 0, vy: vrel * B.earth.mu / mt });
      const rp = B.earth.radius + 300, ra = d * 1.02;
      const sc = fromElements(earth, { a: (rp + ra) / 2, e: (ra - rp) / (ra + rp), nu: 0, argPeriapsis: 0.35 });
      return [earth, moon, body("Translunar craft", null, sc, { radius: 1500, color: "#e5685c" })];
    },
    select: 2,
  },
  {
    id: "inner", name: "Inner Solar System", free: false, group: "Multi-body", dt: 3600, view: 2.0 * AU,
    desc: "Sun, Mercury, Venus, Earth and Mars on their mean circular orbits, integrated as a full N-body system.",
    build() {
      const sun = body("Sun", B.sun, { x: 0, y: 0, vx: 0, vy: 0 });
      const mk = (name, ref, aAU, ang) => body(name, ref, circular(sun, aAU * AU, ang));
      return [sun, mk("Mercury", B.mercury, 0.387, 0.4), mk("Venus", B.venus, 0.723, 2.1), mk("Earth", B.earth, 1.0, 3.6), mk("Mars", B.mars, 1.524, 5.2)];
    },
    select: 3,
  },
  {
    id: "binary-l4", name: "Binary star with L4/L5 trojans", free: false, group: "Multi-body", dt: 600, view: 1.6 * AU,
    desc: "Two equal-mass stars (0.5 solar masses each, 1 AU apart) with massless test particles near the triangular Lagrange points L4 and L5, which librate around the stable equilibria.",
    build() {
      const mu = B.sun.mu / 2, d = AU;
      const omega = Math.sqrt(2 * mu / (d * d * d));
      const star = (name, x) => ({ name, mu, radius: 300000, color: "#e3b341", x, y: 0, vx: 0, vy: omega * x });
      const s1 = star("Star A", -d / 2), s2 = star("Star B", d / 2);
      const l4 = { name: "L4 trojan", mu: 0, radius: 20000, color: "#3fb27f", x: 0.02 * d, y: (Math.sqrt(3) / 2) * d * 1.03, vx: -omega * (Math.sqrt(3) / 2) * d, vy: 0 };
      const l5 = { name: "L5 trojan", mu: 0, radius: 20000, color: "#b48cff", x: -0.03 * d, y: -(Math.sqrt(3) / 2) * d * 0.97, vx: omega * (Math.sqrt(3) / 2) * d, vy: 0 };
      return [s1, s2, l4, l5];
    },
    select: 2,
  },
];

/* ---------------- state ---------------- */
let pro = null;
const isPro = () => !!(pro && pro.isUnlocked());
const S = {
  preset: PRESETS[0], bodies: [], initial: null, t: 0, running: true, method: "verlet", dt: 5, warp: 60,
  frame: "inertial", selected: 1, view: "simulation",
  cam: { cx: 0, cy: 0, scale: 1 }, trails: [], log: [], burns: [], undo: null,
  record: true, sampleEvery: 60, nextSample: 0, energy0: 0, steps: 0,
  opts: { trails: true, orbits: true, vectors: false, grid: true, labels: true },
};
const WARPS = [
  [1, "1× (real time)"], [10, "10×"], [60, "60× · 1 min/s"], [300, "300×"], [600, "600×"], [1800, "1,800×"], [3600, "3,600× · 1 h/s"],
  [21600, "21,600×"], [86400, "86,400× · 1 day/s"], [604800, "7 days/s"], [2592000, "30 days/s"],
];

let toastTimer;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2400); }
const clone = (bs) => bs.map((b) => ({ ...b }));

/* ---------------- scenario management ---------------- */
function loadPreset(p) {
  S.preset = p;
  S.bodies = p.build();
  S.initial = clone(S.bodies);
  S.t = 0; S.steps = 0; S.dt = p.dt; S.selected = p.select ?? 1;
  S.trails = S.bodies.map(() => []);
  S.log = []; S.burns = []; S.undo = null; S.nextSample = 0;
  S.energy0 = A.totalEnergy(S.bodies);
  if (S.method === "kepler" && !keplerApplicable()) S.method = "verlet";
  fitView();
  syncControls();
  renderAll();
}
function resetScenario() {
  S.bodies = clone(S.initial);
  S.t = 0; S.steps = 0; S.trails = S.bodies.map(() => []); S.log = []; S.burns = []; S.undo = null; S.nextSample = 0;
  S.energy0 = A.totalEnergy(S.bodies);
  renderAll();
}
function keplerApplicable() {
  const massive = S.bodies.filter((b) => b.mu > 0);
  return massive.length === 1;
}

function frameOrigin() {
  if (S.frame === "barycenter") { const c = A.barycenter(S.bodies); return { x: c.x, y: c.y }; }
  if (S.frame === "body" && S.bodies[S.selected]) { const b = S.bodies[S.selected]; return { x: b.x, y: b.y }; }
  return { x: 0, y: 0 };
}

/* ---------------- integration ---------------- */
function advance(simSeconds) {
  if (!(simSeconds > 0)) return;
  const maxSteps = 4000;
  let n = Math.max(1, Math.ceil(simSeconds / S.dt));
  if (n > maxSteps) n = maxSteps;
  const h = simSeconds / n > S.dt ? S.dt : simSeconds / n;
  const count = Math.min(maxSteps, Math.max(1, Math.round(simSeconds / h)));
  const stepH = simSeconds / count > S.dt * 4 ? S.dt : simSeconds / count;
  const total = Math.min(count, maxSteps);
  for (let i = 0; i < total; i++) {
    integrate(stepH);
    S.t += stepH;
    S.steps++;
    recordTrails();
    if (S.record && S.t >= S.nextSample - 1e-9) { sample(); S.nextSample = S.t + S.sampleEvery; }
  }
}
function integrate(h) {
  if (S.method === "kepler" && keplerApplicable()) {
    const pi = S.bodies.findIndex((b) => b.mu > 0);
    const P = S.bodies[pi];
    for (let i = 0; i < S.bodies.length; i++) {
      if (i === pi) continue;
      const b = S.bodies[i];
      const rel = A.keplerPropagate({ rx: b.x - P.x, ry: b.y - P.y, vx: b.vx - P.vx, vy: b.vy - P.vy }, h, P.mu);
      b.x = P.x + rel.rx; b.y = P.y + rel.ry; b.vx = P.vx + rel.vx; b.vy = P.vy + rel.vy;
    }
    return;
  }
  A.step(S.bodies, h, S.method === "rk4" ? "rk4" : "verlet");
}
function recordTrails() {
  const o = frameOrigin();
  S.bodies.forEach((b, i) => {
    const tr = S.trails[i] || (S.trails[i] = []);
    const last = tr[tr.length - 1];
    if (!last || Math.hypot(b.x - last.wx, b.y - last.wy) * S.cam.scale > 1.5) tr.push({ wx: b.x, wy: b.y });
    if (tr.length > 3000) tr.splice(0, tr.length - 3000);
  });
}
/** Reference body for orbital elements: the dominant attractor, unless this body is itself the most massive (then its heaviest companion). */
function referenceIndex(i) {
  const b = S.bodies[i];
  let heaviest = -1;
  S.bodies.forEach((o, j) => { if (j !== i && o.mu > 0 && (heaviest < 0 || o.mu > S.bodies[heaviest].mu)) heaviest = j; });
  if (b.mu > 0 && heaviest >= 0 && S.bodies[heaviest].mu < b.mu) return heaviest;
  const pi = A.dominantPrimary(S.bodies, i);
  return pi >= 0 ? pi : heaviest;
}
function elementsOf(i) {
  const b = S.bodies[i];
  const pi = referenceIndex(i);
  if (pi < 0) return null;
  const P = S.bodies[pi];
  const mu = P.mu + b.mu;
  const el = A.elementsFromState({ rx: b.x - P.x, ry: b.y - P.y, vx: b.vx - P.vx, vy: b.vy - P.vy }, mu);
  return { el, primary: P, pi, mu };
}
function sample() {
  S.bodies.forEach((b, i) => {
    const e = elementsOf(i);
    S.log.push({
      t_s: S.t, body: b.name, x_km: b.x, y_km: b.y, vx_km_s: b.vx, vy_km_s: b.vy,
      primary: e ? e.primary.name : "", r_km: e ? e.el.r : 0, speed_km_s: e ? e.el.v : 0,
      sma_km: e ? e.el.a : 0, eccentricity: e ? e.el.e : 0, periapsis_km: e ? e.el.periapsis : 0,
      apoapsis_km: e ? e.el.apoapsis : 0, period_s: e ? e.el.period : 0, specific_energy_km2_s2: e ? e.el.energy : 0,
      idx: i,
    });
  });
  if (S.log.length > 20000) S.log.splice(0, S.log.length - 20000);
}

/* ---------------- canvas ---------------- */
const canvas = $("#sim");
const ctx = canvas.getContext("2d");
let cssW = 800, cssH = 500;
function resizeCanvas() {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  cssW = Math.max(200, rect.width); cssH = Math.max(200, rect.height);
  canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
function fitView() {
  resizeCanvas();
  const o = frameOrigin();
  let ext = 0;
  for (const b of S.bodies) ext = Math.max(ext, Math.hypot(b.x - o.x, b.y - o.y) + b.radius);
  // include apoapsis of selection for eccentric orbits
  const e = elementsOf(S.selected);
  if (e && Number.isFinite(e.el.apoapsis) && S.bodies.length <= 3) ext = Math.max(ext, e.el.apoapsis * 0.9);
  if (!ext) ext = S.preset.view;
  S.cam.cx = 0; S.cam.cy = 0;
  S.cam.scale = (Math.min(cssW, cssH) * 0.42) / ext;
}
const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

function niceStep(raw) {
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
}
function fmtScale(km) {
  if (km >= 0.01 * AU && km >= 1e6) return +(km / AU).toPrecision(3) + " AU";
  if (km >= 1e6) return +(km / 1e6).toPrecision(3) + "M km";
  return +km.toPrecision(3) + " km";
}

function draw() {
  const dark = document.documentElement.dataset.theme !== "light";
  const bg = dark ? "#0b0f15" : "#f7f9fb";
  const grid = dark ? "rgba(148,163,184,.13)" : "rgba(30,41,59,.12)";
  const axis = dark ? "rgba(148,163,184,.32)" : "rgba(30,41,59,.3)";
  const text = cssVar("--text"), muted = cssVar("--muted");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, cssW, cssH);
  const o = frameOrigin();
  const sc = S.cam.scale;
  const X = (wx) => cssW / 2 + (wx - o.x - S.cam.cx) * sc;
  const Y = (wy) => cssH / 2 - (wy - o.y - S.cam.cy) * sc;

  if (S.opts.grid) {
    const step = niceStep(90 / sc);
    const x0 = o.x + S.cam.cx - cssW / 2 / sc, x1 = o.x + S.cam.cx + cssW / 2 / sc;
    const y0 = o.y + S.cam.cy - cssH / 2 / sc, y1 = o.y + S.cam.cy + cssH / 2 / sc;
    ctx.lineWidth = 1;
    ctx.font = "10.5px ui-sans-serif, system-ui, sans-serif";
    for (let gx = Math.ceil(x0 / step) * step; gx <= x1; gx += step) {
      const px = Math.round(X(gx)) + 0.5;
      ctx.strokeStyle = Math.abs(gx) < step / 2 ? axis : grid;
      ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, cssH); ctx.stroke();
    }
    for (let gy = Math.ceil(y0 / step) * step; gy <= y1; gy += step) {
      const py = Math.round(Y(gy)) + 0.5;
      ctx.strokeStyle = Math.abs(gy) < step / 2 ? axis : grid;
      ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(cssW, py); ctx.stroke();
    }
    // scale bar
    const barKm = niceStep(110 / sc);
    const barPx = barKm * sc;
    ctx.strokeStyle = text; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(cssW - 20 - barPx, cssH - 22); ctx.lineTo(cssW - 20, cssH - 22); ctx.moveTo(cssW - 20 - barPx, cssH - 27); ctx.lineTo(cssW - 20 - barPx, cssH - 17); ctx.moveTo(cssW - 20, cssH - 27); ctx.lineTo(cssW - 20, cssH - 17); ctx.stroke();
    ctx.fillStyle = text; ctx.textAlign = "right"; ctx.fillText(fmtScale(barKm), cssW - 20, cssH - 31);
  }

  // trails (stored in world coordinates)
  if (S.opts.trails) {
    S.bodies.forEach((b, i) => {
      const tr = S.trails[i]; if (!tr || tr.length < 2) return;
      ctx.strokeStyle = b.color; ctx.globalAlpha = 0.55; ctx.lineWidth = 1.2;
      ctx.beginPath();
      tr.forEach((p, k) => { const px = X(p.wx), py = Y(p.wy); if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); });
      ctx.stroke(); ctx.globalAlpha = 1;
    });
  }

  // osculating orbit of selection
  if (S.opts.orbits) {
    const e = elementsOf(S.selected);
    if (e && e.el.e < 1) {
      const P = e.primary;
      ctx.strokeStyle = muted; ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
      ctx.beginPath();
      for (let k = 0; k <= 240; k++) {
        const st = A.stateFromElements({ a: e.el.a, e: e.el.e, nu: (k / 240) * 2 * Math.PI, argPeriapsis: e.el.argPeriapsis, mu: e.mu });
        const px = X(P.x + st.rx), py = Y(P.y + st.ry);
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke(); ctx.setLineDash([]);
      // apsides
      for (const [nu, lab] of [[0, "Pe"], [Math.PI, "Ap"]]) {
        const st = A.stateFromElements({ a: e.el.a, e: e.el.e, nu, argPeriapsis: e.el.argPeriapsis, mu: e.mu });
        const px = X(P.x + st.rx), py = Y(P.y + st.ry);
        ctx.fillStyle = muted; ctx.beginPath(); ctx.arc(px, py, 2.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillText(lab, px + 5, py - 5);
      }
    }
  }

  // vectors
  if (S.opts.vectors) {
    const b = S.bodies[S.selected];
    const e = elementsOf(S.selected);
    if (b && e) {
      const P = e.primary;
      const bx = X(b.x), by = Y(b.y);
      arrow(bx, by, bx + b.vx * 40 / Math.max(1e-9, Math.hypot(b.vx, b.vy)) * 1.6, by - b.vy * 40 / Math.max(1e-9, Math.hypot(b.vx, b.vy)) * 1.6, "#3fb27f", "v");
      arrow(X(P.x), Y(P.y), bx, by, "#d9a441", "r");
    }
  }

  // bodies
  ctx.font = "11.5px ui-sans-serif, system-ui, sans-serif";
  S.bodies.forEach((b, i) => {
    const px = X(b.x), py = Y(b.y);
    const r = Math.max(b.mu > 0 ? 4 : 3, Math.min(40, b.radius * sc));
    ctx.fillStyle = b.color;
    ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
    if (i === S.selected) { ctx.strokeStyle = text; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(px, py, r + 4, 0, Math.PI * 2); ctx.stroke(); }
    if (S.opts.labels) { ctx.fillStyle = text; ctx.textAlign = "left"; ctx.fillText(b.name, px + r + 6, py - r - 2); }
  });
}
function arrow(x0, y0, x1, y1, color, label) {
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  const a = Math.atan2(y1 - y0, x1 - x0);
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - 7 * Math.cos(a - 0.4), y1 - 7 * Math.sin(a - 0.4)); ctx.lineTo(x1 - 7 * Math.cos(a + 0.4), y1 - 7 * Math.sin(a + 0.4)); ctx.closePath(); ctx.fill();
  ctx.fillText(label, x1 + 5, y1 - 5);
}

/* ---------------- panels ---------------- */
const f = (n, d = 3) => (Number.isFinite(n) ? n.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: 0 }) : "∞");

function renderHud() {
  const b = S.bodies[S.selected];
  const e = elementsOf(S.selected);
  if (!b || !e) { $("#hud").innerHTML = ""; return; }
  const el = e.el;
  const R = e.primary.radius;
  const rows = [
    ["Reference", e.primary.name],
    ["Semi-major axis a", A.fmtDistance(el.a)],
    ["Eccentricity e", el.e.toFixed(5)],
    ["Periapsis radius", A.fmtDistance(el.periapsis) + (el.periapsis > R ? " (" + A.fmtDistance(el.periapsis - R) + " alt.)" : "")],
    ["Apoapsis radius", el.e < 1 ? A.fmtDistance(el.apoapsis) : "∞"],
    ["Orbital period", A.fmtDuration(el.period)],
    ["Specific energy ε", el.energy.toExponential(4) + " km²/s²"],
    ["Velocity", A.fmtVel(el.v)],
    ["Radius", A.fmtDistance(el.r)],
  ];
  $("#hud").innerHTML = `<div class="hud-title"><span>${esc(b.name)}</span><span>${esc(el.type)}${el.retrograde ? " · retrograde" : ""}</span></div><dl>` + rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("") + "</dl>";
  $("#viewScale").textContent = "1 px = " + fmtScale(1 / S.cam.scale);
}

function renderElements() {
  const t = $("#elementsTable");
  const head = "<thead><tr><th>Body</th><th>Reference</th><th>Type</th><th class=\"num\">a</th><th class=\"num\">e</th><th class=\"num\">Periapsis</th><th class=\"num\">Apoapsis</th><th class=\"num\">Period</th><th class=\"num\">ε (km²/s²)</th><th class=\"num\">|h| (km²/s)</th><th class=\"num\">Speed</th><th class=\"num\">True anomaly</th></tr></thead>";
  const rows = S.bodies.map((b, i) => {
    const e = elementsOf(i); if (!e) return "";
    const el = e.el;
    return `<tr class="${i === S.selected ? "best" : ""}" data-sel="${i}"><td><span class="mode-name"><span class="swatch" style="background:${b.color}"></span>${esc(b.name)}</span></td><td>${esc(e.primary.name)}</td><td>${el.type}</td><td class="num">${A.fmtDistance(el.a)}</td><td class="num">${el.e.toFixed(5)}</td><td class="num">${A.fmtDistance(el.periapsis)}</td><td class="num">${el.e < 1 ? A.fmtDistance(el.apoapsis) : "∞"}</td><td class="num">${A.fmtDuration(el.period)}</td><td class="num">${el.energy.toExponential(4)}</td><td class="num">${Math.abs(el.h).toExponential(4)}</td><td class="num">${A.fmtVel(el.v)}</td><td class="num">${(el.trueAnomaly * 180 / Math.PI).toFixed(2)}°</td></tr>`;
  }).join("");
  t.innerHTML = head + "<tbody>" + rows + "</tbody>";
  const e = elementsOf(S.selected);
  $("#elementsRel").textContent = e ? "Relative to each body's dominant primary · selection: " + S.bodies[S.selected].name : "";
}

function renderDiagnostics() {
  const E = A.totalEnergy(S.bodies);
  const drift = S.energy0 !== 0 ? (E - S.energy0) / Math.abs(S.energy0) : 0;
  const c = A.barycenter(S.bodies);
  $("#diagList").innerHTML = [
    ["Simulation time", A.fmtDuration(S.t)],
    ["Integrator steps", S.steps.toLocaleString("en-US")],
    ["Bodies", String(S.bodies.length)],
    ["Energy drift ΔE/|E₀|", drift.toExponential(2)],
    ["Barycenter x", A.fmtDistance(c.x)],
    ["Barycenter y", A.fmtDistance(c.y)],
    ["Telemetry samples", String(S.log.length)],
  ].map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("");
  $("#stTime").textContent = "t = " + A.fmtDuration(S.t) + (S.running ? "" : " · paused");
  $("#stInteg").textContent = $("#integrator").selectedOptions[0].textContent + " · Δt " + S.dt + " s · " + $("#warpSelect").selectedOptions[0].textContent;
  $("#stEnergy").textContent = "Energy drift " + drift.toExponential(2);
}

function renderBodies() {
  const t = $("#bodiesTable");
  t.innerHTML = "<thead><tr><th>#</th><th>Body</th><th class=\"num\">Mass (kg)</th><th class=\"num\">μ (km³/s²)</th><th class=\"num\">Radius (km)</th><th class=\"num\">x (km)</th><th class=\"num\">y (km)</th><th class=\"num\">vx (km/s)</th><th class=\"num\">vy (km/s)</th><th>Fixed</th><th></th></tr></thead><tbody>" +
    S.bodies.map((b, i) => `<tr class="${i === S.selected ? "best" : ""}"><td>${i + 1}</td><td><span class="mode-name"><span class="swatch" style="background:${b.color}"></span>${esc(b.name)}</span></td><td class="num">${b.mu > 0 ? A.massFromMu(b.mu).toExponential(4) : "0 (test)"}</td><td class="num">${b.mu.toExponential(5)}</td><td class="num">${f(b.radius, 1)}</td><td class="num">${f(b.x, 3)}</td><td class="num">${f(b.y, 3)}</td><td class="num">${b.vx.toFixed(5)}</td><td class="num">${b.vy.toFixed(5)}</td><td>${b.fixed ? "yes" : "no"}</td><td><div class="row-actions"><button type="button" class="small" data-edit="${i}">Inspect</button></div></td></tr>`).join("") + "</tbody>";
  fillEditor();
}
let editIndex = null;
function fillEditor() {
  if (editIndex == null || !S.bodies[editIndex]) editIndex = S.selected;
  const b = S.bodies[editIndex]; if (!b) return;
  $("#editorTitle").textContent = "Edit body · " + b.name;
  $("#eName").value = b.name; $("#eMass").value = b.mu > 0 ? A.massFromMu(b.mu).toPrecision(8) : 0; $("#eRadius").value = b.radius;
  $("#eFixed").checked = !!b.fixed;
  $("#eX").value = +b.x.toPrecision(10); $("#eY").value = +b.y.toPrecision(10); $("#eVx").value = +b.vx.toPrecision(8); $("#eVy").value = +b.vy.toPrecision(8);
}

function renderTelemetry() {
  const t = $("#telemetryTable");
  const rows = S.log.slice(-300).reverse();
  t.innerHTML = "<thead><tr><th class=\"num\">t</th><th>Body</th><th class=\"num\">x (km)</th><th class=\"num\">y (km)</th><th class=\"num\">vx (km/s)</th><th class=\"num\">vy (km/s)</th><th>Primary</th><th class=\"num\">r (km)</th><th class=\"num\">Speed (km/s)</th><th class=\"num\">a</th><th class=\"num\">e</th></tr></thead><tbody>" +
    (rows.length ? rows.map((r) => `<tr><td class="num">${A.fmtDuration(r.t_s)}</td><td>${esc(r.body)}</td><td class="num">${f(r.x_km, 2)}</td><td class="num">${f(r.y_km, 2)}</td><td class="num">${r.vx_km_s.toFixed(5)}</td><td class="num">${r.vy_km_s.toFixed(5)}</td><td>${esc(r.primary)}</td><td class="num">${f(r.r_km, 2)}</td><td class="num">${r.speed_km_s.toFixed(5)}</td><td class="num">${A.fmtDistance(r.sma_km)}</td><td class="num">${r.eccentricity.toFixed(5)}</td></tr>`).join("") : '<tr><td class="muted" colspan="11">No samples yet. Run the simulation to record telemetry.</td></tr>') + "</tbody>";
  $("#telemetryFoot").textContent = S.log.length + " samples recorded · showing latest " + rows.length + " · sample interval " + S.sampleEvery + " s";
  drawHistory();
}

function drawHistory() {
  const el = $("#historyChart");
  const rows = S.log.filter((r) => r.idx === S.selected).slice(-600);
  const W = Math.max(300, el.clientWidth || 600), H = 240, left = 70, right = 70, top = 14, bottom = 34;
  const NS = "http://www.w3.org/2000/svg";
  const mk = (tag, attrs, text) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); if (text != null) n.textContent = text; return n; };
  const svg = mk("svg", { viewBox: `0 0 ${W} ${H}` });
  if (rows.length < 2) { svg.appendChild(mk("text", { x: W / 2, y: H / 2, "text-anchor": "middle" }, "History appears once telemetry samples are recorded.")); el.replaceChildren(svg); return; }
  const t0 = rows[0].t_s, t1 = rows[rows.length - 1].t_s;
  const rMax = Math.max(...rows.map((r) => r.r_km)) * 1.05, vMax = Math.max(...rows.map((r) => r.speed_km_s)) * 1.1;
  const x = (t) => left + ((t - t0) / Math.max(1e-9, t1 - t0)) * (W - left - right);
  const yr = (v) => H - bottom - (v / rMax) * (H - top - bottom), yv = (v) => H - bottom - (v / vMax) * (H - top - bottom);
  for (let k = 0; k <= 4; k++) { const yy = top + (k / 4) * (H - top - bottom); svg.appendChild(mk("line", { class: "gridline", x1: left, x2: W - right, y1: yy, y2: yy })); svg.appendChild(mk("text", { x: left - 6, y: yy + 4, "text-anchor": "end" }, A.fmtDistance(rMax * (1 - k / 4)))); svg.appendChild(mk("text", { x: W - right + 6, y: yy + 4 }, (vMax * (1 - k / 4)).toFixed(2))); }
  for (let k = 0; k <= 4; k++) { const tt = t0 + (k / 4) * (t1 - t0); svg.appendChild(mk("text", { x: x(tt), y: H - bottom + 16, "text-anchor": "middle" }, A.fmtDuration(tt))); }
  svg.appendChild(mk("polyline", { points: rows.map((r) => x(r.t_s).toFixed(1) + "," + yr(r.r_km).toFixed(1)).join(" "), fill: "none", stroke: "var(--s1)", "stroke-width": 2 }));
  svg.appendChild(mk("polyline", { points: rows.map((r) => x(r.t_s).toFixed(1) + "," + yv(r.speed_km_s).toFixed(1)).join(" "), fill: "none", stroke: "var(--s3)", "stroke-width": 2 }));
  svg.appendChild(mk("text", { x: left, y: top + 2, class: "lbl" }, "Radius (left)"));
  svg.appendChild(mk("text", { x: W - right, y: top + 2, "text-anchor": "end", class: "lbl" }, "Speed km/s (right)"));
  el.replaceChildren(svg);
}

function renderManeuverLog() {
  const t = $("#maneuverLog");
  t.innerHTML = "<thead><tr><th class=\"num\">t</th><th>Body</th><th>Maneuver</th><th class=\"num\">|Δv|</th><th class=\"num\">a before</th><th class=\"num\">a after</th><th class=\"num\">e before</th><th class=\"num\">e after</th><th class=\"num\">Apoapsis after</th></tr></thead><tbody>" +
    (S.burns.length ? S.burns.map((b) => `<tr><td class="num">${A.fmtDuration(b.t)}</td><td>${esc(b.body)}</td><td>${esc(b.kind)}</td><td class="num">${A.fmtVel(b.dv)}</td><td class="num">${A.fmtDistance(b.before.a)}</td><td class="num">${A.fmtDistance(b.after.a)}</td><td class="num">${b.before.e.toFixed(4)}</td><td class="num">${b.after.e.toFixed(4)}</td><td class="num">${b.after.e < 1 ? A.fmtDistance(b.after.apoapsis) : "∞"}</td></tr>`).join("") : '<tr><td class="muted" colspan="9">No maneuvers applied yet.</td></tr>') + "</tbody>";
}

function renderAll() {
  $$("[data-pro-tag]").forEach((x) => { x.hidden = isPro(); });
  renderHud(); renderElements(); renderDiagnostics();
  if (S.view === "telemetry") renderTelemetry();
  if (S.view === "bodies") renderBodies();
  if (S.view === "maneuvers") renderManeuverLog();
  $("#scenarioTitle").textContent = S.preset.name;
  $("#presetDesc").textContent = S.preset.desc;
  $("#runBtn").textContent = S.running ? "Pause" : "Run";
}

function syncControls() {
  $("#dtInput").value = S.dt;
  $("#integrator").value = S.method;
  $("#warpSelect").value = String(S.warp);
  $("#frameSelect").value = S.frame;
  const opts = S.bodies.map((b, i) => `<option value="${i}">${esc(b.name)}</option>`).join("");
  $("#selectBody").innerHTML = opts; $("#selectBody").value = String(S.selected);
  $("#mBody").innerHTML = opts; $("#mBody").value = String(S.selected);
  const massive = S.bodies.map((b, i) => [b, i]).filter(([b]) => b.mu > 0);
  $("#hCentral").innerHTML = massive.map(([b, i]) => `<option value="${i}">${esc(b.name)}</option>`).join("");
  const e = elementsOf(S.selected);
  if (e) $("#hCentral").value = String(e.pi);
  const kep = $('#integrator option[value="kepler"]');
  kep.disabled = !keplerApplicable();
  kep.textContent = keplerApplicable() ? "Kepler propagator (two-body)" : "Kepler propagator (single primary only)";
}

/* ---------------- maneuvers ---------------- */
function requirePro(feature) { if (isPro()) return true; if (pro) pro.requirePro(feature); return false; }

function planHohmann() {
  if (!requirePro("Hohmann transfer planner")) return;
  const ci = +$("#hCentral").value;
  const C = S.bodies[ci]; if (!C) return;
  const r1 = +$("#hR1").value, r2 = +$("#hR2").value;
  if (!(r1 > 0 && r2 > 0)) { toast("Enter positive departure and arrival radii."); return; }
  const h = A.hohmann(r1, r2, C.mu);
  const rows = [
    ["Central body", C.name + " (μ = " + C.mu.toExponential(5) + " km³/s²)"],
    ["Departure orbit speed", A.fmtVel(h.v1) + (r1 < C.radius ? " · below surface" : " · alt. " + A.fmtDistance(r1 - C.radius))],
    ["Arrival orbit speed", A.fmtVel(h.v2) + (r2 < C.radius ? " · below surface" : " · alt. " + A.fmtDistance(r2 - C.radius))],
    ["Transfer semi-major axis", A.fmtDistance(h.aTransfer)],
    ["Transfer eccentricity", h.eTransfer.toFixed(5)],
    ["Burn 1 Δv (departure)", A.fmtVel(Math.abs(h.dv1)) + (h.dv1 >= 0 ? " prograde" : " retrograde")],
    ["Burn 2 Δv (arrival)", A.fmtVel(Math.abs(h.dv2)) + (h.dv2 >= 0 ? " prograde" : " retrograde")],
    ["Total Δv", A.fmtVel(h.dvTotal)],
    ["Time of flight", A.fmtDuration(h.timeOfFlight)],
    ["Target phase angle at departure", (h.phaseAngle * 180 / Math.PI).toFixed(2) + "°"],
  ];
  $("#hohmannTable").innerHTML = "<tbody>" + rows.map(([k, v]) => `<tr><td class="muted">${esc(k)}</td><td class="num">${esc(v)}</td></tr>`).join("") + "</tbody>";
}

function applyBurn() {
  if (!requirePro("Impulsive maneuver tool")) return;
  const i = +$("#mBody").value;
  const b = S.bodies[i]; const e = elementsOf(i);
  if (!b || !e) return;
  const P = e.primary;
  let rel = { rx: b.x - P.x, ry: b.y - P.y, vx: b.vx - P.vx, vy: b.vy - P.vy };
  const before = e.el;
  let dvP = 0, dvR = (+$("#mRad").value || 0) / 1000, kind = "";
  const type = $("#mType").value;
  if (type === "prograde") { dvP = (+$("#mDv").value || 0) / 1000; kind = "Impulsive burn"; }
  else if (type === "circularize") {
    // remove radial velocity and set tangential speed to circular at current radius
    const r = Math.hypot(rel.rx, rel.ry);
    const vc = Math.sqrt(e.mu / r);
    const hx = rel.rx / r, hy = rel.ry / r;
    const sign = A.cross(rel.rx, rel.ry, rel.vx, rel.vy) >= 0 ? 1 : -1;
    const nvx = -sign * vc * hy, nvy = sign * vc * hx;
    const dv = Math.hypot(nvx - rel.vx, nvy - rel.vy);
    S.undo = { i, vx: b.vx, vy: b.vy };
    b.vx = P.vx + nvx; b.vy = P.vy + nvy;
    const after = elementsOf(i).el;
    S.burns.push({ t: S.t, body: b.name, kind: "Circularize at r = " + A.fmtDistance(r), dv, before, after });
    S.trails[i] = [];
    renderAll(); renderManeuverLog(); toast("Circularization burn applied: " + A.fmtVel(dv));
    return;
  } else if (type === "apo") {
    const target = +$("#mTarget").value;
    const r = Math.hypot(rel.rx, rel.ry);
    if (!(target > 0) || Math.abs(target - r) < 1e-6) { toast("Enter a target apoapsis radius different from the current radius."); return; }
    // required speed at r for an orbit whose apoapsis (or periapsis) is target, burning tangentially
    const aNew = (r + target) / 2;
    const vReq = Math.sqrt(e.mu * (2 / r - 1 / aNew));
    const sgn = A.cross(rel.rx, rel.ry, rel.vx, rel.vy) >= 0 ? 1 : -1;
    const tx = -sgn * rel.ry / r, ty = sgn * rel.rx / r;
    const nvx = vReq * tx, nvy = vReq * ty;
    const dv = Math.hypot(nvx - rel.vx, nvy - rel.vy);
    S.undo = { i, vx: b.vx, vy: b.vy };
    b.vx = P.vx + nvx; b.vy = P.vy + nvy;
    const after = elementsOf(i).el;
    S.burns.push({ t: S.t, body: b.name, kind: "Tangential burn to apoapsis " + A.fmtDistance(target), dv, before, after });
    S.trails[i] = [];
    renderAll(); renderManeuverLog(); toast("Burn applied: " + A.fmtVel(dv));
    return;
  }
  const out = A.applyBurn(rel, dvP, dvR);
  S.undo = { i, vx: b.vx, vy: b.vy };
  b.vx = P.vx + out.vx; b.vy = P.vy + out.vy;
  const after = elementsOf(i).el;
  S.burns.push({ t: S.t, body: b.name, kind: kind + " (" + (dvP * 1000).toFixed(1) + " m/s prograde, " + (dvR * 1000).toFixed(1) + " m/s radial)", dv: Math.hypot(dvP, dvR), before, after });
  S.trails[i] = [];
  renderAll(); renderManeuverLog();
  toast("Burn applied to " + b.name);
}

/* ---------------- export ---------------- */
function download(name, text, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

/* ---------------- loop ---------------- */
let last = performance.now();
function frame(now) {
  const dtReal = Math.min(0.1, (now - last) / 1000); last = now;
  if (S.running) advance(dtReal * S.warp);
  if (S.view === "simulation") { draw(); }
  hudTick++;
  if (hudTick % 6 === 0) { renderHud(); renderDiagnostics(); if (S.view === "simulation") renderElements(); if (S.view === "telemetry" && hudTick % 30 === 0) renderTelemetry(); if (S.view === "bodies" && hudTick % 30 === 0) renderBodies(); }
  requestAnimationFrame(frame);
}
let hudTick = 0;

/* ---------------- events ---------------- */
function setView(v) {
  if (!["simulation", "maneuvers", "telemetry", "bodies"].includes(v)) v = "simulation";
  S.view = v;
  $$(".views button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.view === v)));
  $$(".view").forEach((s) => { s.hidden = s.id !== "view-" + v; });
  if (location.hash !== "#" + v) history.replaceState(null, "", "#" + v);
  if (v === "simulation") { resizeCanvas(); draw(); }
  renderAll();
}
function applyTheme(t) { document.documentElement.dataset.theme = t; $("#themeBtn").textContent = t === "dark" ? "Light" : "Dark"; try { localStorage.setItem("osb.theme", t); } catch {} }

function bindCanvas() {
  let drag = null;
  canvas.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, cx: S.cam.cx, cy: S.cam.cy, moved: false }; canvas.setPointerCapture(e.pointerId); canvas.classList.add("dragging"); });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 3) drag.moved = true;
    S.cam.cx = drag.cx - dx / S.cam.scale; S.cam.cy = drag.cy + dy / S.cam.scale;
  });
  canvas.addEventListener("pointerup", (e) => {
    canvas.classList.remove("dragging");
    if (drag && !drag.moved) {
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left, py = e.clientY - rect.top;
      const o = frameOrigin();
      let best = -1, bd = 16;
      S.bodies.forEach((b, i) => {
        const x = cssW / 2 + (b.x - o.x - S.cam.cx) * S.cam.scale, y = cssH / 2 - (b.y - o.y - S.cam.cy) * S.cam.scale;
        const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = i; }
      });
      if (best >= 0) selectBody(best);
    }
    drag = null;
  });
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const factor = Math.exp(-e.deltaY * 0.0015);
    S.cam.scale *= factor;
  }, { passive: false });
}
function selectBody(i) { S.selected = i; editIndex = i; S.trails = S.trails; syncControls(); renderAll(); }

function bind() {
  $$(".views button").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
  $("#themeBtn").addEventListener("click", () => applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));
  $("#runBtn").addEventListener("click", () => { S.running = !S.running; renderAll(); });
  $("#stepBtn").addEventListener("click", () => { S.running = false; advance(S.dt); draw(); renderAll(); });
  $("#resetBtn").addEventListener("click", () => { resetScenario(); draw(); });
  $("#presetSelect").addEventListener("change", (e) => {
    const p = PRESETS.find((x) => x.id === e.target.value);
    if (!p) return;
    if (!p.free && !isPro()) { e.target.value = S.preset.id; requirePro(p.name + " preset"); return; }
    loadPreset(p);
  });
  $("#integrator").addEventListener("change", (e) => {
    if (e.target.value === "kepler" && !isPro()) { e.target.value = S.method; requirePro("Kepler propagator"); return; }
    if (e.target.value === "rk4" && !isPro()) { e.target.value = S.method; requirePro("Runge–Kutta 4 integrator"); return; }
    S.method = e.target.value; renderAll();
  });
  $("#dtInput").addEventListener("change", (e) => { const v = +e.target.value; if (v > 0) S.dt = v; e.target.value = S.dt; });
  $("#warpSelect").addEventListener("change", (e) => { S.warp = +e.target.value; });
  $("#frameSelect").addEventListener("change", (e) => { S.frame = e.target.value; S.trails = S.bodies.map(() => []); fitView(); });
  for (const [id, key] of [["optTrails", "trails"], ["optOrbits", "orbits"], ["optVectors", "vectors"], ["optGrid", "grid"], ["optLabels", "labels"]]) {
    $("#" + id).addEventListener("change", (e) => { S.opts[key] = e.target.checked; if (key === "trails" && e.target.checked) S.trails = S.bodies.map(() => []); });
  }
  $("#zoomIn").addEventListener("click", () => { S.cam.scale *= 1.25; });
  $("#zoomOut").addEventListener("click", () => { S.cam.scale /= 1.25; });
  $("#fitBtn").addEventListener("click", fitView);
  $("#selectBody").addEventListener("change", (e) => selectBody(+e.target.value));
  $("#elementsTable").addEventListener("click", (e) => { const tr = e.target.closest("[data-sel]"); if (tr) selectBody(+tr.dataset.sel); });

  $("#hPlan").addEventListener("click", planHohmann);
  $("#hFromSel").addEventListener("click", () => {
    const e = elementsOf(S.selected); if (!e) return;
    $("#hR1").value = Math.round(e.el.periapsis);
    $("#hR2").value = Number.isFinite(e.el.apoapsis) ? Math.round(e.el.apoapsis) : Math.round(e.el.periapsis * 2);
    $("#hCentral").value = String(e.pi);
  });
  $("#mApply").addEventListener("click", applyBurn);
  $("#mUndo").addEventListener("click", () => { if (!S.undo) { toast("No burn to undo."); return; } const b = S.bodies[S.undo.i]; if (b) { b.vx = S.undo.vx; b.vy = S.undo.vy; } S.burns.pop(); S.undo = null; renderAll(); renderManeuverLog(); });
  $("#mBody").addEventListener("change", (e) => selectBody(+e.target.value));

  $("#sampleEvery").addEventListener("change", (e) => { const v = +e.target.value; if (v >= 1) S.sampleEvery = v; });
  $("#recordBtn").addEventListener("click", () => { S.record = !S.record; $("#recordBtn").textContent = "Recording: " + (S.record ? "on" : "off"); });
  $("#clearLogBtn").addEventListener("click", () => { S.log = []; renderTelemetry(); });
  $("#exportCsvBtn").addEventListener("click", () => { if (!requirePro("Telemetry CSV export")) return; download("orbit-telemetry.csv", A.telemetryCsv(S.log), "text/csv"); toast("Telemetry CSV exported"); });
  $("#exportJsonBtn").addEventListener("click", () => { if (!requirePro("Telemetry JSON export")) return; download("orbit-telemetry.json", JSON.stringify({ application: "Orbital Mechanics & Astrodynamics Workbench", scenario: S.preset.name, units: { distance: "km", time: "s", velocity: "km/s" }, samples: S.log.map(({ idx, ...r }) => r) }, null, 2), "application/json"); toast("Telemetry JSON exported"); });
  $("#exportStateBtn").addEventListener("click", () => { if (!requirePro("State-vector export")) return; download("orbit-state-vectors.json", A.stateJson({ scenario: S.preset.name, simulation_time_s: S.t, integrator: S.method }, S.bodies), "application/json"); toast("State vectors exported"); });

  $("#bodiesTable").addEventListener("click", (e) => { const b = e.target.closest("[data-edit]"); if (b) { editIndex = +b.dataset.edit; fillEditor(); } });
  $("#eApply").addEventListener("click", () => {
    if (!requirePro("Custom body inspector")) return;
    const b = S.bodies[editIndex]; if (!b) return;
    b.name = $("#eName").value.trim().slice(0, 24) || b.name;
    const m = +$("#eMass").value; if (m >= 0) b.mu = A.muFromMass(m);
    const r = +$("#eRadius").value; if (r >= 0) b.radius = r;
    b.fixed = $("#eFixed").checked;
    for (const [id, k] of [["eX", "x"], ["eY", "y"], ["eVx", "vx"], ["eVy", "vy"]]) { const v = +$("#" + id).value; if (Number.isFinite(v)) b[k] = v; }
    S.trails = S.bodies.map(() => []); S.energy0 = A.totalEnergy(S.bodies);
    syncControls(); renderAll(); $("#editorMsg").textContent = "Applied.";
  });
  $("#eDelete").addEventListener("click", () => {
    if (!requirePro("Custom body inspector")) return;
    if (S.bodies.length <= 2) { toast("Keep at least two bodies."); return; }
    S.bodies.splice(editIndex, 1); S.trails.splice(editIndex, 1);
    S.selected = Math.min(S.selected, S.bodies.length - 1); editIndex = S.selected;
    syncControls(); renderAll();
  });
  $("#addBodyBtn").addEventListener("click", () => {
    if (!requirePro("Custom body inspector")) return;
    const e = elementsOf(S.selected);
    const P = e ? e.primary : S.bodies[0];
    const r = e ? e.el.r * 1.3 : 10000;
    const st = circular(P, r, 1.0);
    S.bodies.push(body("Test body " + S.bodies.length, null, st, { radius: 50, color: "#3fb27f" }));
    S.trails.push([]);
    editIndex = S.bodies.length - 1; S.selected = editIndex;
    syncControls(); renderAll();
  });

  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches("input, select, textarea")) return;
    if (e.code === "Space") { e.preventDefault(); S.running = !S.running; renderAll(); }
    else if (e.key === ".") { S.running = false; advance(S.dt); renderAll(); }
    else if (e.key.toLowerCase() === "r") resetScenario();
    else if (e.key.toLowerCase() === "f") fitView();
    else if (e.key === "+" || e.key === "=") S.cam.scale *= 1.25;
    else if (e.key === "-") S.cam.scale /= 1.25;
    else if (["1", "2", "3", "4"].includes(e.key)) setView(["simulation", "maneuvers", "telemetry", "bodies"][+e.key - 1]);
    else if (e.key.toLowerCase() === "t") applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  });
  window.addEventListener("resize", () => { resizeCanvas(); });
}

function init() {
  if (window.ClayFolksPro && window.ClayFolksProConfig) {
    const cfg = window.ClayFolksProConfig;
    pro = window.ClayFolksPro.init({ app: cfg.slug, buyAppUrl: cfg.buyAppUrl, buyAllUrl: cfg.buyAllUrl, mount: "#pro-slot", freeLabel: "Free Tier · LEO scenario", onChange: () => { syncControls(); renderAll(); } });
  }
  applyTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
  const groups = [...new Set(PRESETS.map((p) => p.group))];
  $("#presetSelect").innerHTML = groups.map((g) => `<optgroup label="${esc(g)}">` + PRESETS.filter((p) => p.group === g).map((p) => `<option value="${p.id}">${esc(p.name)}${p.free ? "" : " · Pro"}</option>`).join("") + "</optgroup>").join("");
  $("#warpSelect").innerHTML = WARPS.map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
  S.warp = 300;
  $("#presetSelect").value = "leo";
  bind(); bindCanvas();
  resizeCanvas();
  loadPreset(PRESETS[0]);
  // Pre-fill Hohmann LEO -> GEO
  $("#hR1").value = Math.round(B.earth.radius + 400);
  $("#hR2").value = 42164;
  setView(location.hash.replace("#", "") || "simulation");
  requestAnimationFrame((t) => { last = t; frame(t); });
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
}
init();
