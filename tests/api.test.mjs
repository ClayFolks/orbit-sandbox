import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "../api/server.js";

let server;
let base;
before(async () => {
  server = createServer();
  await new Promise((r) => server.listen(0, r));
  base = "http://127.0.0.1:" + server.address().port;
});
after(() => server.close());

const post = (p, body) => fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

test("GET /api/health", async () => {
  const r = await fetch(base + "/api/health");
  assert.equal(r.status, 200);
  const b = await r.json();
  assert.equal(b.ok, true);
  assert.equal(b.service, "orbit-sandbox");
});

test("GET /api/presets lists and serves individual presets", async () => {
  const list = await (await fetch(base + "/api/presets")).json();
  assert.ok(list.count >= 5);
  const one = await fetch(base + "/api/presets/" + list.presets[0].id);
  assert.equal(one.status, 200);
  assert.ok(Array.isArray((await one.json()).bodies));
  assert.equal((await fetch(base + "/api/presets/nope")).status, 404);
  const full = await (await fetch(base + "/api/presets?full=1")).json();
  assert.ok(Array.isArray(full.presets[0].bodies));
});

test("GET /api/settings", async () => {
  const s = await (await fetch(base + "/api/settings")).json();
  assert.ok(s.defaults && s.kinds);
});

test("POST /api/simulate runs a preset and returns orbital diagnostics", async () => {
  const r = await post("/api/simulate", { presetId: "solar-system", seconds: 20 });
  assert.equal(r.status, 200);
  const b = await r.json();
  assert.equal(b.bodies.length, 9);
  assert.ok(b.bodies.every((x) => Number.isFinite(x.x)));
  assert.ok(b.bodies[1].orbit && typeof b.bodies[1].orbit.type === "string");
});

test("POST /api/simulate validates input", async () => {
  assert.equal((await post("/api/simulate", {})).status, 400);
  assert.equal((await post("/api/simulate", { presetId: "missing" })).status, 404);
  assert.equal((await post("/api/simulate", { bodies: [{ mass: -1 }] })).status, 400);
  assert.equal((await post("/api/simulate", { presetId: "solar-system", seconds: 9999 })).status, 400);
  const bad = await fetch(base + "/api/simulate", { method: "POST", body: "{nope" });
  assert.equal(bad.status, 400);
});

test("POST /api/orbit classifies a circular orbit", async () => {
  const r = await post("/api/orbit", {
    body: { mass: 1, x: 200, y: 0, vx: 0, vy: Math.sqrt(1000 / 200) },
    primary: { mass: 1000, x: 0, y: 0 },
  });
  assert.equal(r.status, 200);
  const o = await r.json();
  assert.equal(o.type, "circular");
  assert.equal((await post("/api/orbit", {})).status, 400);
});

test("unknown routes, methods, and static hosting", async () => {
  assert.equal((await fetch(base + "/api/unknown")).status, 404);
  assert.equal((await fetch(base + "/api/health", { method: "DELETE" })).status, 405);
  const page = await fetch(base + "/");
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Orbit Sandbox/);
  assert.equal((await fetch(base + "/../package.json")).status, 404);
});
