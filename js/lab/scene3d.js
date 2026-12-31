// The circuit in 3D, built from the BuxinBlox component models at real size. 1 unit = 1 cm.
import { createMainView, disposeAll, sharedRenderer, visibleBox } from "../sim/view3d.js";
import { cursorZoom } from "../sim/cursor-zoom.js";
import { addReflections } from "../../parts/component-light.js";
import { mergeStill } from "../../parts/merge-meshes.js";
import { PART_MAP, pinsOf, toMillimetres } from "./part-map.js";
import { rgbLevels } from "./parts.js";
import { seated } from "./sim.js";

const TOP = 0.856; // Height of the breadboard surface.
const TURN = Math.PI * 2 / 0.6; // Motors turn once in 0.6 seconds, as in the breadboard view.
const modules = new Map(); // Model files that are ready, by part type.
async function loadModel(type) {
  const { component, file = "model.js" } = type === "breadboard" ? { component: "breadboard" } : PART_MAP[type];
  modules.set(type, await import(`../../parts/${component}/${file}`));
}

// Finds the model pin for a lab pin. Equal names, such as GND, are told apart by their place.
function modelPin(entry, spots, first) {
  const [name, x, z] = entry;
  let best = null;
  for (const s of spots) {
    if (s.name !== name) continue;
    const d = Math.hypot(s.at.x - first.x - x / 10, s.at.z - first.z - z / 10);
    if (!best || d < best.d) best = { s, d };
  }
  return best?.s || null;
}

export function createLabScene(container, { onPick = () => {}, onProblem = () => {} } = {}) {
  const T = window.THREE;
  if (!T?.OrbitControls) throw new Error("No Three.js");
  sharedRenderer();
  const surface = document.createElement("div");
  surface.style.cssText = "width:100%;height:100%;touch-action:none";
  container.append(surface);

  const scene = new T.Scene();
  scene.background = new T.Color(0xf5f8fe);
  scene.add(new T.HemisphereLight(0xffffff, 0x667788, 0.8));
  const sun = new T.DirectionalLight(0xffffff, 0.5);
  sun.position.set(5, 14, 8);
  scene.add(sun);
  const table = new T.Mesh(new T.BoxGeometry(200, 0.4, 160), new T.MeshStandardMaterial({ color: 0xa3b1c6, roughness: 0.95 }));
  table.position.y = -0.2;
  scene.add(table);
  const cam = new T.PerspectiveCamera(38, 1, 0.1, 600);
  const orbit = new T.OrbitControls(cam, surface);
  orbit.maxPolarAngle = 1.5;
  orbit.minDistance = 2;
  orbit.maxDistance = 220;
  let moved = false; // True after the student turns or zooms the view.
  orbit.addEventListener("start", () => { moved = true; });
  cursorZoom(T, scene, cam, orbit, surface, () => { moved = true; });

  const placed = new Map(); // Part id -> its model in the scene.
  let bench = null, wireGroup = null, wires = [], ends = null;
  let state = null, sim = null, angleOf = () => 90, selected = null;
  let wireSign = "", closed = false, framed = false, last = performance.now();
  const loading = new Set(), failed = new Set();

  const prepare = (type) => {
    if (loading.has(type) || failed.has(type)) return;
    loading.add(type);
    loadModel(type).catch(() => {
      failed.add(type);
      onProblem("A 3D model could not load.");
    }).then(() => {
      loading.delete(type);
      if (!closed) sync();
    });
  };

  function addPart(p, mod) {
    const model = mod.createModel(T);
    addReflections(T, model.object);
    const map = PART_MAP[p.type];
    // Sensors and boards have many still pieces, so they are joined to draw faster.
    let joinedPieces = [];
    if (map.sensor) joinedPieces = mergeStill(T, model.object, model.object.children.filter((o) => !o.visible));
    const holder = new T.Group(), tilt = new T.Group();
    holder.userData.part = p.id;
    model.object.scale.setScalar(5);
    tilt.add(model.object);
    holder.add(tilt);
    scene.add(holder);
    model.controls.setMuted?.(true); // The lab shows the buzzer without sound.
    model.controls.print?.("", "");
    const item = { type: p.type, model, holder, tilt, joinedPieces, leads: null, pins: new Map(), sign: "", seen: {}, turn: 0, speed: 0, angle: null };
    placed.set(p.id, item);
    return item;
  }
  function removePart(id) {
    const it = placed.get(id);
    scene.remove(it.holder);
    if (it.leads) { scene.remove(it.leads); disposeAll(it.leads); }
    (it.joinedPieces || []).forEach?.((g) => g.dispose?.());
    it.model.dispose();
    placed.delete(id);
  }

  // Puts a model where the breadboard view shows it, with every leg in its hole.
  function pose(it, p) {
    const map = PART_MAP[p.type], sits = seated(p);
    const sign = [p.x, p.y, sits, p.flip, p.span, p.two].join();
    if (it.sign === sign) return false;
    it.sign = sign;
    it.tilt.rotation.x = map.lies || (map.sensor && sits) ? -Math.PI / 2 : 0;
    it.holder.position.set(0, 0, 0);
    it.holder.rotation.y = T.MathUtils.degToRad(map.turn || 0) + (p.flip ? Math.PI : 0);
    it.holder.updateMatrixWorld(true);
    const spots = it.model.pins.map((q) => ({ name: q.name, at: it.model.object.localToWorld(q.position.clone()) }));
    const start = spots.find((s) => s.name === Object.values(map.pins)[0][0]).at;
    const pairs = pinsOf(p).map((q) => {
      const [x, z] = toMillimetres(p.x + q.x, p.y + q.y);
      const entry = map.pins[q.n];
      const spot = p.flip ? spots.find((s) => s.name === entry[0]) : modelPin(entry, spots, start);
      return { n: q.n, spot, x: x / 10, z: z / 10 };
    });
    const middle = (f) => pairs.reduce((s, q) => s + f(q), 0) / pairs.length;
    const dx = middle((q) => q.x - q.spot.at.x), dz = middle((q) => q.z - q.spot.at.z);
    const low = Math.min(...pairs.map((q) => q.spot.at.y));
    const dy = sits ? TOP - (map.sink ?? 5) / 10 - low : -visibleBox(T, it.holder).min.y;
    it.holder.position.set(dx, dy, dz);
    it.holder.updateMatrixWorld(true);

    if (it.leads) { scene.remove(it.leads); disposeAll(it.leads); it.leads = null; }
    it.pins.clear();
    for (const q of pairs) {
      const at = q.spot.at.clone().add(new T.Vector3(dx, dy, dz));
      it.pins.set(q.n, sits ? new T.Vector3(q.x, TOP, q.z) : at);
      // A short bent leg reaches the hole when the leg spacing differs a little.
      const off = Math.hypot(at.x - q.x, at.z - q.z);
      if (!sits || off < 0.025) continue;
      it.leads ||= new T.Group();
      const length = off + 0.06;
      const bend = new T.Mesh(new T.BoxGeometry(length, 0.05, 0.06), new T.MeshStandardMaterial({ color: 0xcdd1d5, metalness: 0.4, roughness: 0.4 }));
      bend.position.set((at.x + q.x) / 2, TOP + 0.05, (at.z + q.z) / 2);
      bend.rotation.y = -Math.atan2(q.z - at.z, q.x - at.x);
      it.leads.add(bend);
    }
    if (it.leads) scene.add(it.leads);
    return true;
  }

  const currentOf = (p) => sim.els.find((e) => e.part === p)?.i || 0;
  const tagOf = (p) => (tag) => sim.els.find((e) => e.part === p && e.tag === tag)?.i || 0;

  // Shows the simulated state on a model.
  function show(it, p) {
    const c = it.model.controls, i = currentOf(p);
    const once = (key, value, f) => { const v = JSON.stringify(value); if (it.seen[key] !== v) { it.seen[key] = v; f?.(value); } };
    if (p.type === "led") {
      const level = Math.min(1, Math.max(0, i) / 0.02);
      once("color", p.color, c.setColor);
      once("level", Math.round(level * 200) / 200, (v) => { c.setLevel(v); c.setOn(v > 0.004); });
    } else if (p.type === "rgb") once("rgb", rgbLevels(tagOf(p)).map((v) => Math.round(v * 200) / 200), (v) => c.setColor(...v));
    else if (p.type === "res") once("ohms", p.ohms, c.setValue);
    else if (p.type === "pot") once("pos", p.pos / 100, c.setValue);
    else if (p.type === "btn") once("down", p.down, c.press);
    else if (p.type === "sw") once("down", p.down, c.setOn);
    else if (p.type === "buz") once("on", i > 0.015, c.setOn);
    else if (p.type === "relay") once("on", !!sim.relay(p), c.setOn);
    else if (p.type === "lcd") {
      const s = sim.screen?.(p);
      once("on", i > 0.001 && s?.backlight !== false, c.setBacklight);
      once("text", i > 0.001 && s ? s.lines : ["", ""], (lines) => c.print?.(...lines));
    }
    else if (p.type === "oled") once("on", i > 0.001, c.setPower);
    else if (p.type === "servo") it.angle = angleOf(p);
    else if (p === sim.mcu) {
      once("power", sim.powered, c.setPowerLed);
      once("pin", sim.high(p.type === "esp" ? 2 : 13), c.setBuiltInLed);
    }
    if (c.turn) it.speed = Math.abs(i) > 0.02 ? Math.sign(i) * TURN : 0;
    if (p.type === "pump") once("on", i > 0.02, c.setOn);
  }

  const pointOf = (key) => {
    const t = sim.T.find((q) => q.key === key);
    if (!t) return null;
    const own = t.part && placed.get(t.part.id)?.pins.get(t.pin);
    if (own) return own.clone();
    const [x, z] = toMillimetres(t.x, t.y);
    return new T.Vector3(x / 10, t.part && !t.hole ? 0.3 : TOP, z / 10);
  };

  function drawWires() {
    const list = state.wires.map((w) => ({ w, a: pointOf(w.a), b: pointOf(w.b) })).filter((q) => q.a && q.b);
    const sign = JSON.stringify(list.map((q) => [q.w.color, q.w.bend, q.a.toArray(), q.b.toArray()]));
    if (sign !== wireSign) {
      wireSign = sign;
      if (wireGroup) { scene.remove(wireGroup); disposeAll(wireGroup); }
      wireGroup = new T.Group();
      wires = [];
      list.forEach(({ w, a, b }, n) => {
        const far = Math.hypot(a.x - b.x, a.z - b.z);
        const rise = Math.min(3.2, 0.7 + far * 0.13) + (n % 5) * 0.18;
        const [mx, mz] = w.bend ? toMillimetres(w.bend.x, w.bend.y).map((v) => v / 10) : [(a.x + b.x) / 2, (a.z + b.z) / 2];
        const points = [];
        for (let k = 0; k <= 24; k++) {
          // The path from above is the same curve as in the breadboard view.
          const t = (1 - Math.cos(Math.PI * k / 24)) / 2, s = 1 - t;
          points.push(new T.Vector3(
            s * s * a.x + 2 * s * t * mx + t * t * b.x,
            s * a.y + t * b.y + rise * (1 - (2 * t - 1) ** 4),
            s * s * a.z + 2 * s * t * mz + t * t * b.z,
          ));
        }
        const curve = new T.CatmullRomCurve3(points);
        const material = new T.MeshStandardMaterial({ color: w.color, roughness: 0.55 });
        const tube = new T.Mesh(new T.TubeGeometry(curve, 40, 0.07, 7), material);
        // A wider, hidden tube makes thin wires easy to click.
        const target = new T.Mesh(new T.TubeGeometry(curve, 24, 0.2, 5), material);
        target.visible = false;
        target.userData.wire = w;
        wireGroup.add(tube, target);
        wires.push({ tube, target, a, b });
      });
      scene.add(wireGroup);
    } else wires.forEach((q, k) => { q.target.userData.wire = list[k].w; });
    mark();
  }

  // Lights the chosen wire and puts a ring at both ends.
  function mark() {
    if (ends) { scene.remove(ends); disposeAll(ends); ends = null; }
    for (const q of wires) {
      const on = q.target.userData.wire === selected;
      q.tube.material.emissive.setHex(on ? 0xffa000 : 0);
      q.tube.material.emissiveIntensity = on ? 0.75 : 0;
      if (!on) continue;
      ends = new T.Group();
      for (const at of [q.a, q.b]) {
        const ring = new T.Mesh(new T.TorusGeometry(0.24, 0.05, 8, 28), new T.MeshBasicMaterial({ color: 0xff8a00 }));
        ring.rotation.x = Math.PI / 2;
        ring.position.copy(at);
        ring.position.y += 0.06;
        ends.add(ring);
      }
      scene.add(ends);
    }
  }

  function sync() {
    if (!state || closed) return;
    if (!bench && !modules.has("breadboard")) prepare("breadboard");
    else if (!bench) {
      bench = modules.get("breadboard").createModel(T);
      bench.object.scale.setScalar(5);
      scene.add(bench.object);
    }
    for (const id of [...placed.keys()]) {
      const p = state.parts.find((q) => q.id === id);
      if (!p || p.type !== placed.get(id).type) removePart(id);
    }
    for (const p of state.parts) {
      let it = placed.get(p.id);
      if (!it) {
        const ready = modules.get(p.type);
        if (!ready) { prepare(p.type); continue; }
        it = addPart(p, ready);
      }
      pose(it, p);
      show(it, p);
    }
    drawWires();
    view.redraw();
    if (!framed && bench && state.parts.every((p) => placed.has(p.id) || failed.has(p.type))) {
      framed = true;
      fit();
    }
  }
  function fit() {
    moved = false;
    const box = new T.Box3(new T.Vector3(-4.2, 0, -2.8), new T.Vector3(4.2, 1, 2.8));
    for (const it of placed.values()) box.union(visibleBox(T, it.holder));
    const sphere = box.getBoundingSphere(new T.Sphere());
    const half = T.MathUtils.degToRad(cam.fov / 2);
    const narrow = Math.min(half, Math.atan(Math.tan(half) * cam.aspect));
    cam.position.copy(sphere.center).addScaledVector(new T.Vector3(0.12, 1, 0.85).normalize(), sphere.radius / Math.sin(narrow) * (cam.aspect < 1 ? 1 : 0.86));
    orbit.target.copy(sphere.center);
    orbit.update();
    view.redraw();
  }

  const step = () => {
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    for (const it of placed.values()) {
      if (it.speed) { it.turn = (it.turn + it.speed * dt) % (Math.PI * 2); it.model.controls.turn(it.turn); }
      if (it.angle !== null && it.shown !== it.angle) {
        const from = it.shown ?? 90, d = it.angle - from, most = 400 * dt;
        it.shown = Math.abs(d) <= most ? it.angle : from + Math.sign(d) * most;
        it.model.controls.setAngle(it.shown);
      }
    }
  };
  const view = createMainView({ container: surface, scene, cam, update: step });

  // A click picks the nearest wire or part. A drag turns the view.
  const ray = new T.Raycaster();
  let press = null;
  const down = (e) => { press = { x: e.clientX, y: e.clientY }; };
  const up = (e) => {
    if (!press || Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) { press = null; return; }
    press = null;
    const r = surface.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam);
    const hit = ray.intersectObjects([...wires.map((q) => q.target), ...[...placed.values()].map((it) => it.holder)], true)
      .find((q) => q.object.userData.wire || q.object.visible);
    if (!hit) { onPick(null); return; }
    if (hit.object.userData.wire) { onPick(hit.object.userData.wire); return; }
    let o = hit.object;
    while (o && o.userData.part === undefined) o = o.parent;
    onPick(o ? state.parts.find((p) => p.id === o.userData.part) || null : null);
  };
  surface.addEventListener("pointerdown", down);
  surface.addEventListener("pointerup", up);

  return {
    update(nextState, nextSim, angle) { state = nextState; sim = nextSim; angleOf = angle; sync(); },
    select(what) { selected = what; mark(); view.redraw(); },
    refit() { framed = false; sync(); },
    fit,
    // After a change of size: fits the circuit again, and keeps a view that the student chose.
    resized() { view.resize(); if (framed && !moved) fit(); },
    zoom(f) {
      moved = true;
      cam.position.sub(orbit.target).multiplyScalar(f).add(orbit.target);
      orbit.update();
      view.redraw();
    },
    // Lets tests compare the scene with the circuit.
    inspect: () => ({
      ready: !!bench && !loading.size && state.parts.every((p) => placed.has(p.id)),
      bench, parts: placed, wires, cam, surface,
    }),
    close() {
      closed = true;
      surface.removeEventListener("pointerdown", down);
      surface.removeEventListener("pointerup", up);
      orbit.dispose();
      view.close();
      for (const id of [...placed.keys()]) removePart(id);
      bench?.dispose();
      disposeAll(scene);
      surface.remove();
    },
  };
}