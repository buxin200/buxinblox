import { numberInput } from "../blocks/fields.js";
import { numberShadow } from "../blocks/program.js";
import { input as V } from "../core/program-reader.js";
import { loadDraft } from "../core/autosave.js";
import { requestedWorld, sizeOf } from "../core/world-editor.js";
import { OBJECTS } from "../../worlds/object-sizes.js";
import { settingName, BOARD_NAMES } from "../core/builder.js";
import { pinLabel } from "../core/pin-blocks.js";
import { connectionTableHtml } from "../core/connections.js";
import { ultrasonicModels } from "../../parts/model-registry.js";
import { measure, createRangeView, distanceFunction, closerFunction } from "../../parts/ultrasonic/sensor.js";
import { prepareExtraSensors, createExtraSensors } from "./extra-sensors.js";
import { isExtraSensor } from "../../parts/sensor-defs.js";
import { prepareElectronics, createElectronicsUI } from "./electronics.js";

const safe = (s) => String(s).replace(/[^a-zA-Z0-9_]/g, "_");
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));

const AVR = [7, 4, 12, 2, 3, 8, 9, 10, 11, 5, 6, 14, 15, 16, 17, 18, 19, 13];
const ESP = [16, 17, 21, 22, 23, 18, 19, 14, 25, 26, 27, 32, 33, 4, 13];

const makeUltrasonic = (id, data) => ({
  id, ...data,
  distance: `bb_ultra_distance_${id}`,
  closer: `bb_ultra_closer_${id}`,
  mode: "auto", value: 30, range: false,
});

function definitionsFor(s) {
  const suffix = s.world ? ` (${s.label.toLowerCase()})` : s.mount === "rear-distance" ? " behind" : s.no > 1 ? ` (sensor ${s.no})` : "";
  const distanceLabel = s.world ? `${s.label.toLowerCase()} distance (cm)`
    : s.mount === "rear-distance" ? "distance behind (cm)" : `distance ahead${s.no > 1 ? suffix : ""} (cm)`;
  return [
    {
      type: s.distance, message0: distanceLabel, output: "Number", colour: 190,
      tooltip: "Distance in centimetres, from 2 to 400. Gives -1 when the sensor hears no echo.",
    },
    {
      type: s.closer, message0: `obstacle${suffix} closer than %1 cm?`, args0: [numberInput("N")],
      output: "Boolean", colour: 190, inputsInline: true,
      tooltip: "True when an object is closer than this distance. False when there is no echo.",
    },
  ];
}

// Registers robot and world sensors before the pin system is created.
export async function prepareSensors(project) {
  const edited = project.editedWorld || await requestedWorld();
  const sensors = [];
  const make = makeUltrasonic;

  for (const item of project.built?.parts || []) {
    if (item.part !== "ultrasonic") continue;
    const mount = item.mount;
    const label = mount === "rear-distance" ? "Rear distance sensor"
      : project.built.base === "robot-car" ? "Front distance sensor" : "Distance sensor";
    sensors.push(make(safe(mount), {
      mount, label, world: false,
      trig: settingName(`${mount}.trig`), echo: settingName(`${mount}.echo`),
      legacy: `built_distance_${safe(mount)}`,
    }));
  }

  let draft = null;
  try { draft = loadDraft(); } catch (e) { /* A new project has no draft. */ }
  const used = { avr: new Set(), esp32: new Set() };
  for (const p of project.config.pins) {
    if (p.default !== undefined && p.default !== null) used.avr.add(Number(p.default));
    if (p.esp32 !== undefined && p.esp32 !== null) used.esp32.add(Number(p.esp32));
  }
  if (project.built) {
    used.avr = new Set(Object.values(project.built.pins?.avr || {}).map(Number));
    used.esp32 = new Set(Object.values(project.built.pins?.esp32 || {}).map(Number));
  }

  const worldObjects = (edited?.data.objects || []).filter((o) => o.type === "ultrasonic");
  const worldIds = new Set(worldObjects.map((o) => "world_" + safe(o.id)));
  const extraWorldIds = new Set((edited?.data.objects || []).filter((o) => isExtraSensor(o.type)).map((o) => "world_" + safe(o.id)));
  const memory = draft?.bbPins?.memory || {};
  for (const f of ["avr", "esp32"]) {
    for (const p of project.config.pins) {
      const v = memory[f]?.[p.name];
      if (v !== undefined && v !== null) used[f].add(Number(v));
    }
  }
  if (draft) {
    const walk = (v) => {
      if (!v || typeof v !== "object") return;
      if (v.type === "bb_set_pins" && v.fields && !worldIds.has(v.extraState?.group) && !extraWorldIds.has(v.extraState?.group)) {
        const f = draft.bbPins?.board === "esp32" ? "esp32" : "avr";
        for (const value of Object.values(v.fields)) {
          if (value !== "" && Number.isFinite(Number(value))) used[f].add(Number(value));
        }
      }
      if (["set", "read", "analog", "servo"].includes(v.type) && v.fields?.PIN !== undefined) {
        const f = draft.bbPins?.board === "esp32" ? "esp32" : "avr";
        used[f].add(Number(v.fields.PIN));
      }
      Object.values(v).forEach(walk);
    };
    walk(draft.blocks);
  }

  const savedWorld = draft?.bbWorldPins || {};
  for (const f of ["avr", "esp32"]) {
    for (const [id, pins] of Object.entries(savedWorld)) {
      if (!worldIds.has(id)) continue;
      for (const p of pins?.[f] || []) if (p >= 0) used[f].add(Number(p));
    }
  }

  for (const f of ["avr", "esp32"]) {
    for (const id of extraWorldIds) {
      for (const p of savedWorld[id]?.[f] || []) if (p !== null && p >= 0) used[f].add(Number(p));
    }
  }

  worldObjects.forEach((o, i) => {
    const id = "world_" + safe(o.id);
    const label = worldObjects.length === 1 ? "World distance sensor" : `World distance sensor ${i + 1}`;
    const chosen = { avr: [], esp32: [] };
    for (const f of ["avr", "esp32"]) {
      const previous = savedWorld[id]?.[f];
      for (let k = 0; k < 2; k++) {
        let p = previous?.[k];
        if (p === undefined || p === null || p < 0) {
          p = (f === "esp32" ? ESP : AVR).find((n) => !used[f].has(n));
          if (p === undefined) p = -1;
        }
        chosen[f].push(p);
        if (p >= 0) used[f].add(p);
      }
    }
    const s = make(id, {
      world: true, objectId: o.id, label,
      trig: `bp_${id}_trig`, echo: `bp_${id}_echo`,
    });
    sensors.push(s);
    const pins = ["trig", "echo"].map((name, k) => ({
      name: s[name], label: `${label} ${name === "trig" ? "Trig" : "Echo"}`,
      default: chosen.avr[k] < 0 ? null : chosen.avr[k],
      esp32: chosen.esp32[k] < 0 ? null : chosen.esp32[k],
      part: "ultrasonic", direction: k === 0 ? "output" : "input", kind: "digital",
      signal: k === 0 ? "trigger" : "echo", worldSensor: id,
    }));
    project.config = { ...project.config, pins: [...project.config.pins, ...pins] };
    if (project.built || project.arm) {
      project.pinGroups = [...(project.pinGroups || []), { id, label: label.toLowerCase(), pins, light: false }];
    }
  });

  const definitions = sensors.flatMap(definitionsFor);
  project.pinActions = { ...(project.pinActions || {}) };
  for (const s of sensors) {
    for (const type of [s.distance, s.closer, s.legacy].filter(Boolean)) {
      project.pinActions[type] = [s.trig, s.echo];
    }
  }
  project.ultrasonic = { sensors, definitions, edited, draft };
  definitions.push(...prepareExtraSensors(project, project.ultrasonic, used));
  definitions.push(...prepareElectronics(project, project.ultrasonic));
  return definitions;
}

// Keeps saved blocks readable when a world sensor is no longer in the world.
export function restoreSensorBlocks(data) {
  const missing = (data?.bbSensorBlocks || []).filter((d) => d?.type && !window.Blockly?.Blocks[d.type]);
  if (missing.length && window.Blockly) {
    window.Blockly.defineBlocksWithJsonArray(missing.map((d) => ({
      ...d, message0: d.message0 + " (sensor removed)",
      tooltip: "Add this sensor back to use this block.",
    })));
  }
}

export function createSensors({ project, settings, scene }) {
  const data = project.ultrasonic || { sensors: [], definitions: [], edited: null };
  const sensors = data.sensors;
  const T = window.THREE;
  const boardSelect = document.getElementById("board");
  const host = document.querySelector(".sensor-components");
  let ws = null, pinSystem = null;
  let lastUpdate = 0;

  const robotRoot = () => {
    let root = null;
    scene.scene?.traverse((o) => { if (!root && o.userData.sensorRobot) root = o; });
    return root;
  };

  function locate(s) {
    let found = null;
    scene.scene?.traverse((o) => {
      if (found) return;
      if (s.world) {
        if (o.userData.objectId === s.objectId) found = o;
      } else if (o.userData.mount === s.mount) {
        found = o;
      }
    });
    let model = null;
    found?.traverse((o) => { if (ultrasonicModels.has(o)) model = ultrasonicModels.get(o); });
    if (model) return { model, origin: model.mount.sensorOrigin, holder: found };
    if (found) {
      if (!s.fallback) {
        s.fallback = new T.Object3D();
        found.add(s.fallback);
        if (s.world) s.fallback.position.set(0, 4.8, 1.3);
        else {
          const back = s.mount === "rear-distance";
          s.fallback.position.set(0, 5.8, back ? -9.5 : 9.5);
          if (back) s.fallback.rotation.y = Math.PI;
        }
      }
      return { model: null, origin: s.fallback, holder: found };
    }
    return null;
  }

  const armTable = !!project.arm && !(data.edited && (data.edited.data.objects.length > 0 ||
    data.edited.data.lines.length > 0 || data.edited.data.robots[0].x !== 0 ||
    data.edited.data.robots[0].z !== 0 || data.edited.data.robots[0].rotation !== 0));
  const unitsToCm = armTable ? 1 / 0.14 : 1;

  function syncRobot() {
    const root = robotRoot();
    const r = scene.model.robot;
    if (root && scene.model.seat) scene.model.seat();
    else if (root && r) {
      root.position.x = r.x;
      root.position.z = r.z;
      root.rotation.y = r.heading;
    }
    scene.scene?.updateMatrixWorld(true);
  }

  function targets(s, located) {
    const list = [];
    const root = robotRoot();
    const collect = (object) => object.traverseVisible((o) => {
      if (!o.isMesh || o.material?.visible === false) return;
      if (Array.isArray(o.material) ? o.material.every((m) => m.transparent) : o.material?.transparent) return;
      list.push(o);
    });
    if (!scene.scene) return list;
    if (data.edited && !armTable) {
      scene.scene.traverseVisible((o) => {
        if (!o.userData.objectId || o === located?.holder) return;
        if (!OBJECTS[objectType(o.userData.objectId)]?.solid) return; // Roads, gas and ramps do not echo.
        collect(o);
      });
      if (s.world && root) collect(root);
    } else {
      for (const child of scene.scene.children) {
        if (child === root || child.name === "UltrasonicRange") continue;
        child.traverseVisible((o) => {
          if (!o.isMesh || o.material?.visible === false || o.material?.transparent) return;
          const box = new T.Box3().setFromObject(o);
          const size = box.getSize(new T.Vector3());
          // Floors, road markings and very large scenery are not obstacles.
          if (box.max.y <= 0.2 || size.x > 100 || size.z > 100) return;
          list.push(o);
        });
      }
    }
    return list;
  }
  const objectType = (id) => data.edited?.data.objects.find((o) => o.id === id)?.type;

  function boundary(origin) {
    const o = origin.getWorldPosition(new T.Vector3());
    const q = origin.getWorldQuaternion(new T.Quaternion());
    const d = new T.Vector3(0, 0, 1).applyQuaternion(q);
    let best = Infinity;
    const { width: WIDTH, depth: DEPTH } = sizeOf(data.edited?.data);
    if (Math.abs(d.x) > 1e-6) best = Math.min(best, ((d.x > 0 ? WIDTH / 2 : -WIDTH / 2) - o.x) / d.x);
    if (Math.abs(d.z) > 1e-6) best = Math.min(best, ((d.z > 0 ? DEPTH / 2 : -DEPTH / 2) - o.z) / d.z);
    best = Math.max(0, best);
    return best >= 2 && best <= 400 ? best : -1;
  }

  function read(s) {
    if (s.mode === "test") return s.value;
    if (s.mode === "none") return -1;
    if (!T || !scene.scene) return -1;
    syncRobot();
    const located = locate(s);
    if (!located) return -1;
    let cm = measure(T, located.origin, targets(s, located), unitsToCm);
    if (data.edited && !armTable) {
      const edge = boundary(located.origin);
      if (edge >= 0 && (cm < 0 || edge < cm)) cm = edge;
    }
    return cm < 0 ? -1 : Math.round(cm * 10) / 10;
  }

  function legacy(s) {
    if (s.mode !== "auto") {
      const cm = read(s);
      return cm < 0 ? 200 : Math.round(cm);
    }
    // Preserve the original distance block in the default worlds.
    if (!data.edited) return 200;
    const cm = read(s);
    return cm < 0 ? 200 : Math.round(cm);
  }

  function pins(s) {
    const get = (name) => {
      const current = pinSystem?.pin(name);
      if (current !== null && current !== undefined) return Number(current);
      const p = project.config.pins.find((x) => x.name === name);
      if (!p) return -1;
      if (project.built) {
        const key = project.pinGroups?.flatMap((g) => g.pins).find((x) => x.name === name)?.key;
        const fam = boardSelect.value === "esp32" ? "esp32" : "avr";
        if (key && project.built.pins?.[fam]?.[key] !== undefined) return Number(project.built.pins[fam][key]);
      }
      const v = boardSelect.value === "esp32" ? p.esp32 : p.default;
      return v === null || v === undefined ? -1 : Number(v);
    };
    return { trig: get(s.trig), echo: get(s.echo) };
  }

  function wiringRows(s) {
    const b = boardSelect.value;
    const p = pins(s);
    const name = (v) => v < 0 ? "No free pin" : `Pin ${pinLabel(b, v)}`;
    return [
      ["VCC", b === "esp32" ? "VIN (regulated 5 V)" : "5V"],
      ["Trig", name(p.trig)],
      ["Echo", name(p.echo) + (b === "esp32" ? " through a voltage divider" : "")],
      ["GND", "GND"],
    ];
  }

  function standalone(s) {
    const p = pins(s);
    const b = boardSelect.value;
    return `// HC-SR04: ${s.label}. ${BOARD_NAMES[b] || b}.
${b === "esp32" ? "// Connect Echo through a voltage divider: 1 kΩ from Echo, 2 kΩ to GND.\n" : ""}${distanceFunction("readDistanceCm", p.trig, p.echo)}${closerFunction("isCloser", "readDistanceCm")}void setup() {
  Serial.begin(9600);
  pinMode(${p.trig}, OUTPUT);
  pinMode(${p.echo}, INPUT);
}

void loop() {
  Serial.println(readDistanceCm());
  delay(60);
}
`;
  }

  const ui = new Map();
  function addPanel(s) {
    if (host) {
      const el = document.createElement("details");
      el.className = "ultrasonic-settings";
      el.dataset.sensor = s.id;
      el.innerHTML = `
        <summary>${esc(s.label)} (HC-SR04)</summary>
        <div class="sensor-wiring"></div>
        <p class="sensor-safety"></p>
        <label class="component-test">Simulation
          <select class="sensor-mode">
            <option value="auto">Measure objects in the world</option>
            <option value="test">Use a test distance</option>
            <option value="none">No echo</option>
          </select>
        </label>
        <label class="component-test sensor-value" hidden>Test distance (cm)
          <input type="range" min="2" max="400" value="30">
          <input type="number" min="2" max="400" value="30" aria-label="Test distance in centimetres">
        </label>
        <label class="component-test"><input type="checkbox" class="sensor-range"> Show sensor range</label>
        <p class="sensor-reading" aria-live="polite"></p>
        <details><summary>Arduino example</summary><pre class="sensor-code"></pre></details>`;
      host.append(el);
      const mode = el.querySelector(".sensor-mode");
      const valueBox = el.querySelector(".sensor-value");
      const inputs = [...valueBox.querySelectorAll("input")];
      mode.onchange = () => {
        s.mode = mode.value;
        valueBox.hidden = s.mode !== "test";
        update(true);
      };
      for (const i of inputs) {
        i.oninput = () => {
          const n = Number(i.value);
          if (i.value === "" || !Number.isFinite(n) || n < 2 || n > 400) return;
          s.value = n;
          for (const other of inputs) if (other !== i) other.value = String(n);
          update(true);
        };
        i.onchange = () => {
          const n = Number(i.value);
          s.value = Number.isFinite(n) ? Math.min(400, Math.max(2, n)) : 30;
          inputs.forEach((x) => { x.value = String(s.value); });
          update(true);
        };
      }
      el.querySelector(".sensor-range").onchange = (e) => {
        s.range = e.target.checked;
        if (T && scene.scene) {
          if (!s.view) s.view = createRangeView(T, scene.scene);
          s.view.object.visible = s.range;
        }
        update(true);
      };
      el.addEventListener("toggle", () => update(true));
      ui.set(s.id, el);
      if (project.circuit) {
        // The breadboard has no 3D world, so the sensor uses the distance that the student chooses.
        mode.querySelector('option[value="auto"]').remove();
        mode.value = s.mode;
        valueBox.hidden = s.mode !== "test";
      }
    }
  }
  for (const s of sensors) addPanel(s);

  function render() {
    for (const s of sensors) {
      const el = ui.get(s.id);
      if (!el) continue;
      const b = boardSelect.value;
      const shared = connectionTableHtml(project.connections, s.mount || s.id);
      const wiring = shared || `<table class="arm-table"><thead><tr><th>HC-SR04</th><th>${esc(BOARD_NAMES[b] || b)}</th></tr></thead><tbody>${
        wiringRows(s).map(([a, c]) => `<tr><td>${esc(a)}</td><td>${esc(c)}</td></tr>`).join("")
      }</tbody></table>`;
      const w = el.querySelector(".sensor-wiring");
      if (w.innerHTML !== wiring) w.innerHTML = wiring;
      el.querySelector(".sensor-safety").textContent = b === "esp32"
        ? "Echo sends 5 V. Connect 1 kΩ between Echo and the ESP32 pin, and 2 kΩ between that ESP32 pin and GND. Connect all grounds together."
        : "Power the sensor from 5 V. Connect all grounds together.";
      el.querySelector(".sensor-code").textContent = standalone(s);
    }
  }

  function update(force = false) {
    if (project.circuit) { project.circuit.changed(); return; }
    const now = performance.now();
    if (!force && now - lastUpdate < 150) return;
    lastUpdate = now;
    for (const s of sensors) {
      const el = ui.get(s.id);
      if (!el || (!el.open && !s.range)) continue;
      const cm = read(s);
      const text = cm < 0 ? "Reading: no echo (-1)" : `Reading: ${cm} cm`;
      const out = el.querySelector(".sensor-reading");
      if (out.textContent !== text) out.textContent = text;
      if (s.view) {
        const located = locate(s);
        s.view.update(located?.origin, cm, unitsToCm);
      }
    }
  }
  const originalUpdate = scene.model.update;
  if (sensors.length) {
    scene.model.update = (...args) => {
      const result = originalUpdate?.(...args);
      update();
      return result;
    };
  }

  function find(type) {
    for (const s of sensors) {
      if (type === s.distance) return { s, kind: "distance" };
      if (type === s.closer) return { s, kind: "closer" };
      if (type === s.legacy) return { s, kind: "legacy" };
    }
    return null;
  }

  function conflicts() {
    if (!ws) return [];
    const issues = [];
    for (const b of ws.getAllBlocks(false)) {
      if (!b.isEnabled() || b.getRootBlock().type !== "start") continue;
      const f = find(b.type);
      if (f) {
        const p = pins(f.s);
        if (!project.circuit && (p.trig < 0 || p.echo < 0)) {
          issues.push({ block: b, level: "error", message: `${f.s.label} needs two free pins. Remove another part or choose free pins.` });
        }
      } else if (/^bb_ultra_(distance|closer)_/.test(b.type)) {
        issues.push({ block: b, level: "error", message: "This distance sensor was removed. Add it back or delete this block." });
      }
    }
    return issues;
  }

  // Arduino code mode reads the same simulated distances.
  project.sensorPulse = (pin) => {
    const s = sensors.find((x) => pins(x).echo === Number(pin));
    if (!s) return undefined;
    const cm = read(s);
    return { cm, legacy: s.mode === "auto" ? legacy(s) : cm };
  };

  const extra = createExtraSensors({ project, scene, data, robotRoot, syncRobot, targets, unitsToCm });
  const electronics = createElectronicsUI({ project, scene });

  // Keeps sensors and components equal to the parts on the breadboard: [{ part, mount, no }].
  function setParts(items) {
    const isDistance = (x) => x.part === "ultrasonic";
    const definitions = [];
    for (let i = sensors.length - 1; i >= 0; i--) {
      if (items.some((x) => x.mount === sensors[i].mount)) continue;
      ui.get(sensors[i].id)?.remove();
      ui.delete(sensors[i].id);
      sensors.splice(i, 1);
    }
    for (const item of items.filter(isDistance)) {
      if (sensors.some((s) => s.mount === item.mount)) continue;
      const s = makeUltrasonic(safe(item.mount), {
        mount: item.mount, no: item.no, world: false, label: "Distance sensor" + (item.no > 1 ? ` ${item.no}` : ""),
        trig: settingName(`${item.mount}.trig`), echo: settingName(`${item.mount}.echo`),
      });
      s.mode = "test";
      sensors.push(s);
      for (const type of [s.distance, s.closer]) project.pinActions[type] = [s.trig, s.echo];
      definitions.push(...definitionsFor(s));
      addPanel(s);
    }
    definitions.push(...extra.setParts(items.filter((x) => isExtraSensor(x.part))));
    definitions.push(...electronics.setParts(items.filter((x) => !isDistance(x) && !isExtraSensor(x.part)), data.draft?.bbElectronics));
    if (!definitions.length) return;
    data.definitions.push(...definitions);
    for (const d of definitions) delete window.Blockly.Blocks[d.type]; // A part that comes back gets its own blocks again.
    window.Blockly.defineBlocksWithJsonArray(definitions);
  }

  return {
    sensors, read, extra, electronics, setParts, edited: data.edited,
    panel: (mount) => ui.get(sensors.find((s) => s.mount === mount)?.id) || extra.panel(mount),
    conflicts: () => [...conflicts(), ...extra.conflicts(), ...electronics.conflicts()],
    render: () => { render(); extra.render(); electronics.render(); },
    attach(workspace, system) { ws = workspace; pinSystem = system; render(); extra.attach(workspace, system); electronics.attach(workspace, system); },
    categories(existing) {
      if (electronics.list.length) {
        const base = this.sensorCategories(existing);
        return [...base, { name: "Electronics", colour: 250, blocks: electronics.blocks() }];
      }
      return this.sensorCategories(existing);
    },
    sensorCategories(existing) {
      if (!sensors.length && !extra.sensors.length) return existing;
      const blocks = [];
      for (const s of sensors) {
        if (s.legacy && !project.arm) blocks.push({ kind: "block", type: s.legacy });
        blocks.push({ kind: "block", type: s.distance });
        blocks.push({ kind: "block", type: s.closer, inputs: { N: numberShadow(20) } });
      }
      blocks.push(...extra.blocks());
      const index = existing.findIndex((c) => c.name === "Sensors");
      if (index < 0) return [...existing, { name: "Sensors", colour: 190, blocks }];
      return existing.map((c, i) => i === index ? { ...c, blocks: [...c.blocks, ...blocks] } : c);
    },
    arduino(api) {
      const used = new Map();
      const more = extra.arduino(api);
      const elec = electronics.arduino(api);
      return {
        statement(b) {
          const own = elec.statement(b);
          return own !== undefined ? own : more.statement(b);
        },
        setup: () => [...more.setup(), ...elec.setup()],
        expression(b) {
          const component = elec.expression(b);
          if (component !== undefined) return component;
          const own = more.expression(b);
          if (own !== undefined) return own;
          const f = find(b.type);
          if (!f) {
            if (/^bb_ultra_distance_/.test(b.type)) return "-1";
            if (/^bb_ultra_closer_/.test(b.type)) return "false";
            return undefined;
          }
          const { s, kind } = f;
          const p = pins(s);
          if (p.trig >= 0) api.out.add(p.trig);
          if (p.echo >= 0) api.inp.add(p.echo);
          const entry = used.get(s.id) || { s, p, legacy: false, modern: false, closer: false };
          used.set(s.id, entry);
          if (kind === "legacy") {
            entry.legacy = true;
            return `${s.legacy}()`;
          }
          entry.modern = true;
          if (kind === "distance") return `${s.distance}()`;
          entry.closer = true;
          return `${s.closer}(${api.ex(V(b, "N"))})`;
        },
        header() {
          let code = "";
          for (const e of used.values()) {
            const { s, p } = e;
            if (e.legacy) code += distanceFunction(s.legacy, p.trig, p.echo, true);
            if (e.modern) code += distanceFunction(s.distance, p.trig, p.echo);
            if (e.closer) code += closerFunction(s.closer, s.distance);
          }
          if (code && api.esp32) {
            code = "// HC-SR04: connect each Echo pin to ESP32 through a voltage divider (1 kΩ and 2 kΩ).\n" + code;
          }
          return code + more.header() + elec.header();
        },
      };
    },
    statement(b, ev) { electronics.statement(b, ev); extra.statement(b); },
    reset() { extra.reset(); electronics.reset(); },
    expression(b, ev) {
      const component = electronics.expression(b);
      if (component !== undefined) return component;
      const own = extra.expression(b);
      if (own !== undefined) return own;
      const f = find(b.type);
      if (!f) {
        if (/^bb_ultra_distance_/.test(b.type)) return -1;
        if (/^bb_ultra_closer_/.test(b.type)) return false;
        return undefined;
      }
      if (f.kind === "legacy") return legacy(f.s);
      const cm = read(f.s);
      if (f.kind === "distance") return cm;
      const limit = ev ? Number(ev(V(b, "N"))) : 20;
      return cm < 0 ? false : cm < limit;
    },
    save() {
      const present = ws ? ws.getAllBlocks(false) : [];
      const types = new Set(present.map((b) => b.type));
      const defs = new Map((data.draft?.bbSensorBlocks || []).map((d) => [d.type, d]));
      for (const d of data.definitions) defs.set(d.type, d);
      const saved = [...defs.values()].filter((d) => types.has(d.type));
      const worldPins = { ...(data.draft?.bbWorldPins || {}) };
      for (const s of sensors.filter((x) => x.world)) {
        const meta = pinSystem?.metadata();
        const p = pins(s);
        const f = boardSelect.value === "esp32" ? "esp32" : "avr";
        const previous = worldPins[s.id] || {};
        const other = f === "esp32" ? "avr" : "esp32";
        const otherPins = [s.trig, s.echo].map((name) => {
          const v = meta?.memory?.[other]?.[name];
          return v === null || v === undefined ? -1 : Number(v);
        });
        worldPins[s.id] = { ...previous, [f]: [p.trig, p.echo], [other]: otherPins };
      }
      return electronics.save(extra.save({
        ...(saved.length ? { bbSensorBlocks: saved } : {}),
        ...(Object.keys(worldPins).length ? { bbWorldPins: worldPins } : {}),
      }));
    },
  };
}
