import {
  loadCatalogParts, loadBuilds, saveBuilds, templateRobot, accepts, mountLabel,
  attach, detach, setBoard, assignPins, signals, family, warnings, clone,
  attachSafely, setBoardSafely, pinCount, BOARD_NAMES, role,
} from "../core/builder.js";
import { loadRobot, loadWorld } from "../core/packages.js";
import { POWER_WARNING, ESP32_NOTE } from "../../projects/robot-arm/config.js";
import { CAR_ID } from "../../parts/robot-car/part.js";
import {
  loadWorldTemplates, newWorld, uid, sizeOf, radians, robotHit, pose,
} from "../core/world-editor.js";
import { OBJECTS } from "../../worlds/object-sizes.js";
import { EXTRA_SENSORS } from "../../parts/sensor-defs.js";
import { registry } from "../../parts/registry.js";
import { TRACKS } from "../../worlds/line-tracks/tracks.js";
import { carEnvironments, makeEnvironment, environmentOf, isChanged, environmentImage } from "../core/environments.js";
import { lineDistance } from "../core/lines.js";
import { partImage, objectImage, fillPictures } from "../sim/pictures.js";
import { ART, EMPTY_PROGRAM, esc } from "./flow-art.js";
import { loadThree } from "../core/libs.js";

const SHORT = {
  "arm-turntable": "Base turntable", "arm-upper": "Upper arm", "arm-forearm": "Forearm",
  "arm-wrist": "Wrist", "arm-gripper": "Gripper", "arm-power-light": "Power light",
  "servo-power": "Servo power supply",
  "dc-motor": "Motor pair", "ir-line": "Line sensor", ultrasonic: "Ultrasonic sensor",
  led: "Light", l298n: "Motor driver", "battery-pack": "Battery",
  tcrt5000: "TCRT5000 line sensor", "ir-obstacle": "IR obstacle sensor",
  "rplidar-a1": "RPLIDAR A1", "esp32-cam": "ESP32-CAM camera", "rcwl-0516": "RCWL-0516 radar",
};

const LINES = {
  straight: "Straight line",
  curve: "Curved line",
  oval: "Oval track",
};
const ENV_OBJECTS = [
  ["Objects", ["box", "wall", "cone", "tree", "ball", "road", "finish"]],
  ["For sensors", ["gas-leak", "lamp", "flame", "clap-button", "person"]],
  ["Ramps and hills", ["ramp", "platform", "steep-ramp", "hill"]],
  ["Rooms and streets", ["room-wall", "maze-wall", "building", "sofa", "bed", "cupboard", "kitchen-unit", "plant", "barrel", "tank", "machine",
    "statue", "display-case", "stop-sign", "left-sign", "right-sign", "park-sign"]],
  ["Sensors on a stand", ["ultrasonic", ...EXTRA_SENSORS.filter((id) => registry.includes(id))]],
];

// The parts beside the car, in groups. Any other part goes into the last group.
const DRIVE_PARTS = ["dc-motor", "l298n", "battery-pack"];
const PART_GROUPS = [
  ["Sensors", (p) => p.category === "sensors"],
  ["Lights, sound and screen", (p) => p.category === "outputs"],
  ["Driving parts", (p) => DRIVE_PARTS.includes(p.id)],
  ["More parts", () => true],
];
const CAR_NAME = "My Robot Car";

const rotate = ([x, z], degrees) => {
  const a = radians(degrees);
  return [Math.cos(a) * x + Math.sin(a) * z, -Math.sin(a) * x + Math.cos(a) * z];
};
const angle = ([x, z]) => Math.atan2(x, z) * 180 / Math.PI;
const inside = (points, world) => {
  const { width, depth } = sizeOf(world);
  return points.every(([x, z]) => Math.abs(x) <= width / 2 - 1 && Math.abs(z) <= depth / 2 - 1);
};
// Distance from a point to the outline of an object. It is 0 inside the object.
function objectDistance(o, x, z) {
  const d = OBJECTS[o.type], s = o.scale || 1;
  const [lx, lz] = rotate([x - o.x, z - o.z], -(o.rotation || 0));
  return Math.hypot(Math.max(0, Math.abs(lx) - d.width * s * (o.scaleX || 1) / 2), Math.max(0, Math.abs(lz) - d.depth * s / 2));
}
const safe = (s) => String(s).replace(/[^a-zA-Z0-9_]/g, "_");

function lineShape(type) {
  if (type === "straight") return [[-15, 0], [15, 0]];
  if (type === "curve") {
    return Array.from({ length: 17 }, (_, i) => {
      const t = (i / 16) * Math.PI / 2;
      return [-10 + 20 * Math.sin(t), -10 + 20 * Math.cos(t)];
    });
  }
  return TRACKS.find((t) => t.id === "oval").points();
}

function centre(points) {
  const xs = points.map((p) => p[0]), zs = points.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2];
}

function nearest(line, x, z) {
  const pts = line.closed ? [...line.points, line.points[0]] : line.points;
  let best = { distance: Infinity };
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = dx * dx + dz * dz;
    if (!len) continue;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / len));
    const px = a[0] + t * dx, pz = a[1] + t * dz;
    const distance = Math.hypot(x - px, z - pz);
    if (distance < best.distance) best = { distance, x: px, z: pz, rotation: angle([dx, dz]) };
  }
  return best;
}

export function blankWorld(templates, robot) {
  const world = newWorld(templates.empty, `build:${robot.id}`);
  world.name = "Blank";
  if (robot.base === "traffic-light-pole" || robot.base === "arm-base") world.robots[0] = { id: "start", x: 0, z: 0, rotation: 0 };
  return world;
}

export function storeRobot(robot, parts) {
  const data = loadBuilds(parts);
  const index = data.robots.findIndex((r) => r.id === robot.id);
  if (index >= 0) {
    robot.blockHistory = { ...(data.robots[index].blockHistory || {}), ...(robot.blockHistory || {}) };
    data.robots[index] = clone(robot);
  } else data.robots.push(clone(robot));
  data.current = robot.id;
  return saveBuilds(data);
}

export async function showWizard(pages, params) {
  const parts = await loadCatalogParts();
  const requested = params.get("robot");
  let robot = requested ? loadBuilds(parts).robots.find((r) => r.id === requested) : null;
  // The larger worlds load only when a robot uses them.
  const templates = await loadWorldTemplates([robot?.world?.template, ...Object.values(robot?.environments || {}).map((w) => w?.template)]);
  if (requested && !robot) {
    pages.innerHTML = `<section class="flow"><h1>Robot not found</h1><div class="flow-foot"><a class="flow-btn" href="index.html?page=my-robots">My robots</a></div></section>`;
    return;
  }
  robot = robot ? clone(robot) : null;
  const editing = !!robot && !robot.draft;
  // New robots are cars. Traffic lights and arms saved earlier open in the same editor.
  const isCar = !robot || robot.base === CAR_ID;
  const environments = carEnvironments(templates);
  let step = robot && !(isCar && params.get("step") === "1") ? 2 : 1;
  let environment = null; // The environment chosen in step 1.
  let tab = "robot";
  let selected = null;
  let pending = null; // { part, from? }
  let message = "";
  let fix = null; // A button shown with the message: { label, robot, mount }
  let view = null;
  let viewTurn = 0;
  let undo = [];
  let dragBefore = null;

  if (robot && !robot.world) robot.world = blankWorld(templates, robot);
  if (robot) assignPins(robot, parts);
  if (robot && isCar) environment = environmentOf(robot.world, environments)?.id || null;

  const $ = (s) => pages.querySelector(s);

  function persist() {
    if (!robot) return true;
    const ok = storeRobot(robot, parts);
    const status = $("#wz-saved");
    if (status) status.textContent = ok ? "✓ Saved" : "Could not save";
    if (!ok) message = "Could not save. This browser's storage is full or blocked.";
    return ok;
  }

  function remember() {
    undo.push({ robot: clone(robot), program: localStorage.getItem(`bb2-built-${robot.id}`) });
    if (undo.length > 60) undo.shift();
  }

  function commit(next) {
    remember();
    robot = next;
    message = "";
    persist();
    renderEditor();
  }

  function fail(text, offer = null) {
    message = text;
    fix = offer;
    renderEditor(false);
  }

  function closeView() {
    viewTurn++;
    view?.destroy();
    view = null;
  }
  window.addEventListener("pagehide", closeView, { once: true });

  // The main four-wheel car with its board and driving parts, ready for sensors.
  async function makeCar() {
    const next = templateRobot(parts, await loadRobot("line-follower"), "uno");
    next.parts = next.parts.filter((p) => ["board", "motor", "driver", "power"].includes(role(parts[p.part])));
    assignPins(next, parts);
    const names = new Set(loadBuilds(parts).robots.map((r) => r.name));
    next.name = CAR_NAME;
    for (let n = 2; names.has(next.name); n++) next.name = `${CAR_NAME} ${n}`;
    next.draft = true;
    return next;
  }

  // Puts the car in the chosen environment. Changes made to another environment are kept with the robot.
  function applyEnvironment() {
    const entry = environments.find((e) => e.id === environment);
    if (!entry) return;
    const current = robot.world ? environmentOf(robot.world, environments) : null;
    if (current?.id === entry.id) return;
    const kept = { ...(robot.environments || {}) };
    if (robot.world) {
      remember();
      kept[current?.id || "earlier"] = robot.world;
      if (current && !isChanged(robot.world, current, templates)) delete kept[current.id];
    }
    robot = clone(robot);
    robot.world = kept[entry.id] || makeEnvironment(entry, templates, robot.id);
    robot.world.robot = `build:${robot.id}`;
    delete kept[entry.id];
    if (Object.keys(kept).length) robot.environments = kept;
    else delete robot.environments;
  }

  function steps() {
    if (!isCar) return "";
    return `<ol class="flow-steps">${["Environment", "Assemble the car", "Create"].map((name, i) =>
      `<li class="${step === i + 1 ? "on" : ""}" ${step === i + 1 ? 'aria-current="step"' : ""}><b>${i + 1}</b> ${name}</li>`).join("")}</ol>`;
  }

  function setUrl() {
    if (!robot) return;
    history.replaceState(null, "", `index.html?page=create&robot=${encodeURIComponent(robot.id)}&step=${step}`);
  }

  let opening = false;
  async function go(nextStep) {
    if (nextStep === 2) {
      if (opening || (!environment && !robot)) return;
      opening = true;
      try {
        if (!robot) {
          robot = await makeCar();
          try { localStorage.setItem(`bb2-built-${robot.id}`, JSON.stringify({ ...EMPTY_PROGRAM(), bbCode: { mode: "choose" } })); } catch (e) {}
        }
        const chosen = environments.find((e) => e.id === environment);
        if (chosen) templates[chosen.template] ||= await loadWorld(chosen.template);
        applyEnvironment();
        persist();
      } finally {
        opening = false;
      }
    } else if (robot) {
      environment = environmentOf(robot.world, environments)?.id || null;
    }
    step = nextStep;
    selected = null;
    pending = null;
    setUrl();
    render();
  }

  function back() {
    if (!isCar) location.href = "index.html?page=my-robots";
    else if (step > 1) go(step - 1);
    else location.href = "index.html";
  }

  function render() {
    closeView();
    if (step === 1) return renderEnvironments();
    renderAssembly();
  }

  function renderEnvironments() {
    // Environments this robot already has changes in.
    const changed = new Set(Object.keys(robot?.environments || {}));
    const current = robot ? environmentOf(robot.world, environments) : null;
    if (current && isChanged(robot.world, current, templates)) changed.add(current.id);
    pages.innerHTML = `<section class="flow wz-start">${steps()}
      <h1>Choose an environment</h1>
      <div class="wz-environments">${environments.map((e) => `<button class="flow-card" data-env="${esc(e.id)}">
        <span class="flow-art" data-picture="${esc(e.id)}">${ART[e.track ? "oval" : "blank"]}</span>
        <span>${esc(e.name)}</span>${changed.has(e.id) ? "<small>With your changes</small>" : ""}</button>`).join("")}</div>
      <div class="flow-foot">
        <button class="flow-btn" id="wz-back">← Back</button>
        <button class="flow-btn primary" id="wz-next">Next →</button>
      </div></section>`;
    const cards = pages.querySelectorAll("[data-env]");
    const mark = () => {
      cards.forEach((b) => {
        const on = b.dataset.env === environment;
        b.classList.toggle("selected", on);
        b.setAttribute("aria-pressed", String(on));
      });
      $("#wz-next").disabled = !environment && !robot;
    };
    cards.forEach((b) => { b.onclick = () => { environment = b.dataset.env; mark(); }; });
    $("#wz-back").onclick = back;
    $("#wz-next").onclick = () => go(2);
    fillPictures(pages, environmentImage);
    mark();
  }

  function renderAssembly() {
    pages.innerHTML = `<section class="flow flow-wide ${isCar ? "wz-car" : ""}">${steps()}
      <div class="wz-heading">
        <input id="wz-name" class="flow-name" maxlength="40" aria-label="Robot name" value="${esc(robot.name)}">
        <span id="wz-saved" class="flow-saved">✓ Saved</span>
      </div>
      <div class="wz-build">
        <aside class="wz-palette">
          <div class="flow-switch" role="tablist" aria-label="What to add">
            <button role="tab" data-tab="robot">${isCar ? "Car parts" : "Robot parts"}</button>
            <button role="tab" data-tab="environment">Environment</button>
          </div>
          <div id="wz-parts" class="wz-parts"></div>
        </aside>
        <div class="wz-right">
          <div id="wz-view" class="wz-view" aria-label="3D preview"></div>
          <div id="wz-selection" class="wz-selection"></div>
        </div>
      </div>
      <div class="wz-info">
        <label>Board
          <select id="wz-board" aria-label="Robot board">
            ${robot.parts.some((p) => role(parts[p.part]) === "board") ? "" : `<option value="">Choose a board</option>`}
            ${Object.entries(BOARD_NAMES).map(([id, name]) => `<option value="${id}">${name}</option>`).join("")}
          </select>
        </label>
        <span id="wz-pins">✓ Pins assigned automatically</span>
      ${robot.base === "arm-base" ? `<span class="build-warning">Use a separate 5–6 V servo power supply rated at least 5 A, with shared ground.${robot.board === "esp32" ? " These pins are for the classic ESP32 only, not ESP32-C3." : ""}</span>` : ""}
        ${isCar ? "" : `<button class="flow-small" id="wz-wiring">View wiring</button>`}
      </div>
      <div id="wz-warnings"></div>
      ${isCar ? "" : `<dialog id="wz-dialog" class="flow-dialog"></dialog>`}
      <div class="flow-foot">
        <button class="flow-btn" id="wz-back">← Back</button>
        <button class="flow-btn primary" id="wz-create">${editing ? "Done →" : "Create →"}</button>
      </div>
    </section>`;

    // 3D is needed only on this step.
    const events = {
      select(id) {
        if (tab === "robot" && pending && id) {
          const m = parts[robot.base].mounts.find((x) => x.id === id);
          if (m && targets().includes(id)) return place(id);
        }
        selected = id;
        message = "";
        renderEditor(false);
      },
      place,
      drop(data, id, point, near) {
        const [kind, value] = data.split(":");
        if (kind === "part" && tab === "robot") {
          if (!parts[value]) return;
          pending = { part: value };
          // Snap to the nearest free mounting point for this part.
          const free = targets();
          if (!free.length) {
            pending = null;
            return fail(`All places for ${SHORT[value] || parts[value].name} are full.`);
          }
          place(free.includes(id) ? id : near || free[0]);
        } else if (kind === "env" && tab === "environment") {
          addEnvironment(value, point);
        }
      },
      beginDrag() {
        remember();
        dragBefore = clone(robot);
      },
      drag(id, dx, dz) {
        if (!dragBefore) return;
        const next = clone(dragBefore);
        if (moveEnvironment(next, id, dx, dz, true)) {
          robot = next;
          showView();
        }
      },
      endDrag() {
        dragBefore = null;
        persist();
        renderEditor(false);
      },
    };
    const turn = viewTurn;
    Promise.all([import("../sim/wizard-view.js"), loadThree()]).then(([{ createWizardView }]) => {
      if (turn !== viewTurn) return;
      view = createWizardView($("#wz-view"), parts, templates, events);
      showView();
    }).catch((e) => {
      console.error(e);
      if (turn === viewTurn) $("#wz-view").textContent = "3D could not load. Use the buttons to add and move items.";
    });

    const name = $("#wz-name");
    name.oninput = () => {
      const value = name.value.trim();
      if (!value) return;
      robot.name = value.slice(0, 40);
      persist();
    };
    name.onblur = () => {
      if (!name.value.trim()) name.value = robot.name;
    };
    pages.querySelectorAll("[data-tab]").forEach((b) => {
      b.onclick = () => {
        tab = b.dataset.tab;
        selected = null;
        pending = null;
        message = "";
        renderEditor(false);
      };
    });
    $("#wz-board").onchange = (e) => {
      const result = isCar ? setBoardSafely(robot, parts, e.target.value, { move: !!robot.draft }) : setBoard(robot, parts, e.target.value);
      if (result.error) return fail(result.error);
      commit(result.robot);
    };
    if (!isCar) $("#wz-wiring").onclick = () => {
      const dialog = $("#wz-dialog");
      dialog.innerHTML = `<h2>Wiring</h2>${robot.base === "arm-base" ? `<p class="build-warning">${POWER_WARNING}</p>${robot.board === "esp32" ? `<p>${ESP32_NOTE}</p>` : ""}` : ""}<div class="wire-host"></div><div class="flow-foot"><button class="flow-btn primary">Close</button></div>`;
      dialog.querySelector("button").onclick = () => dialog.close();
      dialog.showModal();
      Promise.all([import("../core/connections.js"), import("./wiring-screen.js")]).then(async ([{ connectionsFor }, { mountWiringScreen }]) => {
        const list = await connectionsFor({ id: "built", built: robot, catalog: parts, config: { pins: [] } }, robot.board);
        mountWiringScreen(dialog.querySelector(".wire-host"), () => ({ board: robot.board, list, title: robot.name }));
      });
    };
    $("#wz-back").onclick = back;
    $("#wz-create").onclick = () => {
      delete robot.draft;
      if (!persist()) { renderEditor(false); return; }
      location.href = `index.html?build=${encodeURIComponent(robot.id)}`;
    };

    $("#wz-parts").addEventListener("click", (e) => {
      const minus = e.target.closest("[data-minus]");
      if (minus) {
        const last = robot.parts.filter((p) => p.part === minus.dataset.minus).at(-1);
        if (!last) return;
        selected = null;
        pending = null;
        return commit(detach(robot, parts, last.mount));
      }
      const p = e.target.closest("[data-part]");
      if (p) {
        const part = parts[p.dataset.part];
        if (pending?.part === part.id && !pending.from) {
          pending = null;
          message = "";
          return renderEditor(false);
        }
        pending = { part: part.id };
        selected = null;
        message = "";
        const free = targets();
        if (!free.length) {
          pending = null;
          if (!isCar) return fail(`All places for ${SHORT[part.id] || part.name} are full.`);
          // It is already on the car, so show where.
          selected = robot.parts.find((a) => a.part === part.id)?.mount || null;
          return renderEditor(false);
        }
        // A part with one free place goes straight onto the car.
        if (isCar && (free.length === 1 || carAttach(robot, parts, free[0], part.id).error)) return place(free[0]);
        return renderEditor(false);
      }
      const env = e.target.closest("[data-env-item]");
      if (env) addEnvironment(env.dataset.envItem);
    });
    $("#wz-parts").addEventListener("dragstart", (e) => {
      const p = e.target.closest("[data-part]");
      const env = e.target.closest("[data-env-item]");
      if (p) {
        e.dataTransfer.setData("text/plain", `part:${p.dataset.part}`);
        // Show the free mounting points while dragging.
        pending = { part: p.dataset.part };
        message = "";
        showView();
      }
      if (env) e.dataTransfer.setData("text/plain", `env:${env.dataset.envItem}`);
    });
    $("#wz-parts").addEventListener("dragend", () => {
      if (tab !== "robot" || !pending) return;
      pending = null;
      renderEditor(false);
    });
    $("#wz-selection").addEventListener("click", onSelection);
    $("#wz-selection").addEventListener("change", (e) => {
      if (e.target.id === "wz-colour") {
        const next = clone(robot);
        const item = next.parts.find((p) => p.mount === selected);
        if (item) { item.colour = e.target.value; commit(next); }
      }
      if (e.target.id === "wz-select-item") {
        const value = e.target.value;
        selected = value || null;
        pending = null;
        message = "";
        renderEditor(false);
      }
    });
    renderEditor();
  }

  function targets() {
    if (!pending || !robot) return [];
    const part = parts[pending.part];
    return parts[robot.base].mounts
      .filter((m) => accepts(m, part) && !robot.parts.some((p) => p.mount === m.id))
      .map((m) => m.id);
  }

  function migrateProgram(from, to, part) {
    const key = `bb2-built-${robot.id}`;
    let program;
    try { program = JSON.parse(localStorage.getItem(key)); } catch (e) { return; }
    if (!program) return;
    const mapping = new Map();
    mapping.set(`built_distance_${safe(from)}`, `built_distance_${safe(to)}`);
    mapping.set(`bb_ultra_distance_${safe(from)}`, `bb_ultra_distance_${safe(to)}`);
    mapping.set(`bb_ultra_closer_${safe(from)}`, `bb_ultra_closer_${safe(to)}`);
    const pinNames = (part.builder?.signals || (part.pins || []).map((p) => ({ pin: p.name }))).map((s) => s.pin);
    for (const pin of pinNames) {
      for (const kind of ["out", "in"]) {
        mapping.set(`built_${kind}_${safe(from)}_${safe(pin)}`, `built_${kind}_${safe(to)}_${safe(pin)}`);
      }
    }
    const fromId = safe(from), toId = safe(to);
    const walk = (v) => {
      if (!v || typeof v !== "object") return;
      if (typeof v.type === "string" && mapping.has(v.type)) v.type = mapping.get(v.type);
      if (v.type === "bb_set_pins" && v.extraState?.group === fromId) v.extraState.group = toId;
      if (["bb_light", "bb_light_toggle", "bb_light_brightness"].includes(v.type) && v.fields?.L === fromId) {
        v.fields.L = toId;
      }
      Object.values(v).forEach(walk);
    };
    if (program.bbPins) {
      program.bbPins.known = (program.bbPins.known || []).map((id) => id === fromId ? toId : id);
      for (const fam of ["avr", "esp32"]) {
        const memory = program.bbPins.memory?.[fam];
        if (!memory) continue;
        for (const key of Object.keys(memory)) {
          const prefix = `bp_${fromId}_`;
          if (key.startsWith(prefix)) {
            memory[`bp_${toId}_${key.slice(prefix.length)}`] = memory[key];
            delete memory[key];
          }
        }
      }
    }
    walk(program);
    try { localStorage.setItem(key, JSON.stringify(program)); } catch (e) {}
  }

  function place(mountId) {
    if (!pending) return;
    const part = parts[pending.part];
    if (!targets().includes(mountId)) return fail("Choose an empty yellow point.");
    if (pending.from) {
      const from = pending.from;
      const next = clone(robot);
      const item = next.parts.find((p) => p.mount === from);
      if (!item) return;
      item.mount = mountId;
      for (const fam of ["avr", "esp32"]) {
        const pins = next.pins[fam] || {};
        for (const key of Object.keys(pins)) if (key.startsWith(mountId + ".")) delete pins[key];
        for (const key of Object.keys(pins)) {
          if (key.startsWith(from + ".")) {
            pins[mountId + key.slice(from.length)] = pins[key];
            delete pins[key];
          }
        }
        next.pins[fam] = pins;
      }
      const error = assignPins(next, parts);
      if (error) return fail(error);
      remember();
      migrateProgram(from, mountId, part);
      robot = next;
      pending = null;
      selected = mountId;
      message = "";
      persist();
      renderEditor();
      return;
    }
    const result = (isCar ? carAttach : attach)(robot, parts, mountId, part.id);
    if (result.error) {
      if (isCar) pending = null;
      return fail(result.error, isCar && result.reason ? esp32Offer(mountId, part.id) : null);
    }
    pending = null;
    selected = mountId;
    commit(result.robot);
  }

  // Offers ESP32 when that board could run the part as well as everything already on the car.
  function esp32Offer(mountId, partId) {
    if (robot.board === "esp32") return null;
    const switched = setBoardSafely(robot, parts, "esp32", { move: !!robot.draft });
    const result = switched.error ? switched : carAttach(switched.robot, parts, mountId, partId);
    return result.error ? null : { label: "Switch to ESP32 and add it", robot: result.robot, mount: mountId };
  }

  // Pins may move only while the car is being made. A finished car may already be wired and programmed.
  function carAttach(r, _, mountId, partId) {
    return attachSafely(r, parts, mountId, partId, { move: !!r.draft });
  }

  function findItem(r, id) {
    if (id === "start") return r.world.robots[0];
    return r.world.objects.find((o) => o.id === id) || r.world.lines.find((l) => l.id === id) || null;
  }

  function objectPosition(o, x, z, world) {
    const d = OBJECTS[o.type], { width, depth } = sizeOf(world);
    const a = radians(o.rotation || 0), w = d.width * (o.scale || 1) * (o.scaleX || 1), l = d.depth * (o.scale || 1);
    const hx = (Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * l) / 2;
    const hz = (Math.abs(Math.sin(a)) * w + Math.abs(Math.cos(a)) * l) / 2;
    const fit = (v, room) => Math.max(-Math.max(0, room), Math.min(Math.max(0, room), v));
    return { x: fit(x, width / 2 - hx), z: fit(z, depth / 2 - hz) };
  }

  function moveEnvironment(r, id, dx, dz, snap = false) {
    const item = findItem(r, id);
    if (!item) return false;
    const { width, depth } = sizeOf(r.world);
    if (item.points) {
      const xs = item.points.map((p) => p[0]), zs = item.points.map((p) => p[1]);
      const fit = (delta, min, max, half) => Math.max(-half + 1 - min, Math.min(half - 1 - max, delta));
      let mx = fit(dx, Math.min(...xs), Math.max(...xs), width / 2);
      let mz = fit(dz, Math.min(...zs), Math.max(...zs), depth / 2);
      if (snap && !item.closed) {
        let best = 3, correction = null;
        const ends = [item.points[0], item.points[item.points.length - 1]];
        for (const other of r.world.lines) {
          if (other.id === item.id || other.closed) continue;
          for (const end of ends) for (const target of [other.points[0], other.points[other.points.length - 1]]) {
            const ox = target[0] - (end[0] + mx), oz = target[1] - (end[1] + mz);
            const d = Math.hypot(ox, oz);
            if (d < best) { best = d; correction = [ox, oz]; }
          }
        }
        if (correction) {
          const candidate = item.points.map(([x, z]) => [x + mx + correction[0], z + mz + correction[1]]);
          if (inside(candidate, r.world)) { mx += correction[0]; mz += correction[1]; }
        }
      }
      item.points = item.points.map(([x, z]) => [x + mx, z + mz]);
      return true;
    }
    if (id === "start") {
      const x = item.x + dx, z = item.z + dz;
      const mobile = !!parts[r.base].drive;
      if (mobile) {
        if (robotHit(r.world, { x, z, heading: radians(item.rotation) })) return false;
      } else if (Math.abs(x) > width / 2 - 3 || Math.abs(z) > depth / 2 - 3) return false;
      item.x = x;
      item.z = z;
      return true;
    }
    Object.assign(item, objectPosition(item, item.x + dx, item.z + dz, r.world));
    return true;
  }

  function alignToLine(r, line, atStart = false) {
    const p = r.world.robots[0];
    let n;
    if (atStart) {
      const a = line.points[0], b = line.points[1];
      n = { x: a[0], z: a[1], rotation: angle([b[0] - a[0], b[1] - a[1]]) };
    } else {
      n = nearest(line, p.x, p.z);
    }
    // Put the sensors, which are ahead of the robot centre, on the line.
    const mobile = !!parts[r.base].drive;
    if (!mobile) return false;
    const forward = parts[r.base].drive.sensorForward || 0;
    const h = radians(n.rotation);
    const candidate = {
      id: "start",
      x: n.x - Math.sin(h) * forward,
      z: n.z - Math.cos(h) * forward,
      rotation: (n.rotation + 360) % 360,
    };
    if (robotHit(r.world, { x: candidate.x, z: candidate.z, heading: h })) return false;
    r.world.robots[0] = candidate;
    return true;
  }

  function addEnvironment(type, point = null) {
    const next = clone(robot);
    const w = next.world;
    const mobile = !!parts[next.base].drive;

    if (LINES[type]) {
      if (w.lines.length >= 50) return fail("This environment has enough lines.");
      const shape = lineShape(type);
      let points = null;
      const closed = type === "oval";
      const p = w.robots[0];

      if (point) {
        const c = centre(shape);
        const candidate = shape.map(([x, z]) => [x - c[0] + point.x, z - c[1] + point.z]);
        if (inside(candidate, w)) points = candidate;
      }

      if (!points && closed) {
        if (inside(shape, w)) points = shape.map((p) => [...p]);
      }

      if (!points && !closed && !w.lines.length && mobile) {
        // Lay the first line under the car's sensors.
        const start = shape[0], second = shape[1];
        const turn = p.rotation - angle([second[0] - start[0], second[1] - start[1]]);
        const h = radians(p.rotation);
        const candidate = shape.map((q) => {
          const [x, z] = rotate([q[0] - start[0], q[1] - start[1]], turn);
          return [p.x + Math.sin(h) * 2 + x, p.z + Math.cos(h) * 2 + z];
        });
        if (inside(candidate, w)) points = candidate;
      }

      if (!points && !closed && w.lines.length) {
        const selectedLine = w.lines.find((l) => l.id === selected && !l.closed);
        const previous = selectedLine || [...w.lines].reverse().find((l) => !l.closed);
        if (previous) {
          const end = previous.points[previous.points.length - 1];
          const before = previous.points[previous.points.length - 2];
          const start = shape[0], second = shape[1];
          const turn = angle([end[0] - before[0], end[1] - before[1]]) - angle([second[0] - start[0], second[1] - start[1]]);
          const candidate = shape.map((q) => {
            const [x, z] = rotate([q[0] - start[0], q[1] - start[1]], turn);
            return [end[0] + x, end[1] + z];
          });
          if (inside(candidate, w)) points = candidate;
        }
      }

      if (!points) {
        const c = centre(shape);
        const spots = [[0, -20], [20, 20], [-20, 20], [30, -20], [0, 0], [-30, -20]];
        for (const [sx, sz] of spots) {
          const candidate = shape.map(([x, z]) => [x - c[0] + sx, z - c[1] + sz]);
          if (inside(candidate, w)) { points = candidate; break; }
        }
      }
      if (!points) return fail("There is no room for this line.");
      const line = { id: uid("l"), points, closed };
      const first = !w.lines.length;
      w.lines.push(line);
      if (closed && first && mobile && !point) {
        const track = line;
        // Start on the bottom straight of the oval, facing right.
        const bottom = track.points.reduce((best, q) => q[1] > best[1] ? q : best, track.points[0]);
        const n = nearest(track, 0, bottom[1]);
        const h = radians(n.rotation);
        const candidate = { id: "start", x: n.x, z: n.z, rotation: (n.rotation + 360) % 360 };
        if (!robotHit(w, { x: candidate.x, z: candidate.z, heading: h })) w.robots[0] = candidate;
      }
      selected = line.id;
      pending = null;
      return commit(next);
    }

    if (!OBJECTS[type]) return;
    if (w.objects.length >= 200) return fail("This environment has enough objects.");
    const object = { id: uid(), type, x: 0, z: 0, rotation: 0, scale: 1 };
    const candidates = [];
    if (point) candidates.push([point.x, point.z]);
    const { width, depth } = sizeOf(w);
    for (let z = 12 - depth / 2; z <= depth / 2 - 12; z += 14) for (let x = 12 - width / 2; x <= width / 2 - 12; x += 16) candidates.push([x, z]);
    if (!point) {
      // Prefer the area in front of the robot, leaving some space.
      const p = w.robots[0], h = radians(p.rotation);
      const tx = mobile ? p.x + Math.sin(h) * 35 : 25;
      const tz = mobile ? p.z + Math.cos(h) * 35 : -20;
      candidates.sort((a, b) => Math.hypot(a[0] - tx, a[1] - tz) - Math.hypot(b[0] - tx, b[1] - tz));
    }
    const d = OBJECTS[type];
    const canPlace = ([x, z], avoidLines) => {
      const pos = objectPosition(object, x, z, w);
      object.x = pos.x; object.z = pos.z;
      if (mobile && d.solid && robotHit({ ...w, objects: [object] }, pose(w))) return false;
      if (!mobile && d.solid && Math.hypot(object.x - w.robots[0].x, object.z - w.robots[0].z) < 12) return false;
      if (point) return true;
      if (avoidLines && d.solid && w.lines.some((l) => lineDistance(l, object.x, object.z) < Math.max(d.width, d.depth) / 2 + 3)) return false;
      return !w.objects.some((o) => objectDistance(o, object.x, object.z) < Math.max(d.width, d.depth) / 2);
    };
    const free = candidates.find((c) => canPlace(c, true)) || candidates.find((c) => canPlace(c, false));
    if (!free) return fail("There is no free space here. Move another item first.");
    selected = object.id;
    pending = null;
    w.objects.push(object);
    commit(next);
  }

  function itemName(id) {
    if (id === "start") return robot.name;
    const o = robot.world.objects.find((x) => x.id === id);
    if (o) return OBJECTS[o.type]?.name || "Object";
    const i = robot.world.lines.findIndex((l) => l.id === id);
    if (i >= 0) return robot.world.lines[i].closed ? `Track ${i + 1}` : `Line ${i + 1}`;
    return "";
  }

  function onSelection(e) {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.place) return place(b.dataset.place);
    const action = b.dataset.action;
    if (action === "fix" && fix) {
      selected = fix.mount;
      return commit(fix.robot);
    }
    if (action === "cancel") {
      pending = null; message = "";
      return renderEditor(false);
    }
    if (action === "undo") {
      const previous = undo.pop();
      if (!previous) return;
      const name = robot.name;
      robot = previous.robot;
      robot.name = name;
      try {
        if (previous.program !== null) localStorage.setItem(`bb2-built-${robot.id}`, previous.program);
      } catch (e) {}
      selected = null; pending = null; message = "";
      persist();
      return renderEditor();
    }
    if (tab === "robot") {
      const item = robot.parts.find((p) => p.mount === selected);
      if (!item) return;
      if (action === "remove") {
        const next = detach(robot, parts, selected);
        selected = null;
        return commit(next);
      }
      if (action === "move") {
        pending = { part: item.part, from: item.mount };
        if (!targets().length) {
          pending = null;
          return fail("There is no other empty place for this part.");
        }
        return renderEditor(false);
      }
      return;
    }

    const item = findItem(robot, selected);
    if (!item) return;
    const next = clone(robot);
    if (action === "remove" && selected !== "start") {
      next.world.objects = next.world.objects.filter((o) => o.id !== selected);
      next.world.lines = next.world.lines.filter((l) => l.id !== selected);
      selected = null;
      return commit(next);
    }
    const moves = { left: [-5, 0], right: [5, 0], up: [0, -5], down: [0, 5] };
    if (moves[action]) {
      if (!moveEnvironment(next, selected, ...moves[action])) return fail("The robot cannot move there.");
      return commit(next);
    }
    if (action === "rotate") {
      const target = findItem(next, selected);
      if (target.points) {
        const c = centre(target.points);
        const points = target.points.map(([x, z]) => {
          const [rx, rz] = rotate([x - c[0], z - c[1]], 90);
          return [c[0] + rx, c[1] + rz];
        });
        target.points = points;
        // Shift back inside if the rotated line crosses an edge.
        moveEnvironment(next, selected, 0, 0);
        if (!inside(target.points, next.world)) return fail("There is no room to turn this line.");
      } else if (selected === "start") {
        target.rotation = (target.rotation + 45) % 360;
        if (parts[next.base].drive && robotHit(next.world, pose(next.world))) return fail("There is no room to turn the robot.");
      } else {
        target.rotation = (target.rotation + 45) % 360;
        Object.assign(target, objectPosition(target, target.x, target.z, next.world));
      }
      return commit(next);
    }
    if (action === "align") {
      const line = next.world.lines.find((l) => l.id === selected);
      if (!line) return;
      if (!alignToLine(next, line, !line.closed)) return fail("There is no room for the car on this line.");
      return commit(next);
    }
  }

  // What the car still needs. The programming page has the notes for building a real one.
  function carNotes() {
    const has = (r) => robot.parts.some((p) => role(parts[p.part]) === r);
    const missing = [
      ["board", "Choose a board above. The board runs your program."],
      ["motor", "Add motors so the car can move."],
      ["driver", "Add a motor driver so the board can control the motors."],
      ["power", "Add a battery so the motors can turn."],
    ].filter(([r]) => !has(r)).map(([, text]) => text);
    return [...missing, ...warnings(robot, parts).filter((w) => /learning tool only|mains electricity/i.test(w))];
  }

  function showView() {
    view?.show(robot, { mode: tab, selected, targets: tab === "robot" ? targets() : [] });
  }

  function renderEditor() {
    if (step !== 2 || !$("#wz-parts")) return;
    const base = parts[robot.base];
    pages.querySelectorAll("[data-tab]").forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", String(on));
    });

    const palette = $("#wz-parts");
    if (tab === "robot") {
      const order = Object.keys(SHORT);
      const list = Object.values(parts)
        .filter((p) => role(p) !== "board" && p.id !== base.id && base.mounts.some((m) => accepts(m, p)))
        // The arm's own light belongs to the arm. A car that already has one keeps it.
        .filter((p) => !isCar || role(p) !== "arm-light" || robot.parts.some((a) => a.part === p.id))
        .sort((a, b) => (order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99));
      const card = (p) => {
        const count = robot.parts.filter((a) => a.part === p.id).length;
        const places = base.mounts.filter((m) => accepts(m, p));
        const name = SHORT[p.id] || p.name;
        const free = places.find((m) => !robot.parts.some((a) => a.mount === m.id));
        const reason = isCar && free ? carAttach(robot, parts, free.id, p.id).reason : "";
        const note = reason ? `<small class="wz-blocked">${reason === "board" ? "Needs ESP32" : "Not enough pins"}</small>`
          : isCar && places.length === 1 ? `<small>${count ? "✓ On the car" : "Add"}</small>`
          : `<small>${count} / ${places.length}</small>`;
        const button = `<button class="wz-part ${pending?.part === p.id && !pending.from ? "selected" : ""} ${isCar && count ? "added" : ""}" draggable="true"
          data-part="${esc(p.id)}" aria-pressed="${pending?.part === p.id}">
          <span class="wz-picture" data-picture="part:${esc(p.id)}"></span>
          <span>${esc(name)}</span>${note}
        </button>`;
        if (!isCar) return button;
        return `<div class="wz-item">${button}${count ? `<button class="wz-minus" data-minus="${esc(p.id)}" aria-label="Remove ${esc(name)}" title="Remove ${esc(name)}">−</button>` : ""}</div>`;
      };
      if (isCar) {
        const left = new Set(list);
        palette.innerHTML = PART_GROUPS.map(([title, test]) => {
          const group = [...left].filter(test);
          group.forEach((p) => left.delete(p));
          return group.length ? `<h2>${title}</h2>${group.map(card).join("")}` : "";
        }).join("");
      } else palette.innerHTML = list.map(card).join("");
    } else {
      palette.innerHTML = [
        ...Object.entries(LINES).map(([id, name]) => `<button class="wz-part" draggable="true" data-env-item="${id}">
          <span class="wz-picture">${ART[id]}</span><span>${name}</span></button>`),
        ...ENV_OBJECTS.map(([title, ids]) => `<h2>${title}</h2>` + ids.map((id) => `<button class="wz-part" draggable="true" data-env-item="${id}">
          <span class="wz-picture" data-picture="object:${id}"></span><span>${esc(OBJECTS[id].name)}</span></button>`).join("")),
      ].join("");
    }
    fillPictures(palette, (key) => {
      const [kind, id] = key.split(":");
      return kind === "part" ? partImage(robot.base, id) : objectImage(id);
    });

    let html = "";
    if (!message) fix = null;
    if (message) html += `<div class="wz-message" role="alert">${esc(message)}${fix ? ` <button class="flow-small yellow" data-action="fix">${esc(fix.label)}</button>` : ""}</div>`;
    const undoButton = `<button class="flow-small" data-action="undo" ${undo.length ? "" : "disabled"}>↶ Undo</button>`;

    if (tab === "robot") {
      const item = robot.parts.find((p) => p.mount === selected);
      if (pending) {
        html += `<div class="wz-row"><b>${pending.from ? "Move to" : "Place"} ${esc(SHORT[pending.part] || parts[pending.part].name)}: choose a yellow point</b>
          <button class="flow-small" data-action="cancel">Cancel</button></div>
          <div class="wz-row">${targets().map((id) => `<button class="flow-small yellow" data-place="${esc(id)}">${esc(mountLabel(base.mounts.find((m) => m.id === id)))}</button>`).join("")}</div>`;
      } else if (item) {
        const part = parts[item.part];
        const mount = base.mounts.find((m) => m.id === item.mount);
        const pins = signals(robot, parts).filter((s) => s.mount === item.mount)
          .map((s) => robot.pins[family(robot.board)][s.key])
          .filter((n) => n !== null && n !== undefined)
          .map((n) => robot.board !== "esp32" && n >= 14 ? `A${n - 14}` : n);
        html += `<div class="wz-row"><b>${esc(mountLabel(mount))}</b>
          ${pins.length ? `<span class="flow-muted">${pins.length > 1 ? "Pins" : "Pin"} ${pins.join(", ")}</span>` : ""}
          ${part.colours ? `<select id="wz-colour" aria-label="Light colour">${Object.keys(part.colours).map((c) => `<option ${c === item.colour ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>` : ""}
          ${role(part) !== "board" ? `<button class="flow-small" data-action="move">Move</button>` : ""}
          ${isCar && role(part) === "board" ? "" : `<button class="flow-small danger" data-action="remove">Remove</button>`}</div>`;
      } else {
        html += `<div class="wz-row"><span class="flow-muted">${isCar
          ? "Click a part or drag it onto the car. Line follower: add two line sensors. Obstacle avoider: add an ultrasonic sensor at the front."
          : "Choose a part to add, or select a part on your robot."}</span></div>`;
      }
      html += `<div class="wz-row wz-bottom">
        <select id="wz-select-item" aria-label="Select a part on the robot">
          <option value="">Select a part…</option>
          ${robot.parts.map((a) => `<option value="${esc(a.mount)}" ${selected === a.mount ? "selected" : ""}>${esc(mountLabel(base.mounts.find((m) => m.id === a.mount)))}</option>`).join("")}
        </select>${undoButton}</div>`;
    } else {
      const item = selected ? findItem(robot, selected) : null;
      if (item) {
        html += `<div class="wz-row"><b>${esc(itemName(selected))}</b>
          <div class="wz-arrows" aria-label="Move selected item">
            <button class="flow-small" data-action="left" aria-label="Move left">←</button>
            <button class="flow-small" data-action="up" aria-label="Move up">↑</button>
            <button class="flow-small" data-action="down" aria-label="Move down">↓</button>
            <button class="flow-small" data-action="right" aria-label="Move right">→</button>
          </div>
          <button class="flow-small" data-action="rotate">↻ Turn</button>
          ${item.points && base.drive ? `<button class="flow-small" data-action="align">Put car here</button>` : ""}
          ${selected !== "start" ? `<button class="flow-small danger" data-action="remove">Delete</button>` : ""}
        </div>`;
      } else {
        html += `<div class="wz-row"><span class="flow-muted">Add an item. Drag items to move them.</span></div>`;
      }
      const ids = ["start", ...robot.world.lines.map((l) => l.id), ...robot.world.objects.map((o) => o.id)];
      html += `<div class="wz-row wz-bottom">
        <select id="wz-select-item" aria-label="Select an item in the environment">
          <option value="">Select an item…</option>
          ${ids.map((id) => `<option value="${esc(id)}" ${selected === id ? "selected" : ""}>${esc(itemName(id))}</option>`).join("")}
        </select>${undoButton}</div>`;
    }
    $("#wz-selection").innerHTML = html;
    const hasBoard = robot.parts.some((p) => role(parts[p.part]) === "board");
    $("#wz-board").querySelector('option[value=""]')?.toggleAttribute("hidden", hasBoard);
    $("#wz-board").value = hasBoard || !$("#wz-board").querySelector('option[value=""]') ? robot.board : "";
    if (isCar) {
      const { used, total } = pinCount(robot, parts);
      $("#wz-pins").textContent = `✓ Pins assigned automatically: ${used} of ${total} used`;
    }
    const notes = isCar ? carNotes() : warnings(robot, parts);
    $("#wz-warnings").innerHTML = notes.length
      ? `<ul class="wz-warnings">${notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : "";
    showView();
  }

  render();
}
