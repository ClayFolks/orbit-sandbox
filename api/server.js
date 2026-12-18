// Made by Farbod Yekta.
/**
 * Orbit Sandbox REST API (Node built-in http, zero dependencies).
 * Serves presets and settings, runs physics simulations headlessly
 * (POST /api/simulate), computes orbital diagnostics (POST /api/orbit),
 * and hosts the static /web PWA when run via "npm start".
 */
import http from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  advance,
  cloneBodies,
  dominantPrimary,
  mergeCollisions,
  orbitInfo,
  totalEnergy,
} from "../web/js/physics.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

export function loadData(dir) {
  const base = dir || path.join(root, "data");
  const read = (name) => JSON.parse(readFileSync(path.join(base, name + ".json"), "utf8"));
  return { presets: read("presets"), settings: read("settings") };
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function sendJSON(res, status, body) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(body));
}

function readBody(req, limit = 128 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(Object.assign(new Error("Request body too large"), { status: 413, code: "payload_too_large" }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error("Body must be valid JSON"), { status: 400, code: "bad_request" }));
      }
    });
    req.on("error", reject);
  });
}

function serveStatic(req, res, pathname) {
  const webRoot = path.join(root, "web");
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith("/")) rel += "index.html";
  const file = path.normalize(path.join(webRoot, rel));
  if (!file.startsWith(webRoot) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream" });
  res.end(readFileSync(file));
}

const bad = (message) => Object.assign(new Error(message), { status: 400, code: "bad_request" });

function validBodies(list) {
  if (!Array.isArray(list) || list.length === 0) throw bad("Provide a non-empty bodies array or a presetId");
  if (list.length > 50) throw bad("At most 50 bodies per simulation");
  for (const b of list) {
    if (!b || typeof b !== "object") throw bad("Each body must be an object");
    if (!(Number(b.mass) > 0)) throw bad("Body mass must be a positive number");
    for (const k of ["x", "y", "vx", "vy"]) {
      if (!Number.isFinite(Number(b[k] ?? 0))) throw bad("Body field " + k + " must be a valid number");
    }
  }
  return list;
}

function summarize(bodies, gravity) {
  return bodies.map((b) => {
    const primary = dominantPrimary(b, bodies);
    const out = { id: b.id, name: b.name, kind: b.kind, mass: b.mass, x: b.x, y: b.y, vx: b.vx, vy: b.vy };
    if (primary) out.orbit = orbitInfo(b, primary, gravity);
    return out;
  });
}

export function createServer(options) {
  const opts = options || {};
  const db = opts.data || loadData();

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const pathname = url.pathname.replace(/\/+$/, "") || "/";

    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "content-type",
      });
      res.end();
      return;
    }

    try {
      if (pathname === "/api" || pathname.startsWith("/api/")) {
        if (req.method !== "GET" && req.method !== "POST") {
          return sendJSON(res, 405, { error: "method_not_allowed", message: "Use GET or POST" });
        }

        if (pathname === "/api/health" && req.method === "GET") {
          return sendJSON(res, 200, { ok: true, service: "orbit-sandbox", presets: db.presets.length });
        }

        if (pathname === "/api/presets" && req.method === "GET") {
          if (url.searchParams.get("full") === "1") {
            return sendJSON(res, 200, { count: db.presets.length, presets: db.presets });
          }
          return sendJSON(res, 200, {
            count: db.presets.length,
            presets: db.presets.map((p) => ({ id: p.id, name: p.name, icon: p.icon, description: p.description, bodies: p.bodies.length })),
          });
        }

        const m = pathname.match(/^\/api\/presets\/([\w-]+)$/);
        if (m && req.method === "GET") {
          const p = db.presets.find((x) => x.id === m[1]);
          if (!p) return sendJSON(res, 404, { error: "not_found", message: "Unknown preset" });
          return sendJSON(res, 200, p);
        }

        if (pathname === "/api/settings" && req.method === "GET") {
          return sendJSON(res, 200, db.settings);
        }

        if (pathname === "/api/simulate" && req.method === "POST") {
          const body = await readBody(req);
          let source;
          let preset = null;
          if (body.presetId) {
            preset = db.presets.find((x) => x.id === body.presetId);
            if (!preset) return sendJSON(res, 404, { error: "not_found", message: "Unknown preset" });
            source = preset.bodies;
          } else {
            source = body.bodies;
          }
          validBodies(source);
          const seconds = body.seconds === undefined ? 10 : Number(body.seconds);
          if (!Number.isFinite(seconds) || seconds < 0 || seconds > 600) throw bad("seconds must be between 0 and 600");
          const presetGravity = preset && preset.settings && preset.settings.gravity;
          const gravity = body.gravity === undefined ? (presetGravity ?? 1) : Number(body.gravity);
          if (!Number.isFinite(gravity) || gravity < 0 || gravity > 10) throw bad("gravity must be between 0 and 10");
          const presetMerge = Boolean(preset && preset.settings && preset.settings.merge);
          const merge = body.merge === undefined ? presetMerge : Boolean(body.merge);
          const bodies = cloneBodies(source);
          const energyBefore = totalEnergy(bodies, gravity).total;
          const merges = [];
          const chunks = Math.max(1, Math.ceil(seconds / 0.5));
          for (let i = 0; i < chunks && seconds > 0; i++) {
            advance(bodies, seconds / chunks, gravity, 0.02);
            if (merge) merges.push(...mergeCollisions(bodies));
          }
          return sendJSON(res, 200, {
            presetId: preset ? preset.id : null,
            seconds,
            gravity,
            merge,
            merges,
            energyBefore,
            energyAfter: totalEnergy(bodies, gravity).total,
            bodies: summarize(bodies, gravity),
          });
        }

        if (pathname === "/api/orbit" && req.method === "POST") {
          const body = await readBody(req);
          if (!body.body || !body.primary) throw bad("Provide body and primary objects");
          validBodies([body.body, body.primary]);
          const pair = cloneBodies([body.body, body.primary]);
          const gravity = body.gravity === undefined ? 1 : Number(body.gravity);
          if (!Number.isFinite(gravity) || gravity < 0) throw bad("gravity must be a non-negative number");
          return sendJSON(res, 200, orbitInfo(pair[0], pair[1], gravity));
        }

        return sendJSON(res, 404, { error: "not_found", message: "Unknown API route" });
      }

      if (opts.static === false) {
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        res.end("Not found");
        return;
      }
      serveStatic(req, res, url.pathname);
    } catch (err) {
      const status = err.status || 500;
      sendJSON(res, status, { error: err.code || "internal_error", message: status === 500 ? "Unexpected server error" : err.message });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  createServer().listen(port, () => {
    console.log("Orbit Sandbox running at http://localhost:" + port);
  });
}
