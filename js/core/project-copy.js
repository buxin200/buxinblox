import { loadCatalogParts, templateRobot, assignPins, family, signals, availablePins, clone, settingName } from "./builder.js";
import { loadRobot } from "./packages.js";
import { loadWorldTemplates, newWorld, presetLine, requestedWorld } from "./world-editor.js";
import { storeRobot } from "../ui/wizard.js";

// Makes an editable robot from a ready-made project. The original project stays as it was.
export async function copyProjectToRobot(id, program, board, settings) {
  const [parts, templates, source] = await Promise.all([
    loadCatalogParts(), loadWorldTemplates(), loadRobot(id),
  ]);
  const robot = templateRobot(parts, source, board);
  robot.name = id === "robot-arm" ? "My Robot Arm" : id === "traffic-light" ? "My Traffic Light" : "My Line Follower";

  const edited = await requestedWorld();
  let world;
  if (edited) world = clone(edited.data);
  else {
    const template = templates[id === "robot-arm" ? "arm-table" : id === "traffic-light" ? "road" : "line-tracks"];
    world = newWorld(template, `build:${robot.id}`);
    if (id === "traffic-light") {
      world.robots[0] = { id: "start", ...(template.editor.stationaryStart || template.editor.start) };
    } else {
      const track = document.querySelector('select[aria-label="Track"]')?.value;
      if (track && track !== "edited") {
        const p = presetLine(track);
        world.lines = [p.line];
        world.robots = [p.start];
      }
    }
  }
  world.robot = `build:${robot.id}`;
  robot.world = world;

  const map = {
    red: "red.in", yellow: "yellow.in", green: "green.in",
    ena: "driver.ena", in1: "driver.in1", in2: "driver.in2",
    enb: "driver.enb", in3: "driver.in3", in4: "driver.in4",
    left: "left-sensor.out", right: "right-sensor.out",
  };
  if (settings) {
    const fam = family(board);
    const pins = {};
    const available = availablePins(robot, parts);
    let valid = true;
    for (const s of signals(robot, parts)) {
      const original = id === "robot-arm" ? settingName(s.key) : Object.keys(map).find((k) => map[k] === s.key);
      if (!original || !document.getElementById(original)) { valid = false; break; }
      const pin = settings.pin(original);
      const fits = available.find((p) => p.pin === pin && (s.kind !== "pwm" || p.pwm));
      if (!fits || Object.values(pins).includes(pin)) { valid = false; break; }
      pins[s.key] = pin;
    }
    if (valid) robot.pins[fam] = pins;
    assignPins(robot, parts);
  }

  const copy = clone(program);
  const walk = (v) => {
    if (!v || typeof v !== "object") return;
    if (typeof v.type === "string") {
      if (v.type === "light") {
        const colour = v.fields?.C || "red";
        v.type = `built_out_${colour}_in`;
        if (v.fields) delete v.fields.C;
      } else if (v.type === "lf_sensor") {
        const side = v.fields?.SIDE || "left";
        v.type = `built_in_${side}_sensor_out`;
        if (v.fields) delete v.fields.SIDE;
      } else if (["lf_forward", "lf_backward", "lf_left", "lf_right", "lf_stop"].includes(v.type)) {
        v.type = "built_move_" + v.type.slice(3);
      } else if (v.type === "lf_speed") {
        v.type = "built_speed";
      }
    }
    if (v.type === "bb_set_pins" && v.extraState) {
      const g = v.extraState.group;
      if (id === "line-follower") {
        const groups = { left: "left_sensor", right: "right_sensor" };
        v.extraState.group = groups[g] || g;
      }
    } else if (["bb_light", "bb_light_toggle", "bb_light_brightness"].includes(v.type)) {
      // Traffic light colours use the same ids in the copied robot.
    }
    Object.values(v).forEach(walk);
  };
  walk(copy);
  if (copy.bbPins) {
    const rename = (g) => id === "line-follower" ? ({ left: "left_sensor", right: "right_sensor" }[g] || g) : g;
    copy.bbPins = {
      version: 1,
      board,
      known: (copy.bbPins.known || []).map(rename),
    };
  }

  if (!storeRobot(robot, parts)) throw new Error("Could not save this robot in the browser.");
  try {
    localStorage.setItem(`bb2-built-${robot.id}`, JSON.stringify(copy));
  } catch (e) {
    throw new Error("Could not save the program in the browser.");
  }
  return robot;
}

// Opens a world saved by the previous world editor as an editable robot.
export async function importLegacyWorld(world) {
  const { loadBuilds } = await import("./builder.js");
  const parts = await loadCatalogParts();
  const data = loadBuilds(parts);
  const existing = data.robots.find((r) => r.legacyWorld === world.id);
  if (existing) return existing;

  const [kind, ...rest] = String(world.robot || "").split(":");
  const id = rest.join(":");
  let robot;
  let program = null;
  if (kind === "build") {
    const saved = data.robots.find((r) => r.id === id);
    if (saved) {
      robot = clone(saved);
      try { program = JSON.parse(localStorage.getItem(`bb2-built-${id}`)); } catch (e) {}
      if (!saved.world) {
        robot.world = clone(world);
        robot.world.robot = `build:${robot.id}`;
        robot.legacyWorld = world.id;
        if (!storeRobot(robot, parts)) throw new Error("Could not save this robot.");
        return robot;
      }
      robot.id = "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }
  }
  if (!robot) {
    const project = id === "traffic-light" ? "traffic-light" : "line-follower";
    const key = project === "traffic-light" ? "bb2" : "bb2-line-follower";
    try { program = JSON.parse(localStorage.getItem(key)); } catch (e) {}
    if (!program) program = (await (await import("../account/content.js")).importSite(`projects/${project}/blocks.js`)).example;
    robot = await copyProjectToRobot(project, program, "uno", null);
    program = null;
  }
  robot.name = String(world.name || robot.name).slice(0, 40);
  robot.world = clone(world);
  robot.world.robot = `build:${robot.id}`;
  robot.legacyWorld = world.id;
  if (!storeRobot(robot, parts)) throw new Error("Could not save this robot.");
  if (program) localStorage.setItem(`bb2-built-${robot.id}`, JSON.stringify(program));
  return robot;
}
