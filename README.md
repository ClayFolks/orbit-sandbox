# Orbital Mechanics Workbench

**Orbit Sandbox**, rebuilt as a serious orbital mechanics and astrodynamics workbench. Simulate two-body and N-body systems with a symplectic velocity Verlet integrator, classic Runge–Kutta 4, or an exact universal-variable Kepler propagator, inspect live orbital elements, plan Hohmann transfers and impulsive burns, and export state-vector telemetry.

**Live app:** [https://clayfolks.github.io/orbit-sandbox/](https://clayfolks.github.io/orbit-sandbox/)

## Free vs. Pro

**Free for everyone:**

- LEO (400 km) scenario with the symplectic velocity Verlet integrator
- High-DPI canvas with zoom, pan, scale grid, trails and osculating orbit
- Telemetry HUD and orbital elements table
- Reference-frame selection, time warp and diagnostics

**Pro unlocks:**

- GEO, Molniya, GTO, Earth–Moon, Inner Solar System and binary-star L4/L5 presets
- Runge–Kutta 4 and Kepler propagator integrators
- Hohmann transfer planner and impulsive maneuver tools with maneuver log
- Custom body inspector (add, edit and remove bodies)
- Telemetry CSV / JSON export and state-vector JSON export

- [$4.99 App Pro License](https://payhip.com/b/Z3JNQ)
- [$29.99 ClayFolks All-Access Pass](https://payhip.com/b/DQT94)

To activate, click **Unlock Pro** and paste the license key from your Payhip download. Previously issued keys remain valid.

## Features

- **Integrators:** velocity Verlet (symplectic, kick–drift–kick), RK4, and universal-variable Kepler propagation for systems with a single primary.
- **Telemetry HUD:** semi-major axis, eccentricity, periapsis and apoapsis radii and altitudes, orbital period, specific orbital energy, instantaneous velocity, radius and orbit type.
- **Views:** inertial, barycentric, or locked on the selected body; zoom with the wheel, drag to pan, click a body to select it.
- **Maneuvers:** Hohmann departure/arrival burns, total Δv, time of flight and phase angle; prograde/radial burns, circularization, and burns to a target apoapsis.
- **Presets:** LEO, GEO, Molniya, GTO, Earth–Moon with a translunar craft, inner Solar System, and an equal-mass binary with L4/L5 trojans.
- **Diagnostics:** simulation time, step count, relative energy drift and barycenter position.
- **Keyboard shortcuts:** Space run/pause, . step, R reset, F fit, +/− zoom, 1–4 views, T theme.

## Programming Languages & Tech Stack

- **Languages:** HTML5, CSS3, JavaScript (ES modules), JSON
- **Graphics:** High-DPI HTML5 Canvas 2D renderer and SVG history charts
- **Web:** Zero-build progressive web app with service worker and web manifest
- **API:** Node.js RESTful API for presets, settings and simulation requests
- **Mobile:** React Native (Expo) companion app
- **Testing:** Node.js built-in test runner (`node --test`)
- **Hosting:** GitHub Pages (`gh-pages` branch)

## Project Structure

- `web/` — the web app (`index.html`, `css/styles.css`, `js/app.js`, `js/astro-core.js`, `js/physics.js`, `js/pro-gate.js`)
- `data/` — JSON presets and settings for the API and mobile app
- `api/` — RESTful API
- `mobile/` — React Native (Expo) app
- `tests/` — astrodynamics core, physics, data, API and PWA tests

## Running Locally

```bash
npm install
npm test
npm start
```

## License

MIT License — see [LICENSE](LICENSE). Copyright (c) 2026 ClayFolks.
