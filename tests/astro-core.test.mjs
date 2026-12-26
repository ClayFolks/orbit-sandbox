// Astrodynamics core tests for the Orbital Mechanics & Astrodynamics Workbench.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as A from "../web/js/astro-core.js";

const mu = A.BODIES.earth.mu;
const rel = (s) => ({ rx: s.rx, ry: s.ry, vx: s.vx, vy: s.vy });

test("circular LEO has the expected period and speed", () => {
  const r = A.BODIES.earth.radius + 400;
  const el = A.elementsFromState({ rx: r, ry: 0, vx: 0, vy: Math.sqrt(mu / r) }, mu);
  assert.ok(Math.abs(el.e) < 1e-9);
  assert.ok(Math.abs(el.a - r) < 1e-6);
  assert.ok(Math.abs(el.period / 60 - 92.56) < 0.1, "period " + el.period / 60);
  assert.ok(Math.abs(el.v - 7.6686) < 0.001);
});

test("elements round-trip through state vectors for a Molniya orbit", () => {
  const s = A.stateFromElements({ a: 26560, e: 0.74, nu: 0.7, argPeriapsis: 1.1, mu });
  const el = A.elementsFromState(s, mu);
  assert.ok(Math.abs(el.a - 26560) < 1e-6);
  assert.ok(Math.abs(el.e - 0.74) < 1e-9);
  assert.ok(Math.abs(el.periapsis - 26560 * 0.26) < 1e-6);
  assert.ok(Math.abs(el.apoapsis - 26560 * 1.74) < 1e-6);
  assert.ok(Math.abs(el.period / 3600 - 11.97) < 0.01);
  assert.ok(Math.abs(el.argPeriapsis - 1.1) < 1e-9);
  assert.ok(Math.abs(el.trueAnomaly - 0.7) < 1e-9);
});

test("geostationary radius gives one sidereal day", () => {
  const el = A.elementsFromState({ rx: 42164, ry: 0, vx: 0, vy: Math.sqrt(mu / 42164) }, mu);
  assert.ok(Math.abs(el.period - 86164) < 5);
});

test("Kepler propagator closes an orbit after one period, including hyperbolic flybys", () => {
  const s = A.stateFromElements({ a: 26560, e: 0.74, nu: 2.5, argPeriapsis: -0.4, mu });
  const T = A.elementsFromState(s, mu).period;
  const p = A.keplerPropagate(s, T, mu);
  assert.ok(Math.hypot(p.rx - s.rx, p.ry - s.ry) < 1e-6);
  assert.ok(Math.hypot(p.vx - s.vx, p.vy - s.vy) < 1e-9);
  const hyp = { rx: 7000, ry: 0, vx: 2, vy: 11.5 };
  const e0 = A.elementsFromState(hyp, mu);
  assert.equal(e0.type, "hyperbola");
  const h1 = A.keplerPropagate(hyp, 4000, mu);
  const back = A.keplerPropagate(h1, -4000, mu);
  assert.ok(Math.hypot(back.rx - hyp.rx, back.ry - hyp.ry) < 1e-5);
  assert.ok(Math.abs(A.elementsFromState(h1, mu).energy - e0.energy) < 1e-9);
});

function orbitError(method, steps) {
  const s = A.stateFromElements({ a: 26560, e: 0.74, nu: Math.PI, argPeriapsis: 0, mu });
  const T = A.elementsFromState(s, mu).period;
  const bodies = [{ x: 0, y: 0, vx: 0, vy: 0, mu, fixed: true }, { x: s.rx, y: s.ry, vx: s.vx, vy: s.vy, mu: 0 }];
  const h = T / steps;
  for (let i = 0; i < steps; i++) A.step(bodies, h, method);
  const exact = A.keplerPropagate(s, h * steps, mu);
  return Math.hypot(bodies[1].x - exact.rx, bodies[1].y - exact.ry);
}

test("RK4 and velocity Verlet track the exact Kepler solution", () => {
  assert.ok(orbitError("rk4", 4000) < 0.01);
  assert.ok(orbitError("verlet", 40000) < 5);
});

test("velocity Verlet conserves N-body energy over many orbits", () => {
  const sun = A.BODIES.sun.mu;
  const bodies = [{ x: 0, y: 0, vx: 0, vy: 0, mu: sun }];
  for (const [aAU, ang] of [[0.387, 0.4], [0.723, 2.1], [1, 3.6], [1.524, 5.2]]) {
    const r = aAU * 1.495978707e8, v = Math.sqrt(sun / r);
    bodies.push({ x: r * Math.cos(ang), y: r * Math.sin(ang), vx: -v * Math.sin(ang), vy: v * Math.cos(ang), mu: 1e4 });
  }
  const c = A.barycenter(bodies);
  for (const b of bodies) { b.vx -= c.vx; b.vy -= c.vy; }
  const E0 = A.totalEnergy(bodies);
  const dt = 3600;
  for (let i = 0; i < 24 * 365 * 2; i++) A.stepVerlet(bodies, dt);
  const drift = Math.abs((A.totalEnergy(bodies) - E0) / E0);
  assert.ok(drift < 1e-7, "drift " + drift);
});

test("Hohmann transfer from LEO to GEO matches textbook delta-v", () => {
  const h = A.hohmann(6778, 42164, mu);
  assert.ok(Math.abs(h.dv1 * 1000 - 2397) < 3, "dv1 " + h.dv1 * 1000);
  assert.ok(Math.abs(h.dv2 * 1000 - 1456) < 3, "dv2 " + h.dv2 * 1000);
  assert.ok(Math.abs(h.timeOfFlight / 3600 - 5.29) < 0.02);
});

test("prograde burn raises apoapsis and telemetry exports serialize", () => {
  const r = 6778;
  const s = { rx: r, ry: 0, vx: 0, vy: Math.sqrt(mu / r) };
  const before = A.elementsFromState(s, mu);
  const after = A.elementsFromState(A.applyBurn(s, 0.1, 0), mu);
  assert.ok(after.apoapsis > before.apoapsis);
  assert.ok(after.e > before.e);
  const csv = A.telemetryCsv([{ t_s: 0, body: "Satellite", x_km: r }]);
  assert.match(csv, /^t_s,body,x_km/);
  const json = JSON.parse(A.stateJson({ scenario: "LEO" }, [{ name: "Earth", mu, radius: 6378, x: 0, y: 0, vx: 0, vy: 0 }]));
  assert.equal(json.bodies[0].name, "Earth");
  assert.ok(json.bodies[0].mass_kg > 5.9e24 && json.bodies[0].mass_kg < 6.0e24);
});
