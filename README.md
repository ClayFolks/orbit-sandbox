# Orbit Sandbox

An interactive 2D gravity and solar-system simulator. Launch planets, moons, comets, and stars with a slingshot drag, tweak mass, velocity, gravity, and simulation speed, toggle orbital trails and velocity vectors, and explore presets such as a stylized solar system, a binary star dance, a gravitational slingshot, the figure-eight three-body orbit, and moon capture.

**Live Demo:** [https://clayfolks.github.io/orbit-sandbox/](https://clayfolks.github.io/orbit-sandbox/)

## Free vs. Pro

The web app is free for its core features (about 20–25% of the features). A one-time license key unlocks the rest.

**Free for everyone:**

- Solar System preset
- Play/pause, reset, zoom
- Slingshot launch of Planets only
- Orbital trails

**Pro unlocks:**

- Other 4 presets (Binary Star Dance, Gravitational Slingshot, Figure-Eight 3-Body, Moon Capture)
- Moon, Comet and Star launches, mass and color settings
- Single-step, gravity strength and simulation speed
- Velocity vectors, labels, collision merging, follow center of mass, stop drift
- Body inspector with orbital diagnostics and editing
- Saved scenes

- [$4.99 App Pro License](https://payhip.com/b/Z3JNQ)
- [$19.99 ClayFolks All-Access Pass (All 12 Apps)](https://payhip.com/b/DQT94)

To activate, click **Unlock Pro** in the app and paste the license key from your Payhip download PDF.
The key is checked on your device, and Pro stays unlocked in that browser until you click **Clear / Lock**.

## Key Features

- **Slingshot Launching:** Press and drag on empty space to pull back the sling; release to throw a body in the opposite direction. Drag farther for more speed.
- **Newtonian Gravity Engine:** Every pair of bodies attracts with an inverse-square force, integrated with velocity Verlet in small fixed substeps so orbits stay stable.
- **Launch Settings:** Choose Planet, Moon, Comet, or Star, set the launch mass, and pick a color from the palette.
- **Simulation Controls:** Play/pause, single-step, reset, clear, zoom, gravity strength (0–4×), and simulation speed (0.1–5×). Keyboard Space toggles play/pause.
- **Visual Options:** Orbital trails, velocity vectors, name labels, inelastic collision merging, and follow-center-of-mass camera. "Stop drift" removes center-of-mass drift.
- **Presets:** Solar System, Binary Star Dance, Gravitational Slingshot, Figure-Eight 3-Body, and Moon Capture. Deep-link any preset with `?preset=<id>`.
- **Body Inspector:** Select a body on the canvas or in the list to see its mass, speed, and orbital diagnostics (distance, eccentricity, period, and whether the orbit is circular, elliptical, escape, or impact). Edit mass and velocity directly.
- **Saved Scenes:** Save scenes in `localStorage`, then reload or delete them.
- **Offline-Ready PWA:** Installable, works offline, and falls back to bundled JSON when the REST API is unavailable (for example on GitHub Pages).

## Screenshots

| Solar System | Figure-Eight 3-Body |
| --- | --- |
| ![Solar system preset with orbital trails](docs/screenshots/solar.png) | ![Figure-eight three-body preset](docs/screenshots/figure-eight.png) |

| Binary Star Dance | Launch Settings & Body Inspector |
| --- | --- |
| ![Binary star preset](docs/screenshots/binary.png) | ![Launch settings and body inspector](docs/screenshots/controls.png) |

| Mobile Viewport |
| --- |
| <img src="docs/screenshots/mobile.png" alt="Mobile view" width="320"> |

## Stack & Project Structure

- `web/` — Zero-build plain HTML, CSS, Canvas, and ES-module JavaScript PWA with relative paths, `manifest.webmanifest`, and offline `sw.js`.
- `data/` — Canonical JSON datasets (`presets.json`, `settings.json`), synced to `web/data/` and `mobile/data/` via `npm run sync`.
- `api/` — Zero-dependency Node.js RESTful API (`/api/health`, `/api/presets`, `/api/presets/:id`, `/api/settings`, `/api/simulate`, `/api/orbit`) that also serves `/web`.
- `mobile/` — React Native (Expo) app with Sandbox, Presets, Bodies, and Saved tabs, sharing the same physics engine and JSON data.
- `tests/` — Node built-in test runner suite covering the physics engine, orbit classification, collision merging, slingshot math, data integrity and preset stability, REST API endpoints, PWA/manifest checks, and credit rules.

## Running Locally

### 1. Web App + REST API
```bash
npm install
npm test
npm start
# Open http://localhost:3000
```

### 2. Simulate via the REST API
```bash
curl -X POST http://localhost:3000/api/simulate \
  -H "Content-Type: application/json" \
  -d '{"presetId":"binary-star-dance","seconds":30}'

curl -X POST http://localhost:3000/api/orbit \
  -H "Content-Type: application/json" \
  -d '{"body":{"mass":1,"x":200,"y":0,"vx":0,"vy":2.2},"primary":{"mass":1000,"x":0,"y":0}}'
```

### 3. Sync Canonical Data (after editing `data/` or `web/js/physics.js`)
```bash
npm run sync
```

### 4. React Native (Expo) Mobile App
```bash
cd mobile
npm install
npm start
```

## License

MIT License — see [LICENSE](LICENSE) for details.
