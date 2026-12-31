import { loadBuiltProject } from "../../js/core/built-project.js";
import { loadCatalogParts, newRobot, attach, assignPins, partsList, role, family } from "../../js/core/builder.js";
import { BOARD_PARTS } from "../../js/core/robot.js";
import { loadDraft } from "../../js/core/autosave.js";
import { ELECTRONICS } from "../../parts/electronics-defs.js";
import { SENSOR_DEFS } from "../../parts/sensor-defs.js";
import { mountOf } from "./helpers.js";
import { connectionsFor } from "../../js/core/connections.js";
import { loadWorld } from "../../js/core/packages.js";
import { newWorld, withModels, clone } from "../../js/core/world-editor.js";

// The world of a car project, with the objects that the student has moved or switched.
async function openWorld(lesson, saved) {
  const choices = lesson.worlds?.map((w) => w.id) || [lesson.world];
  const id = choices.includes(saved?.world) ? saved.world : choices[0];
  const template = await loadWorld(id);
  const data = newWorld(template);
  data.objects.forEach((o, i) => { o.id = "w" + i; });
  const original = clone(data);
  for (const o of data.objects) {
    const change = saved?.layout?.[id]?.[o.id];
    if (!change || !Number.isFinite(change.x) || !Number.isFinite(change.z)) continue;
    if (Math.abs(change.x) > data.size[0] / 2 || Math.abs(change.z) > data.size[1] / 2) continue;
    o.x = change.x;
    o.z = change.z;
    delete o.off;
    if (change.off) o.off = true;
  }
  return { ...await withModels({ data, template }), original };
}

export async function loadLesson(id) {
  const { importSite } = await import("../../js/account/content.js");
  const lesson = { controls: [], ...(await importSite(`projects/lessons/${id}.js`)).default };
  const catalog = await loadCatalogParts();
  const parts = { ...catalog };
  const baseId = lesson.car ? "robot-car" : "traffic-light-pole";
  const base = parts[baseId];
  parts[baseId] = {
    ...base,
    mounts: base.mounts.map((m) => {
      const p = lesson.parts.find((x) => mountOf(x) === m.id);
      if (!p || (lesson.world || lesson.worlds) && !/^(env|elec)-/.test(m.id)) return m;
      return { ...m, label: ELECTRONICS[p]?.short || SENSOR_DEFS[p]?.short || parts[p]?.name || m.label };
    }),
  };

  let board = lesson.board || "uno";
  let savedLesson = null;
  try {
    const draft = loadDraft();
    savedLesson = draft?.bbLesson;
    const saved = draft?.bbPins?.board;
    if (BOARD_PARTS[saved]) board = saved;
  } catch (e) { /* A new lesson starts with Arduino Uno. */ }

  let robot = newRobot(parts, baseId, lesson.title, board);
  robot.id = "lesson-" + id;
  const add = (mount, part) => {
    const r = attach(robot, parts, mount, part);
    if (r.error) throw new Error(r.error);
    robot = r.robot;
  };
  if (lesson.car) {
    add("left-motor", "dc-motor");
    add("right-motor", "dc-motor");
    add("driver", "l298n");
    add("battery", "battery-pack");
  }
  for (const p of lesson.parts) {
    if (p === "traffic-light-pole") {
      for (const c of ["red", "yellow", "green"]) add(c, "led");
    } else add(mountOf(p), p);
  }
  for (const [mount, part] of Object.entries(lesson.more || {})) add(mount, part);
  for (const [key, [avr, esp]] of Object.entries(lesson.pins || {})) {
    robot.pins.avr[key] = avr;
    robot.pins.esp32[key] = esp;
  }
  if (lesson.colour) {
    const led = robot.parts.find((p) => p.mount === "elec-led");
    if (led) led.colour = lesson.colour;
  }
  const error = assignPins(robot, parts);
  if (error) throw new Error(error);
  for (const [key, [avr, esp]] of Object.entries(lesson.pins || {})) {
    if (robot.pins.avr[key] !== avr || robot.pins.esp32[key] !== esp)
      throw new Error(`Could not assign the pins for ${key}.`);
  }
  for (const f of ["avr", "esp32"]) {
    const values = Object.values(robot.pins[f]);
    if (new Set(values).size !== values.length) throw new Error("Two parts use the same pin.");
  }

  const edited = lesson.world || lesson.worlds ? await openWorld(lesson, savedLesson) : null;
  const project = await loadBuiltProject(robot.id, { robot, parts, edited });
  if (edited) project.editedWorld = edited;
  project.id = id;
  project.lesson = lesson;
  project.savedLesson = savedLesson;
  project.catalog = parts;
  project.config = {
    ...project.config,
    title: lesson.title, heading: lesson.title,
    image: `assets/images/lessons/${id}.jpg`,
    difficulty: lesson.difficulty, minutes: lesson.minutes, goal: lesson.goal,
    ...(edited ? {} : {
      background: 0xaedcff,
      camera: { position: [20, 40, 80], target: [0, 5, 0], minDistance: 8, maxDistance: 500, far: 1200 },
    }),
  };
  project.blocks.example = lesson.program();

  project.syncLesson = (selected, pinSystem = null) => {
    const r = project.built;
    r.board = selected;
    const b = r.parts.find((x) => role(parts[x.part]) === "board");
    if (b) b.part = BOARD_PARTS[selected] || "board-uno";
    if (pinSystem) {
      const f = family(selected);
      for (const p of project.config.pins) {
        const v = pinSystem.pin(p.name);
        if (v !== null && v !== undefined) r.pins[f][p.key] = Number(v);
      }
    }
  };

  project.lessonParts = () => {
    let list = partsList(project.built, parts);
    if (!lesson.car) {
      const i = list.findIndex((x) => x.name === parts[baseId].name);
      if (i >= 0 && !lesson.parts.includes("traffic-light-pole")) list.splice(i, 1);
    }
    // Resistors, transistors, level shifters and the breadboard come from the connection list.
    list = list.filter((x) => !/resistor/i.test(x.name));
    const addPart = (name, count = 1) => list.push({ name, count });
    const wires = project.connections || [];
    const used = new Map(wires.flatMap((c) => [c.from, c.to]).map((e) => [e.id, e]));
    const counts = new Map();
    for (const e of used.values()) {
      const name = e.part === "resistor" ? `${e.ohms >= 1000 ? `${e.ohms / 1000} k` : `${e.ohms} `}Ω resistor`
        : e.part === "npn" ? "NPN transistor (2N2222)" : e.part === "shifter" ? "Two-way I2C level shifter"
          : e.part === "supply" ? `Separate regulated supply (${e.purpose})` : "";
      if (name) counts.set(name, (counts.get(name) || 0) + 1);
    }
    for (const [name, count] of counts) addPart(name, count);
    const boards = Math.max(0, ...wires.flatMap((c) => [c.from, c.to]).map((e) => e.bb || (e.onBoard || e.rail ? 1 : 0)));
    if (boards) addPart("Breadboard", boards);
    addPart("Jumper wires", "1 set");
    addPart("USB cable");
    for (const extra of lesson.extra || []) addPart(extra);
    return list;
  };

  project.connectionBoard = board;
  project.connections = await connectionsFor(project, board);
  if (window.THREE && !edited) {
    const { prepareScene, buildLessonModel } = await import("./scene.js");
    const k = await prepareScene(project, parts);
    project.lessonScene = k;
    project.model = { build: (context) => buildLessonModel(k, context) };
  }
  return project;
}
