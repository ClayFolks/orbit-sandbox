// Made by Farbod Yekta.
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  PanResponder,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";

import presetsData from "./data/presets.json";
import settingsData from "./data/settings.json";
import {
  advance,
  cloneBodies,
  createBody,
  dominantPrimary,
  formatNumber,
  mergeCollisions,
  orbitInfo,
  recordTrails,
  removeDrift,
  slingshotVelocity,
} from "./src/physics";
import { loadJSON, saveJSON } from "./src/storage";

const TABS = [
  { id: "sandbox", label: "Sandbox" },
  { id: "presets", label: "Presets" },
  { id: "bodies", label: "Bodies" },
  { id: "saved", label: "Saved" },
];
const SAVED_KEY = "orbit-sandbox:saved";
const WORLD = 1000; // world units across the sky view

// Optional REST API base (e.g. "http://localhost:3000"). Empty = use bundled JSON.
const API_BASE = "";

const C = {
  bg: "#050816",
  card: "#0f1730",
  card2: "#16203f",
  border: "#25325c",
  text: "#e8ecff",
  muted: "#98a3cf",
  accent: "#7c9cff",
  gold: "#fbbf24",
};

function sceneFromPreset(p) {
  return cloneBodies(p.bodies);
}

export default function App() {
  const [tab, setTab] = useState("sandbox");
  const [presets, setPresets] = useState(presetsData);
  const [source, setSource] = useState("Bundled JSON");
  const [presetId, setPresetId] = useState(presetsData[0].id);
  const [bodies, setBodies] = useState(() => sceneFromPreset(presetsData[0]));
  const [running, setRunning] = useState(true);
  const [gravity, setGravity] = useState(1);
  const [timeScale, setTimeScale] = useState(1.5);
  const [trails, setTrails] = useState(true);
  const [merge, setMerge] = useState(false);
  const [kind, setKind] = useState(settingsData.defaults.launchKind);
  const [mass, setMass] = useState(settingsData.defaults.launchMass);
  const [selectedId, setSelectedId] = useState(null);
  const [saved, setSaved] = useState(() => loadJSON(SAVED_KEY, []));
  const [size, setSize] = useState(320);
  const [, force] = useState(0);
  const bodiesRef = useRef(bodies);
  bodiesRef.current = bodies;
  const optsRef = useRef({});
  optsRef.current = { running, gravity, timeScale, trails, merge };
  const dragRef = useRef(null);
  const [drag, setDrag] = useState(null);

  useEffect(() => {
    if (!API_BASE) return;
    fetch(API_BASE + "/api/presets?full=1")
      .then((r) => r.json())
      .then((p) => {
        setPresets(p.presets);
        setSource("REST API");
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      const o = optsRef.current;
      if (o.running && bodiesRef.current.length) {
        const list = bodiesRef.current;
        advance(list, (1 / 30) * 30 * o.timeScale * 0.5, o.gravity, 0.05);
        if (o.merge) mergeCollisions(list);
        if (o.trails) recordTrails(list, 160);
      }
      force((n) => n + 1);
    }, 33);
    return () => clearInterval(id);
  }, []);

  const scale = size / WORLD;
  const toWorld = (px, py) => ({ x: (px - size / 2) / scale, y: (py - size / 2) / scale });

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          const { locationX, locationY } = e.nativeEvent;
          dragRef.current = { sx: locationX, sy: locationY, cx: locationX, cy: locationY };
          setDrag({ ...dragRef.current });
        },
        onPanResponderMove: (e) => {
          if (!dragRef.current) return;
          dragRef.current.cx = e.nativeEvent.locationX;
          dragRef.current.cy = e.nativeEvent.locationY;
          setDrag({ ...dragRef.current });
        },
        onPanResponderRelease: () => {
          const d = dragRef.current;
          dragRef.current = null;
          setDrag(null);
          if (!d) return;
          const start = toWorld(d.sx, d.sy);
          if (Math.hypot(d.cx - d.sx, d.cy - d.sy) < 8) {
            // Tap: select the nearest body, if any.
            let best = null;
            let bestD = 24 / scale;
            for (const b of bodiesRef.current) {
              const dist = Math.hypot(b.x - start.x, b.y - start.y);
              if (dist < bestD) { best = b; bestD = dist; }
            }
            setSelectedId(best ? best.id : null);
            return;
          }
          const end = toWorld(d.cx, d.cy);
          const v = slingshotVelocity(start, end, 0.035, 12);
          const k = settingsData.kinds.find((x) => x.id === kind) || settingsData.kinds[0];
          const body = createBody({ kind, mass, x: start.x, y: start.y, vx: v.vx, vy: v.vy, color: k.color });
          setBodies((list) => [...list, body]);
          setSelectedId(body.id);
          setPresetId(null);
        },
      }),
    [size, kind, mass, scale]
  );

  const loadPreset = (p) => {
    setPresetId(p.id);
    const s = p.settings || {};
    setGravity(s.gravity ?? 1);
    setTimeScale(s.timeScale ?? 1);
    setMerge(Boolean(s.merge));
    setTrails(s.trails ?? true);
    setBodies(sceneFromPreset(p));
    setSelectedId(null);
    setTab("sandbox");
  };

  const persistSaved = (next) => {
    setSaved(next);
    saveJSON(SAVED_KEY, next);
  };

  const saveScene = () => {
    if (!bodies.length) return;
    const scene = {
      presetId,
      gravity,
      timeScale,
      merge,
      trails,
      bodies: bodies.map(({ trail, alive, ...rest }) => rest),
    };
    persistSaved([{ name: "Scene " + (saved.length + 1) + " · " + bodies.length + " bodies", scene }, ...saved].slice(0, 12));
  };

  const renderSky = () => (
    <View
      style={[styles.sky, { height: size }]}
      onLayout={(e) => setSize(Math.round(e.nativeEvent.layout.width))}
      {...pan.panHandlers}
    >
      {trails &&
        bodies.map((b) =>
          b.trail
            .filter((_, i) => i % 3 === 0)
            .map((p, i) => (
              <View
                key={b.id + "-t" + i}
                pointerEvents="none"
                style={[styles.trailDot, { left: size / 2 + p[0] * scale - 1.5, top: size / 2 + p[1] * scale - 1.5, backgroundColor: b.color }]}
              />
            ))
        )}
      {bodies.map((b) => {
        const r = Math.max(3, b.radius * Math.max(0.6, Math.min(1.4, scale * 1.2)));
        return (
          <View
            key={b.id}
            pointerEvents="none"
            style={[
              styles.body,
              {
                left: size / 2 + b.x * scale - r,
                top: size / 2 + b.y * scale - r,
                width: r * 2,
                height: r * 2,
                borderRadius: r,
                backgroundColor: b.color,
                borderWidth: b.id === selectedId ? 2 : 0,
              },
              b.kind === "star" && styles.star,
            ]}
          />
        );
      })}
      {drag && Math.hypot(drag.cx - drag.sx, drag.cy - drag.sy) >= 8 && (
        <View pointerEvents="none" style={[styles.launchMark, { left: drag.sx - 6, top: drag.sy - 6 }]} />
      )}
      <Text style={styles.skyHint} pointerEvents="none">Drag to launch · tap a body to inspect</Text>
    </View>
  );

  const stepper = (label, value, set, step, min, max, fmt) => (
    <View style={styles.stepRow}>
      <Text style={styles.label}>{label}</Text>
      <TouchableOpacity style={styles.stepBtn} onPress={() => set(Math.max(min, +(value - step).toFixed(3)))}>
        <Text style={styles.stepBtnText}>−</Text>
      </TouchableOpacity>
      <Text style={styles.stepValue}>{fmt(value)}</Text>
      <TouchableOpacity style={styles.stepBtn} onPress={() => set(Math.min(max, +(value + step).toFixed(3)))}>
        <Text style={styles.stepBtnText}>+</Text>
      </TouchableOpacity>
    </View>
  );

  const renderSandbox = () => (
    <View>
      <View style={styles.card}>
        {renderSky()}
        <View style={styles.row}>
          <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={() => setRunning((r) => !r)}>
            <Text style={styles.btnPrimaryText}>{running ? "Pause" : "Play"}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.btn}
            onPress={() => {
              const p = presets.find((x) => x.id === presetId);
              if (p) loadPreset(p);
            }}
          >
            <Text style={styles.btnText}>Reset</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.btn} onPress={() => { setBodies([]); setSelectedId(null); setPresetId(null); }}>
            <Text style={styles.btnText}>Clear</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.btn} onPress={saveScene}>
            <Text style={styles.btnText}>Save</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.h2}>Launch</Text>
        <View style={styles.row}>
          {settingsData.kinds.map((k) => (
            <TouchableOpacity
              key={k.id}
              style={[styles.chip, kind === k.id && styles.chipActive]}
              onPress={() => { setKind(k.id); setMass(k.mass); }}
            >
              <Text style={styles.chipText}>{k.icon} {k.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {stepper("Mass", mass, setMass, mass < 1 ? 0.05 : 1, 0.01, 500, (v) => formatNumber(v, v < 1 ? 2 : 1))}
      </View>

      <View style={styles.card}>
        <Text style={styles.h2}>Simulation</Text>
        {stepper("Gravity", gravity, setGravity, 0.1, 0, 4, (v) => v.toFixed(1) + "×")}
        {stepper("Speed", timeScale, setTimeScale, 0.1, 0.1, 5, (v) => v.toFixed(1) + "×")}
        <View style={styles.switchRow}><Text style={styles.btnText}>Orbital trails</Text><Switch value={trails} onValueChange={(v) => { setTrails(v); if (!v) bodies.forEach((b) => { b.trail = []; }); }} /></View>
        <View style={styles.switchRow}><Text style={styles.btnText}>Merge on collision</Text><Switch value={merge} onValueChange={setMerge} /></View>
        <TouchableOpacity style={[styles.btn, { marginTop: 10, alignSelf: "flex-start" }]} onPress={() => removeDrift(bodies)}>
          <Text style={styles.btnText}>Stop drift</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderPresets = () => (
    <View>
      {presets.map((p) => (
        <TouchableOpacity key={p.id} style={[styles.card, p.id === presetId && styles.cardActive]} onPress={() => loadPreset(p)}>
          <Text style={styles.h2}>{p.icon} {p.name}</Text>
          <Text style={styles.muted}>{p.description}</Text>
          <Text style={styles.small}>{p.bodies.length} bodies</Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  const renderBodies = () => (
    <View style={styles.card}>
      <Text style={styles.h2}>Bodies ({bodies.length})</Text>
      {bodies.length === 0 && <Text style={styles.muted}>Empty space. Drag on the sandbox to launch a body.</Text>}
      {bodies.map((b) => {
        const primary = dominantPrimary(b, bodies);
        const info = primary ? orbitInfo(b, primary, gravity) : null;
        return (
          <TouchableOpacity key={b.id} style={[styles.bodyRow, b.id === selectedId && styles.cardActive]} onPress={() => setSelectedId(b.id)}>
            <View style={[styles.dot, { backgroundColor: b.color }]} />
            <View style={{ flex: 1 }}>
              <Text style={styles.btnText}>{b.name}</Text>
              <Text style={styles.small}>
                mass {formatNumber(b.mass, 2)} · speed {formatNumber(Math.hypot(b.vx, b.vy), 2)}
                {info ? " · " + info.type + " around " + info.primary + " (e " + formatNumber(info.eccentricity, 2) + ")" : ""}
              </Text>
            </View>
            <TouchableOpacity onPress={() => { setBodies((l) => l.filter((x) => x !== b)); if (selectedId === b.id) setSelectedId(null); }}>
              <Text style={styles.remove}>✕</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        );
      })}
    </View>
  );

  const renderSaved = () => (
    <View style={styles.card}>
      <Text style={styles.h2}>Saved scenes</Text>
      {saved.length === 0 && <Text style={styles.muted}>No saved scenes yet. Tap Save on the sandbox.</Text>}
      {saved.map((s, i) => (
        <View key={i} style={styles.bodyRow}>
          <TouchableOpacity
            style={{ flex: 1 }}
            onPress={() => {
              const sc = s.scene;
              setBodies(cloneBodies(sc.bodies));
              setGravity(sc.gravity ?? 1);
              setTimeScale(sc.timeScale ?? 1);
              setMerge(Boolean(sc.merge));
              setTrails(sc.trails ?? true);
              setPresetId(sc.presetId || null);
              setTab("sandbox");
            }}
          >
            <Text style={styles.btnText}>{s.name}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => persistSaved(saved.filter((_, j) => j !== i))}>
            <Text style={styles.remove}>✕</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={styles.title}>Orbit Sandbox</Text>
        <Text style={styles.small}>Data: {source}</Text>
      </View>
      <View style={styles.tabs}>
        {TABS.map((t) => (
          <TouchableOpacity key={t.id} style={[styles.tab, tab === t.id && styles.tabActive]} onPress={() => setTab(t.id)}>
            <Text style={[styles.tabText, tab === t.id && styles.tabTextActive]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <ScrollView contentContainerStyle={styles.content} scrollEnabled={!drag}>
        {tab === "sandbox" && renderSandbox()}
        {tab === "presets" && renderPresets()}
        {tab === "bodies" && renderBodies()}
        {tab === "saved" && renderSaved()}
        <Text style={styles.footer}>Orbit Sandbox · ClayFolks</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  header: { paddingHorizontal: 16, paddingTop: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { color: C.text, fontSize: 22, fontWeight: "800" },
  tabs: { flexDirection: "row", margin: 12, backgroundColor: C.card, borderRadius: 12, padding: 4 },
  tab: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 9 },
  tabActive: { backgroundColor: C.card2 },
  tabText: { color: C.muted, fontWeight: "600" },
  tabTextActive: { color: C.text },
  content: { padding: 12, paddingTop: 0 },
  card: { backgroundColor: C.card, borderColor: C.border, borderWidth: 1, borderRadius: 14, padding: 12, marginBottom: 12 },
  cardActive: { borderColor: C.gold },
  h2: { color: C.text, fontSize: 17, fontWeight: "700", marginBottom: 6 },
  muted: { color: C.muted, lineHeight: 19 },
  small: { color: C.muted, fontSize: 12, marginTop: 4 },
  sky: { backgroundColor: "#02040d", borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: C.border },
  body: { position: "absolute", borderColor: "#fff" },
  star: { shadowColor: C.gold, shadowOpacity: 0.9, shadowRadius: 10 },
  trailDot: { position: "absolute", width: 3, height: 3, borderRadius: 1.5, opacity: 0.45 },
  launchMark: { position: "absolute", width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: C.gold },
  skyHint: { position: "absolute", bottom: 6, left: 10, color: C.muted, fontSize: 11 },
  row: { flexDirection: "row", gap: 8, marginTop: 10, flexWrap: "wrap" },
  btn: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: C.border, backgroundColor: C.card2 },
  btnPrimary: { backgroundColor: C.gold, borderColor: C.gold },
  btnText: { color: C.text, fontWeight: "600" },
  btnPrimaryText: { color: "#06101f", fontWeight: "800" },
  chip: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, borderColor: C.border },
  chipActive: { borderColor: C.gold, backgroundColor: "rgba(251,191,36,0.14)" },
  chipText: { color: C.text, fontSize: 13 },
  stepRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 },
  label: { color: C.muted, flex: 1 },
  stepBtn: { width: 34, height: 34, borderRadius: 8, backgroundColor: C.card2, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: C.border },
  stepBtnText: { color: C.text, fontSize: 18, fontWeight: "700" },
  stepValue: { color: C.text, width: 60, textAlign: "center", fontVariant: ["tabular-nums"] },
  switchRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 10 },
  bodyRow: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: C.border, marginTop: 8 },
  dot: { width: 14, height: 14, borderRadius: 7 },
  remove: { color: C.muted, fontSize: 16, paddingHorizontal: 6 },
  footer: { color: C.muted, textAlign: "center", marginTop: 8, marginBottom: 16, fontSize: 12 },
});
