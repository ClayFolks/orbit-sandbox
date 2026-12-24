// Orbit Sandbox physics engine: 2D Newtonian gravity with velocity Verlet integration,
// inelastic collision merging, orbital diagnostics, and slingshot launch math.
// Pure functions, no DOM, so the same file runs in the browser, the Node REST API,
// and (as a synced copy) in the React Native app.

export const G_BASE = 1; // gravitational constant multiplier of 1 = "normal"
export const SOFTENING = 0.5; // pixels, avoids singularities on near-overlaps

export function radiusForMass(mass, kind) {
  if (kind === "star") return Math.max(9, 4 + 1.9 * Math.cbrt(mass));
  if (kind === "comet") return 3;
  return Math.max(3.5, 3 + 3.2 * Math.cbrt(Math.max(mass, 0)));
}

let nextId = 1;
export function createBody(spec) {
  const kind = spec.kind || "planet";
  const mass = Number(spec.mass) > 0 ? Number(spec.mass) : 1;
  return {
    id: spec.id || "body-" + nextId++,
    name: spec.name || kind[0].toUpperCase() + kind.slice(1),
    kind,
    mass,
    x: Number(spec.x) || 0,
    y: Number(spec.y) || 0,
    vx: Number(spec.vx) || 0,
    vy: Number(spec.vy) || 0,
    color: spec.color || "#60a5fa",
    radius: spec.radius || radiusForMass(mass, kind),
    trail: [],
    alive: true,
  };
}

export function cloneBodies(bodies) {
  return bodies.map((b) => createBody(b));
}

/** Acceleration on every body from every other body. Returns arrays ax, ay. */
export function accelerations(bodies, gravity) {
  const n = bodies.length;
  const ax = new Float64Array(n);
  const ay = new Float64Array(n);
  const g = G_BASE * gravity;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = bodies[j].x - bodies[i].x;
      const dy = bodies[j].y - bodies[i].y;
      const r2 = dx * dx + dy * dy + SOFTENING * SOFTENING;
      const invR = 1 / Math.sqrt(r2);
      const f = (g * invR * invR * invR);
      ax[i] += f * bodies[j].mass * dx;
      ay[i] += f * bodies[j].mass * dy;
      ax[j] -= f * bodies[i].mass * dx;
      ay[j] -= f * bodies[i].mass * dy;
    }
  }
  return { ax, ay };
}

/** One velocity Verlet step of dt seconds. Mutates bodies. */
export function step(bodies, dt, gravity) {
  const a0 = accelerations(bodies, gravity);
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    b.x += b.vx * dt + 0.5 * a0.ax[i] * dt * dt;
    b.y += b.vy * dt + 0.5 * a0.ay[i] * dt * dt;
  }
  const a1 = accelerations(bodies, gravity);
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    b.vx += 0.5 * (a0.ax[i] + a1.ax[i]) * dt;
    b.vy += 0.5 * (a0.ay[i] + a1.ay[i]) * dt;
  }
}

/** Advances by totalTime using fixed substeps for stability. */
export function advance(bodies, totalTime, gravity, substep = 0.05) {
  let remaining = totalTime;
  let guard = 0;
  while (remaining > 1e-9 && guard < 5000) {
    const dt = Math.min(substep, remaining);
    step(bodies, dt, gravity);
    remaining -= dt;
    guard++;
  }
}

function mixColor(c1, c2, w) {
  const p = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  try {
    const a = p(c1);
    const b = p(c2);
    return "#" + a.map((v, i) => Math.round(v * (1 - w) + b[i] * w).toString(16).padStart(2, "0")).join("");
  } catch {
    return c1;
  }
}

/**
 * Merges overlapping bodies inelastically (momentum conserved, mass summed).
 * Returns the list of merge events.
 */
export function mergeCollisions(bodies) {
  const events = [];
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      if (!b.alive) continue;
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d > a.radius + b.radius) continue;
      const [big, small] = a.mass >= b.mass ? [a, b] : [b, a];
      const m = a.mass + b.mass;
      big.vx = (a.mass * a.vx + b.mass * b.vx) / m;
      big.vy = (a.mass * a.vy + b.mass * b.vy) / m;
      big.x = (a.mass * a.x + b.mass * b.x) / m;
      big.y = (a.mass * a.y + b.mass * b.y) / m;
      big.color = mixColor(big.color, small.color, small.mass / m);
      if (small.kind === "star" && big.kind !== "star") big.kind = "star";
      big.mass = m;
      big.radius = radiusForMass(m, big.kind);
      big.trail = big.trail.length >= small.trail.length ? big.trail : small.trail;
      small.alive = false;
      events.push({ survivor: big.name, absorbed: small.name, mass: m });
    }
  }
  if (events.length) {
    for (let i = bodies.length - 1; i >= 0; i--) if (!bodies[i].alive) bodies.splice(i, 1);
  }
  return events;
}

export function recordTrails(bodies, maxPoints = 600) {
  for (const b of bodies) {
    const last = b.trail[b.trail.length - 1];
    if (!last || Math.hypot(b.x - last[0], b.y - last[1]) > 1.5) {
      b.trail.push([b.x, b.y]);
      if (b.trail.length > maxPoints) b.trail.shift();
    }
  }
}

export function totalEnergy(bodies, gravity) {
  let ke = 0;
  let pe = 0;
  for (let i = 0; i < bodies.length; i++) {
    ke += 0.5 * bodies[i].mass * (bodies[i].vx ** 2 + bodies[i].vy ** 2);
    for (let j = i + 1; j < bodies.length; j++) {
      const r = Math.hypot(bodies[j].x - bodies[i].x, bodies[j].y - bodies[i].y);
      pe -= (G_BASE * gravity * bodies[i].mass * bodies[j].mass) / Math.max(r, SOFTENING);
    }
  }
  return { kinetic: ke, potential: pe, total: ke + pe };
}

export function centerOfMass(bodies) {
  let m = 0, x = 0, y = 0, vx = 0, vy = 0;
  for (const b of bodies) {
    m += b.mass;
    x += b.mass * b.x;
    y += b.mass * b.y;
    vx += b.mass * b.vx;
    vy += b.mass * b.vy;
  }
  if (m === 0) return { x: 0, y: 0, vx: 0, vy: 0, mass: 0 };
  return { x: x / m, y: y / m, vx: vx / m, vy: vy / m, mass: m };
}

/** Speed for a circular orbit of radius r around a central mass M. */
export function circularSpeed(M, r, gravity = 1) {
  return Math.sqrt((G_BASE * gravity * M) / r);
}

/** Escape speed at distance r from mass M. */
export function escapeSpeed(M, r, gravity = 1) {
  return Math.sqrt((2 * G_BASE * gravity * M) / r);
}

/**
 * Orbital elements of `body` relative to `primary` (the most massive other body by default).
 * Returns distance, speed, eccentricity, and a classification: circular, elliptical, escape, or impact.
 */
export function orbitInfo(body, primary, gravity = 1) {
  const rx = body.x - primary.x;
  const ry = body.y - primary.y;
  const vx = body.vx - primary.vx;
  const vy = body.vy - primary.vy;
  const r = Math.hypot(rx, ry);
  const v = Math.hypot(vx, vy);
  const mu = G_BASE * gravity * (primary.mass + body.mass);
  if (r === 0 || mu === 0) return { distance: r, speed: v, eccentricity: 0, type: "impact", primary: primary.name };
  const energy = (v * v) / 2 - mu / r;
  const h = rx * vy - ry * vx;
  const e = Math.sqrt(Math.max(0, 1 + (2 * energy * h * h) / (mu * mu)));
  let type;
  if (energy >= 0) type = "escape";
  else if (e < 0.05) type = "circular";
  else type = "elliptical";
  const a = energy < 0 ? -mu / (2 * energy) : Infinity;
  const periapsis = energy < 0 ? a * (1 - e) : (h * h) / (mu * (1 + e));
  if (periapsis < primary.radius + body.radius && type !== "escape") type = "impact";
  return {
    distance: r,
    speed: v,
    eccentricity: e,
    semiMajorAxis: a,
    periapsis,
    period: energy < 0 ? 2 * Math.PI * Math.sqrt((a * a * a) / mu) : null,
    type,
    primary: primary.name,
  };
}

export function dominantPrimary(body, bodies) {
  let best = null;
  for (const b of bodies) {
    if (b === body) continue;
    if (!best || b.mass > best.mass) best = b;
  }
  return best;
}

/**
 * Slingshot launch: dragging from the press point to the release point "pulls back" the sling,
 * so the body flies opposite to the drag. `power` converts pixels of drag to speed.
 */
export function slingshotVelocity(start, end, power = 0.035, maxSpeed = 12) {
  let vx = (start.x - end.x) * power;
  let vy = (start.y - end.y) * power;
  const speed = Math.hypot(vx, vy);
  if (speed > maxSpeed) {
    vx *= maxSpeed / speed;
    vy *= maxSpeed / speed;
  }
  return { vx, vy, speed: Math.min(speed, maxSpeed) };
}

/** Removes the system's center-of-mass drift so the scene stays centered. */
export function removeDrift(bodies) {
  const c = centerOfMass(bodies);
  for (const b of bodies) {
    b.vx -= c.vx;
    b.vy -= c.vy;
  }
}

export function formatNumber(n, digits = 2) {
  if (!Number.isFinite(n)) return "∞";
  if (Math.abs(n) >= 10000) return n.toExponential(2);
  return n.toFixed(digits);
}

export function computeOrbitalElements(body, primary, G = 1) {
  if (!body || !primary || body === primary) return null;
  const mu = Math.max(1e-9, G * (Number(primary.mass) + Number(body.mass)));
  const rx = body.x - primary.x;
  const ry = body.y - primary.y;
  const vx = body.vx - primary.vx;
  const vy = body.vy - primary.vy;
  const r = Math.hypot(rx, ry);
  const v2 = vx * vx + vy * vy;
  if (r < 1e-6) return null;
  const specificEnergy = 0.5 * v2 - mu / r;
  const h = rx * vy - ry * vx;
  const eSq = Math.max(0, 1 + (2 * specificEnergy * h * h) / (mu * mu));
  const eccentricity = Math.sqrt(eSq);
  const bound = specificEnergy < 0;
  const semiMajorAxis = bound ? -mu / (2 * specificEnergy) : Infinity;
  const periapsis = bound ? semiMajorAxis * (1 - eccentricity) : (h * h / mu) / (1 + eccentricity);
  const apoapsis = bound ? semiMajorAxis * (1 + eccentricity) : Infinity;
  const period = bound ? 2 * Math.PI * Math.sqrt(Math.pow(semiMajorAxis, 3) / mu) : Infinity;
  return {
    distance: Math.round(r * 10) / 10,
    speed: Math.round(Math.sqrt(v2) * 100) / 100,
    eccentricity: Math.round(eccentricity * 1000) / 1000,
    periapsis: Math.round(periapsis * 10) / 10,
    apoapsis: bound ? Math.round(apoapsis * 10) / 10 : null,
    period: bound ? Math.round(period * 10) / 10 : null,
    bound,
  };
}
