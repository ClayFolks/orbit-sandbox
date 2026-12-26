// Orbital Mechanics & Astrodynamics Workbench - physics core (pure ES module, no DOM).
// Units: kilometres, seconds, kilograms. Gravitational parameters mu = G*M in km^3/s^2.

export const G_KM = 6.6743e-20; // km^3 kg^-1 s^-2

export const BODIES = {
  sun: { name: "Sun", mu: 1.32712440018e11, radius: 695700, color: "#e3b341" },
  mercury: { name: "Mercury", mu: 22031.868, radius: 2439.7, color: "#a8a29e" },
  venus: { name: "Venus", mu: 324858.592, radius: 6051.8, color: "#d6b36a" },
  earth: { name: "Earth", mu: 398600.4418, radius: 6378.137, color: "#4c8dff" },
  moon: { name: "Moon", mu: 4902.800066, radius: 1737.4, color: "#b8c0cc" },
  mars: { name: "Mars", mu: 42828.37, radius: 3396.2, color: "#d97757" },
};

export const massFromMu = (mu) => mu / G_KM;
export const muFromMass = (m) => m * G_KM;

/* ---------------- vector helpers (2D) ---------------- */
export const norm = (x, y) => Math.hypot(x, y);
export const dot = (ax, ay, bx, by) => ax * bx + ay * by;
export const cross = (ax, ay, bx, by) => ax * by - ay * bx;

/* ---------------- orbital elements from a state vector ---------------- */
/**
 * Classical elements of a test body relative to a primary.
 * rel = { rx, ry, vx, vy } relative position (km) and velocity (km/s); mu in km^3/s^2.
 */
export function elementsFromState(rel, mu) {
  const { rx, ry, vx, vy } = rel;
  const r = norm(rx, ry), v = norm(vx, vy);
  const energy = (v * v) / 2 - mu / r;
  const h = cross(rx, ry, vx, vy);
  // eccentricity vector e = ((v^2 - mu/r) r - (r.v) v) / mu
  const rv = dot(rx, ry, vx, vy);
  const ex = ((v * v - mu / r) * rx - rv * vx) / mu;
  const ey = ((v * v - mu / r) * ry - rv * vy) / mu;
  const e = norm(ex, ey);
  const a = Math.abs(energy) > 1e-14 ? -mu / (2 * energy) : Infinity;
  const p = (h * h) / mu; // semi-latus rectum
  const rp = p / (1 + e);
  const ra = e < 1 ? p / (1 - e) : Infinity;
  const period = e < 1 && a > 0 ? 2 * Math.PI * Math.sqrt((a * a * a) / mu) : Infinity;
  const argPeri = Math.atan2(ey, ex);
  // true anomaly
  let nu = Math.atan2(cross(ex, ey, rx, ry), dot(ex, ey, rx, ry));
  if (h < 0) nu = -nu;
  const flightPathAngle = Math.atan2(rv, Math.abs(h));
  return {
    r, v, energy, h, e, a, p, periapsis: rp, apoapsis: ra, period,
    argPeriapsis: argPeri, trueAnomaly: nu, flightPathAngle,
    retrograde: h < 0,
    type: e < 1 - 1e-8 ? "ellipse" : e <= 1 + 1e-8 ? "parabola" : "hyperbola",
    vCircular: Math.sqrt(mu / r), vEscape: Math.sqrt((2 * mu) / r),
  };
}

/** State vector from classical elements (2D, perifocal frame rotated by argPeriapsis). */
export function stateFromElements({ a, e, nu, argPeriapsis = 0, mu, p }) {
  const slr = p ?? a * (1 - e * e);
  const r = slr / (1 + e * Math.cos(nu));
  const px = r * Math.cos(nu), py = r * Math.sin(nu);
  const k = Math.sqrt(mu / slr);
  const vpx = -k * Math.sin(nu), vpy = k * (e + Math.cos(nu));
  const c = Math.cos(argPeriapsis), s = Math.sin(argPeriapsis);
  return { rx: px * c - py * s, ry: px * s + py * c, vx: vpx * c - vpy * s, vy: vpx * s + vpy * c };
}

/* ---------------- Kepler propagation (two-body, exact) ---------------- */
function stumpffC(z) { if (z > 1e-8) return (1 - Math.cos(Math.sqrt(z))) / z; if (z < -1e-8) return (Math.cosh(Math.sqrt(-z)) - 1) / -z; return 1 / 2 - z / 24 + (z * z) / 720; }
function stumpffS(z) { if (z > 1e-8) { const s = Math.sqrt(z); return (s - Math.sin(s)) / (s * s * s); } if (z < -1e-8) { const s = Math.sqrt(-z); return (Math.sinh(s) - s) / (s * s * s); } return 1 / 6 - z / 120 + (z * z) / 5040; }

/** Propagate a relative two-body state by dt seconds using universal variables (Vallado). */
export function keplerPropagate(rel, dt, mu) {
  if (dt === 0) return { ...rel };
  const r0 = norm(rel.rx, rel.ry), v0 = norm(rel.vx, rel.vy);
  const vr0 = dot(rel.rx, rel.ry, rel.vx, rel.vy) / r0;
  const alpha = 2 / r0 - (v0 * v0) / mu; // 1/a
  const sqrtMu = Math.sqrt(mu);
  let chi;
  if (alpha > 1e-12) chi = sqrtMu * dt * alpha; // ellipse
  else if (alpha < -1e-12) {
    const a = 1 / alpha;
    const sgn = dt >= 0 ? 1 : -1;
    chi = sgn * Math.sqrt(-a) * Math.log((-2 * mu * alpha * dt) / (dot(rel.rx, rel.ry, rel.vx, rel.vy) + sgn * Math.sqrt(-mu * a) * (1 - r0 * alpha)));
  } else chi = sqrtMu * dt / r0;
  if (!Number.isFinite(chi)) chi = sqrtMu * Math.abs(dt) / r0 * Math.sign(dt);
  let z, C, S, f, g, r;
  for (let i = 0; i < 100; i++) {
    z = alpha * chi * chi;
    C = stumpffC(z); S = stumpffS(z);
    f = (r0 * vr0 / sqrtMu) * chi * chi * C + (1 - alpha * r0) * chi * chi * chi * S + r0 * chi - sqrtMu * dt;
    const df = (r0 * vr0 / sqrtMu) * chi * (1 - z * S) + (1 - alpha * r0) * chi * chi * C + r0;
    const dx = f / df;
    chi -= dx;
    if (Math.abs(dx) < 1e-10 * Math.max(1, Math.abs(chi))) break;
  }
  z = alpha * chi * chi; C = stumpffC(z); S = stumpffS(z);
  const fL = 1 - (chi * chi / r0) * C;
  const gL = dt - (chi * chi * chi / sqrtMu) * S;
  const rx = fL * rel.rx + gL * rel.vx, ry = fL * rel.ry + gL * rel.vy;
  r = norm(rx, ry);
  const fd = (sqrtMu / (r * r0)) * (alpha * chi * chi * chi * S - chi);
  const gd = 1 - (chi * chi / r) * C;
  return { rx, ry, vx: fd * rel.rx + gd * rel.vx, vy: fd * rel.ry + gd * rel.vy };
}

/* ---------------- N-body integrators ---------------- */
// bodies: [{ x, y, vx, vy, mu, fixed? }]
export function accelerations(bodies, softening = 0) {
  const n = bodies.length;
  const ax = new Float64Array(n), ay = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = bodies[j].x - bodies[i].x, dy = bodies[j].y - bodies[i].y;
      const d2 = dx * dx + dy * dy + softening * softening;
      const inv = 1 / (d2 * Math.sqrt(d2));
      ax[i] += bodies[j].mu * dx * inv; ay[i] += bodies[j].mu * dy * inv;
      ax[j] -= bodies[i].mu * dx * inv; ay[j] -= bodies[i].mu * dy * inv;
    }
  }
  return { ax, ay };
}

/** Velocity Verlet (leapfrog, symplectic), kick-drift-kick. */
export function stepVerlet(bodies, dt, softening = 0) {
  let { ax, ay } = accelerations(bodies, softening);
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i]; if (b.fixed) continue;
    b.vx += 0.5 * dt * ax[i]; b.vy += 0.5 * dt * ay[i];
    b.x += dt * b.vx; b.y += dt * b.vy;
  }
  ({ ax, ay } = accelerations(bodies, softening));
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i]; if (b.fixed) continue;
    b.vx += 0.5 * dt * ax[i]; b.vy += 0.5 * dt * ay[i];
  }
  return bodies;
}

/** Classic Runge-Kutta 4th order. */
export function stepRK4(bodies, dt, softening = 0) {
  const n = bodies.length;
  const s0 = bodies.map((b) => [b.x, b.y, b.vx, b.vy]);
  const deriv = (s) => {
    const tmp = s.map((q, i) => ({ x: q[0], y: q[1], mu: bodies[i].mu }));
    const { ax, ay } = accelerations(tmp, softening);
    return s.map((q, i) => (bodies[i].fixed ? [0, 0, 0, 0] : [q[2], q[3], ax[i], ay[i]]));
  };
  const add = (s, k, h) => s.map((q, i) => q.map((v, c) => v + h * k[i][c]));
  const k1 = deriv(s0);
  const k2 = deriv(add(s0, k1, dt / 2));
  const k3 = deriv(add(s0, k2, dt / 2));
  const k4 = deriv(add(s0, k3, dt));
  for (let i = 0; i < n; i++) {
    if (bodies[i].fixed) continue;
    for (let c = 0; c < 4; c++) {
      const v = s0[i][c] + (dt / 6) * (k1[i][c] + 2 * k2[i][c] + 2 * k3[i][c] + k4[i][c]);
      if (c === 0) bodies[i].x = v; else if (c === 1) bodies[i].y = v; else if (c === 2) bodies[i].vx = v; else bodies[i].vy = v;
    }
  }
  return bodies;
}

export function step(bodies, dt, method = "verlet", softening = 0) {
  return method === "rk4" ? stepRK4(bodies, dt, softening) : stepVerlet(bodies, dt, softening);
}

/** Total mechanical energy (per unit... uses mu so energy is mass-weighted by mu/G). Returns specific-mass energy in mu units: sum 1/2 mu_i v_i^2 - sum mu_i mu_j / r. */
export function totalEnergy(bodies) {
  let ke = 0, pe = 0;
  for (let i = 0; i < bodies.length; i++) {
    ke += 0.5 * bodies[i].mu * (bodies[i].vx ** 2 + bodies[i].vy ** 2);
    for (let j = i + 1; j < bodies.length; j++) {
      pe -= (bodies[i].mu * bodies[j].mu) / Math.hypot(bodies[j].x - bodies[i].x, bodies[j].y - bodies[i].y);
    }
  }
  return ke + pe;
}

export function barycenter(bodies) {
  let m = 0, x = 0, y = 0, vx = 0, vy = 0;
  for (const b of bodies) { m += b.mu; x += b.mu * b.x; y += b.mu * b.y; vx += b.mu * b.vx; vy += b.mu * b.vy; }
  return { x: x / m, y: y / m, vx: vx / m, vy: vy / m };
}

/** Index of the body exerting the strongest gravitational acceleration on body i (excluding itself). */
export function dominantPrimary(bodies, i) {
  let best = -1, bestA = -1;
  for (let j = 0; j < bodies.length; j++) {
    if (j === i || bodies[j].mu <= 0) continue;
    const d2 = (bodies[j].x - bodies[i].x) ** 2 + (bodies[j].y - bodies[i].y) ** 2;
    const a = bodies[j].mu / d2;
    if (a > bestA) { bestA = a; best = j; }
  }
  return best;
}

/* ---------------- Hohmann & maneuver planning ---------------- */
/** Two-impulse Hohmann transfer between coplanar circular orbits of radius r1 and r2 around mu. Radii in km. */
export function hohmann(r1, r2, mu) {
  const at = (r1 + r2) / 2;
  const v1 = Math.sqrt(mu / r1), v2 = Math.sqrt(mu / r2);
  const vp = Math.sqrt(mu * (2 / r1 - 1 / at)), va = Math.sqrt(mu * (2 / r2 - 1 / at));
  const dv1 = vp - v1, dv2 = v2 - va;
  const tof = Math.PI * Math.sqrt((at * at * at) / mu);
  const phase = Math.PI - (Math.sqrt(mu / (r2 * r2 * r2)) * tof); // target lead angle at departure
  return { aTransfer: at, eTransfer: Math.abs(r2 - r1) / (r1 + r2), v1, v2, vTransferDeparture: vp, vTransferArrival: va, dv1, dv2, dvTotal: Math.abs(dv1) + Math.abs(dv2), timeOfFlight: tof, phaseAngle: phase };
}

/** Single impulsive burn: returns new velocity after applying prograde/radial delta-v (km/s). */
export function applyBurn(rel, dvPrograde, dvRadial) {
  const v = norm(rel.vx, rel.vy) || 1;
  const tx = rel.vx / v, ty = rel.vy / v;
  const r = norm(rel.rx, rel.ry) || 1;
  const ux = rel.rx / r, uy = rel.ry / r;
  return { rx: rel.rx, ry: rel.ry, vx: rel.vx + dvPrograde * tx + dvRadial * ux, vy: rel.vy + dvPrograde * ty + dvRadial * uy };
}

/** Plane-change delta-v for inclination change di (radians) at speed v. */
export const planeChangeDv = (v, di) => 2 * v * Math.sin(di / 2);

/* ---------------- formatting ---------------- */
export function fmtDistance(km) {
  const a = Math.abs(km);
  if (!Number.isFinite(km)) return "∞";
  if (a >= 1.0e7) return (km / 1.495978707e8).toFixed(4) + " AU";
  if (a >= 1e6) return (km / 1e6).toFixed(3) + " M km";
  return km.toLocaleString("en-US", { maximumFractionDigits: a < 100 ? 2 : 0 }) + " km";
}
export function fmtDuration(s) {
  if (!Number.isFinite(s)) return "∞";
  const sign = s < 0 ? "-" : ""; s = Math.abs(s);
  if (s < 120) return sign + s.toFixed(1) + " s";
  if (s < 7200) return sign + (s / 60).toFixed(1) + " min";
  if (s < 2 * 86400) { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return sign + h + " h " + String(m).padStart(2, "0") + " min"; }
  if (s < 400 * 86400) return sign + (s / 86400).toFixed(2) + " d";
  return sign + (s / (365.25 * 86400)).toFixed(3) + " yr";
}
export const fmtVel = (v) => (Math.abs(v) < 1 ? (v * 1000).toFixed(2) + " m/s" : v.toFixed(4) + " km/s");

/* ---------------- telemetry export ---------------- */
const csvCell = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export function telemetryCsv(rows) {
  const head = ["t_s", "body", "x_km", "y_km", "vx_km_s", "vy_km_s", "primary", "r_km", "speed_km_s", "sma_km", "eccentricity", "periapsis_km", "apoapsis_km", "period_s", "specific_energy_km2_s2"];
  const lines = [head.join(",")];
  for (const r of rows) lines.push(head.map((h) => csvCell(typeof r[h] === "number" ? +r[h].toPrecision(10) : r[h])).join(","));
  return lines.join("\n") + "\n";
}
export function stateJson(meta, bodies) {
  return JSON.stringify({
    application: "Orbital Mechanics & Astrodynamics Workbench",
    units: { distance: "km", time: "s", velocity: "km/s", mu: "km^3/s^2" },
    ...meta,
    bodies: bodies.map((b) => ({ name: b.name, mu: b.mu, mass_kg: b.mu > 0 ? +massFromMu(b.mu).toPrecision(8) : 0, radius_km: b.radius, x_km: b.x, y_km: b.y, vx_km_s: b.vx, vy_km_s: b.vy, fixed: !!b.fixed })),
  }, null, 2) + "\n";
}
