import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { advance, cloneBodies, mergeCollisions } from "../web/js/physics.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const json = (p) => JSON.parse(readFileSync(path.join(root, p), "utf8"));

test("canonical data is synced to web/ and mobile/", () => {
  for (const name of ["presets", "settings"]) {
    const canonical = readFileSync(path.join(root, "data", name + ".json"), "utf8");
    assert.equal(readFileSync(path.join(root, "web/data", name + ".json"), "utf8"), canonical);
    assert.equal(readFileSync(path.join(root, "mobile/data", name + ".json"), "utf8"), canonical);
  }
  assert.equal(
    readFileSync(path.join(root, "mobile/src/physics.js"), "utf8"),
    readFileSync(path.join(root, "web/js/physics.js"), "utf8")
  );
});

test("presets are well formed with unique ids", () => {
  const presets = json("data/presets.json");
  assert.ok(presets.length >= 5);
  const ids = new Set();
  for (const p of presets) {
    assert.ok(p.id && p.name && p.description);
    assert.ok(!ids.has(p.id), "duplicate " + p.id);
    ids.add(p.id);
    assert.ok(p.bodies.length >= 2);
    for (const b of p.bodies) {
      assert.ok(b.mass > 0, p.id + " body mass");
      for (const k of ["x", "y", "vx", "vy"]) assert.ok(Number.isFinite(b[k]), p.id + " " + k);
      assert.match(b.color, /^#[0-9a-f]{6}$/i);
    }
  }
  for (const id of ["solar-system", "binary-star-dance", "gravitational-slingshot", "figure-eight"]) assert.ok(ids.has(id), id);
});

test("settings define defaults, limits, kinds, and a palette", () => {
  const s = json("data/settings.json");
  assert.ok(s.defaults && s.limits && s.kinds.length >= 4 && s.palette.length >= 6);
  assert.ok(s.kinds.some((k) => k.id === s.defaults.launchKind));
});

test("every preset stays finite and bounded over a short run", () => {
  // Short sanity check only (about 20 simulated seconds per preset).
  for (const p of json("data/presets.json")) {
    const bodies = cloneBodies(p.bodies);
    for (let i = 0; i < 40; i++) {
      advance(bodies, 0.5, p.settings.gravity ?? 1, 0.02);
      if (p.settings.merge) mergeCollisions(bodies);
    }
    for (const b of bodies) {
      assert.ok([b.x, b.y, b.vx, b.vy].every(Number.isFinite), p.id + " went non-finite");
      assert.ok(Math.hypot(b.x, b.y) < 3000, p.id + " body " + b.name + " flew away");
    }
  }
});
