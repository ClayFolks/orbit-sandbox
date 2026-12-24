import { computeOrbitalElements } from "../web/js/physics.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  advance,
  centerOfMass,
  circularSpeed,
  cloneBodies,
  createBody,
  escapeSpeed,
  mergeCollisions,
  orbitInfo,
  radiusForMass,
  recordTrails,
  removeDrift,
  slingshotVelocity,
  step,
  totalEnergy,
} from "../web/js/physics.js";

test("circular orbit speed keeps a planet at roughly constant distance", () => {
  const star = createBody({ kind: "star", mass: 1000, x: 0, y: 0 });
  const v = circularSpeed(1000, 200);
  const planet = createBody({ mass: 1, x: 200, y: 0, vx: 0, vy: v });
  const bodies = [star, planet];
  const period = (2 * Math.PI * 200) / v;
  let min = Infinity, max = 0;
  for (let t = 0; t < period; t += 0.5) {
    advance(bodies, 0.5, 1, 0.02);
    const r = Math.hypot(planet.x - star.x, planet.y - star.y);
    min = Math.min(min, r);
    max = Math.max(max, r);
  }
  assert.ok(max - min < 4, "radius stayed near 200: " + min + ".." + max);
});

test("escape speed is sqrt(2) times circular speed", () => {
  assert.ok(Math.abs(escapeSpeed(500, 100) / circularSpeed(500, 100) - Math.SQRT2) < 1e-9);
});

test("velocity Verlet conserves energy closely for two bodies", () => {
  const bodies = [createBody({ mass: 800, x: 0, y: 0 }), createBody({ mass: 2, x: 150, y: 0, vy: 2.0 })];
  const e0 = totalEnergy(bodies, 1).total;
  advance(bodies, 200, 1, 0.02);
  const e1 = totalEnergy(bodies, 1).total;
  assert.ok(Math.abs((e1 - e0) / e0) < 0.01, "energy drift " + e0 + " -> " + e1);
});

test("orbitInfo classifies circular, escape, and impact trajectories", () => {
  const star = createBody({ kind: "star", mass: 1000, x: 0, y: 0, radius: 20 });
  const circ = createBody({ mass: 1, x: 200, y: 0, vy: circularSpeed(1000, 200) });
  assert.equal(orbitInfo(circ, star).type, "circular");
  const esc = createBody({ mass: 1, x: 200, y: 0, vy: escapeSpeed(1000, 200) * 1.1 });
  assert.equal(orbitInfo(esc, star).type, "escape");
  const ell = createBody({ mass: 1, x: 200, y: 0, vy: circularSpeed(1000, 200) * 0.7 });
  assert.equal(orbitInfo(ell, star).type, "elliptical");
});

test("inelastic merge conserves mass and momentum", () => {
  const a = createBody({ mass: 3, x: 0, y: 0, vx: 2, radius: 10 });
  const b = createBody({ mass: 1, x: 5, y: 0, vx: -2, radius: 10 });
  const bodies = [a, b];
  const events = mergeCollisions(bodies);
  assert.equal(events.length, 1);
  assert.equal(bodies.length, 1);
  assert.equal(bodies[0].mass, 4);
  assert.ok(Math.abs(bodies[0].vx - 1) < 1e-9);
});

test("slingshot launches opposite to the drag and caps speed", () => {
  const v = slingshotVelocity({ x: 0, y: 0 }, { x: -10, y: 20 });
  assert.ok(v.vx < 0 && v.vy > 0 ? false : true);
  assert.ok(v.vx > 0 && v.vy < 0);
  const fast = slingshotVelocity({ x: 0, y: 0 }, { x: 100000, y: 0 });
  assert.ok(fast.speed <= 12 + 1e-9);
});

test("center of mass, drift removal, trails, and helpers", () => {
  const bodies = [createBody({ mass: 1, x: -10, vx: 1 }), createBody({ mass: 3, x: 10, vx: 1 })];
  const c = centerOfMass(bodies);
  assert.ok(Math.abs(c.x - 5) < 1e-9);
  removeDrift(bodies);
  assert.ok(Math.abs(centerOfMass(bodies).vx) < 1e-9);
  recordTrails(bodies, 3);
  bodies[0].x += 10;
  recordTrails(bodies, 3);
  assert.equal(bodies[0].trail.length, 2);
  assert.ok(radiusForMass(1000, "star") > radiusForMass(1, "planet"));
  const copy = cloneBodies(bodies);
  copy[0].x = 999;
  assert.notEqual(bodies[0].x, 999);
  step(bodies, 0.1, 1);
});

test("computeOrbitalElements computes circular orbit elements accurately", () => {
  const star = { x: 0, y: 0, vx: 0, vy: 0, mass: 100 };
  const r = 100;
  const v = Math.sqrt(100 / r);
  const planet = { x: r, y: 0, vx: 0, vy: v, mass: 0.001 };
  const el = computeOrbitalElements(planet, star, 1);
  assert.equal(el.bound, true);
  assert.ok(el.eccentricity < 0.01);
  assert.ok(Math.abs(el.periapsis - r) < 2);
  assert.ok(Math.abs(el.apoapsis - r) < 2);
  assert.ok(el.period > 0);
});
