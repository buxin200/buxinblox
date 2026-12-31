import { dropdown, numberInput, statement } from "../blocks/fields.js";
import { numberShadow as n, wait, foreverProgram, chain } from "../blocks/program.js";
import { field as F, input as V } from "./program-reader.js";
import { loadWorld } from "./packages.js";
import { CLAP_MS } from "./world-signals.js";
import {
  loadCatalogParts, loadBuilds, saveBuilds, attached, role, signals, family,
  settingName, motorLinks, warnings, wiring, clone,
} from "./builder.js";
import { drawBuiltRobot } from "../sim/built-robot.js";
import { createRobot, DRIVE } from "../../projects/line-follower/physics.js";
import { importSite } from "../account/content.js";
import { carMotorHeader } from "../../parts/robot-car/calibration.js";
import { say } from "../ui/toast.js";
import { requestedWorld, attachPhysics, distanceAhead, worldTrack, worldCamera, pose } from "./world-editor.js";
import { startWorldScene } from "../sim/world-view.js";
import { isExtraSensor } from "../../parts/sensor-defs.js";
import { isElectronics } from "../../parts/electronics-defs.js";

const MOVES = {
  forward: "move forward",
  backward: "move backward",
  left: "turn left",
  right: "turn right",
  stop: "stop",
};

const safe = (s) => String(s).replace(/[^a-zA-Z0-9_]/g, "_");
const blockType = (kind, mount = "") => `built_${kind}${mount ? "_" + safe(mount) : ""}`;

export function builtBlocks(robot, parts) {
  const definitions = [];
  const contents = [];
  const actions = {};
  const list = attached(robot, parts);
  const pins = robot.pins[family(robot.board)] || {};

  const add = (definition, action, initial = {}) => {
    definitions.push(definition);
    contents.push({ kind: "block", type: definition.type, ...initial });
    actions[definition.type] = action;
  };

  const links = motorLinks(robot, parts);
  if (links.length) {
    for (const [mode, label] of Object.entries(MOVES)) {
      add(statement(blockType("move_" + mode), label, [], 15), { kind: "move", mode });
    }
    add(
      statement(blockType("speed"), "set motor speed %1 (0-255)", [numberInput("S")], 15),
      { kind: "speed" },
      { inputs: { S: n(140) } },
    );
  }

  for (const a of list) {
    const r = role(a.def);
    if (r === "extra-sensor" || isElectronics(a)) continue;
    if (r === "distance") {
      const trig = `${a.mount}.trig`, echo = `${a.mount}.echo`;
      add(
        { type: `built_distance_${safe(a.mount)}`, message0: a.mount === "rear-distance" ? "rear distance (cm)" : "distance (cm)", output: "Number", colour: 190,
          tooltip: "Distance in centimetres. Gives 200 when the sensor hears no echo." },
        { kind: "distance", mount: a.mount, trig: settingName(trig), echo: settingName(echo) },
      );
      continue;
    }
    for (const s of signals(robot, parts).filter((s) => s.mount === a.mount && s.part === a.part)) {
      if (r === "driver") continue;
      const suffix = safe(a.mount) + "_" + safe(s.pinName);
      const setting = settingName(s.key);
      if (s.direction === "output") {
        const name = r === "output" && a.def.colours ? `${a.colour || ""} light`.trim() : a.label;
        const label = a.def.colours && a.colour && a.label.toLowerCase() !== `${a.colour} light`.toLowerCase()
          ? `${a.label} (${a.colour})` : a.def.colours ? a.label : name;
        add(
          statement(`built_out_${suffix}`, `turn ${label} %1`, [dropdown("V", [["on", "HIGH"], ["off", "LOW"]])], 210),
          { kind: "output", mount: a.mount, setting },
        );
      } else if (r === "line") {
        add(
          { type: `built_in_${suffix}`, message0: `${a.label} on black`, output: "Boolean", colour: 190 },
          { kind: "line", mount: a.mount, side: a.mountInfo.side || "left", setting },
        );
      } else {
        add(
          { type: `built_in_${suffix}`, message0: `${a.label} ${s.pinName} is on`, output: "Boolean", colour: 190 },
          { kind: "input", mount: a.mount, setting },
        );
      }
    }
  }
  return { definitions, contents, actions, pins };
}

function starter(robot, parts, built) {
  const entries = Object.entries(built.actions);
  const find = (predicate) => entries.find(([, a]) => predicate(a))?.[0];
  const lines = entries.filter(([, a]) => a.kind === "line");
  const left = lines.find(([, a]) => a.side === "left");
  const right = lines.find(([, a]) => a.side === "right");
  const forward = find((a) => a.kind === "move" && a.mode === "forward");
  const outputs = entries.filter(([, a]) => a.kind === "output");

  let body = [];
  if (forward && left && right) {
    const cond = (type) => ({ block: { type } });
    body = [{
      type: "controls_if",
      extraState: { elseIfCount: 1, hasElse: true },
      inputs: {
        IF0: { block: { type: "logic_operation", fields: { OP: "AND" }, inputs: { A: cond(left[0]), B: cond(right[0]) } } },
        DO0: { block: { type: forward } },
        IF1: cond(left[0]),
        DO1: { block: { type: blockType("move_left") } },
        ELSE: { block: { type: blockType("move_right") } },
      },
    }];
  } else if (forward) {
    body = [
      { type: forward }, wait(1),
      { type: blockType("move_left") }, wait(1),
      { type: blockType("move_stop") }, wait(1),
    ];
  }
  if (forward && left && right) {
    const program = foreverProgram(body);
    if (outputs.length) {
      program.blocks.blocks[0].next = {
        block: chain([
          ...outputs.map(([type]) => ({ type, fields: { V: "HIGH" } })),
          program.blocks.blocks[0].next.block,
        ]),
      };
    }
    return program;
  }
  for (const [type] of outputs) {
    body.push({ type, fields: { V: "HIGH" } }, wait(1), { type, fields: { V: "LOW" } });
  }
  if (!body.length) return { blocks: { blocks: [{ type: "start", x: 30, y: 30 }] } };
  return foreverProgram(body);
}

export async function loadBuiltProject(id, supplied = null) {
  const parts = supplied?.parts || await loadCatalogParts();
  if (!supplied && loadBuilds(parts).robots.find((r) => r.id === id)?.base === "arm-base") {
    const { loadArmProject } = await importSite("projects/robot-arm/model.js");
    return loadArmProject(id);
  }
  const data = supplied ? { robots: [supplied.robot] } : loadBuilds(parts);
  const saved = data.robots.find((r) => r.id === id);
  if (!saved) throw new Error("This robot was not found in this browser.");
  const robot = clone(saved);
  const base = parts[robot.base];
  const edited = supplied ? supplied.edited || null : await requestedWorld();
  const world = edited
    ? { ...edited.template, track: { width: 120, depth: 80 }, tracks: [{ id: "edited", name: edited.data.name }], camera: worldCamera }
    : await loadWorld(base.builder?.world || (base.drive ? "line-tracks" : "road"));
  const built = builtBlocks(robot, parts);

  // Keep blocks for removed parts loadable, but disable them.
  const history = { ...(saved.blockHistory || {}) };
  for (const d of built.definitions) history[d.type] = d;
  saved.blockHistory = history;
  if (!supplied) saveBuilds(data);

  const active = new Set(built.definitions.map((d) => d.type));
  const definitions = [
    ...built.definitions,
    ...Object.values(history).filter((d) => !active.has(d.type)).map((d) => ({
      ...d,
      message0: d.message0 + " (part removed)",
      tooltip: "Add this part back in Build to use this block.",
    })),
  ];

  const pins = robot.pins[family(robot.board)] || {};
  const pinSettings = signals(robot, parts).map((s) => ({
    name: settingName(s.key),
    label: s.label,
    default: isExtraSensor(s.part) || s.electronics ? (s.espOnly ? null : robot.pins.avr?.[s.key] ?? null) : pins[s.key],
    esp32: robot.pins.esp32?.[s.key],
    part: s.part,
    key: s.key,
    direction: s.direction,
    kind: s.kind,
    signal: s.pinName.toUpperCase(),
    ...(s.electronics ? { electronics: true } : {}),
  }));

  const pinGroups = [];
  const groupMap = new Map();
  for (const s of signals(robot, parts)) {
    const p = pinSettings.find((x) => x.key === s.key);
    const a = attached(robot, parts).find((x) => x.mount === s.mount);
    let id = safe(s.mount);
    let label = (a?.label || s.label).toLowerCase();
    const r = role(a?.def);
    if (r === "driver") {
      const link = motorLinks(robot, parts).find((l) => l.driver?.mount === s.mount &&
        [l.channel.enable, l.channel.a, l.channel.b].includes(s.pinName));
      id = `motor_${link?.side || s.pinName}`;
      label = `${link?.side || ""} motor`.trim();
    } else if (r === "distance") {
      label = s.mount === "rear-distance" ? "rear distance sensor" : "distance sensor";
    }
    if (!groupMap.has(id)) {
      const g = { id, label, pins: [], light: r === "output" && a.def.category === "outputs" };
      groupMap.set(id, g);
      pinGroups.push(g);
    }
    const signal = r === "driver" && s.kind === "pwm" ? "speed"
      : r === "distance" ? (s.pinName === "trig" ? "trigger" : "echo")
      : p.signal;
    groupMap.get(id).pins.push({ ...p, signal });
  }

  const links = motorLinks(robot, parts);
  const list = attached(robot, parts);
  const hasBattery = list.some((a) => role(a.def) === "power");
  const powered = (link) => !!link.driver && hasBattery;
  const robotWarnings = warnings(robot, parts);
  const actions = built.actions;

  const motorPins = (side, settings) => {
    const link = links.find((l) => l.side === side);
    if (!link?.driver) return null;
    const get = (p) => settings.pin(settingName(`${link.driver.mount}.${p}`));
    return [get(link.channel.enable), get(link.channel.a), get(link.channel.b)];
  };

  const arduino = ({ ex, out, inp }, settings) => {
    let motors = false;
    const distances = new Set();
    const distanceHeader = () => [...distances].map((type) => {
      const a = actions[type];
      const t = settings.pin(a.trig), e = settings.pin(a.echo);
      return `float ${type}() {
  digitalWrite(${t}, LOW);
  delayMicroseconds(2);
  digitalWrite(${t}, HIGH);
  delayMicroseconds(10);
  digitalWrite(${t}, LOW);
  unsigned long time = pulseIn(${e}, HIGH, 30000);
  if (time == 0) return 200;
  return time * 0.0343 / 2;
}

`;
    }).join("");
    return {
      expression(b) {
        const a = actions[b.type];
        if (!a) return;
        if (a.kind === "distance") {
          distances.add(b.type);
          out.add(settings.pin(a.trig));
          inp.add(settings.pin(a.echo));
          return `${b.type}()`;
        }
        if (a.kind === "line" || a.kind === "input") {
          const p = settings.pin(a.setting);
          inp.add(p);
          const level = a.kind === "line" && settings.option("invert") ? "LOW" : "HIGH";
          return `(digitalRead(${p}) == ${level})`;
        }
      },
      statement(b) {
        const a = actions[b.type];
        if (!a) {
          if (b.type.startsWith("built_")) return "// Removed part: this block does nothing.";
          return;
        }
        if (a.kind === "output") {
          const p = settings.pin(a.setting);
          out.add(p);
          return `digitalWrite(${p}, ${F(b, "V")});`;
        }
        if (a.kind === "move") {
          motors = true;
          const [l, r] = DRIVE[a.mode];
          const term = (d) => (d > 0 ? "motorSpeed" : d < 0 ? "-motorSpeed" : "0");
          return `drive(${term(l)}, ${term(r)});`;
        }
        if (a.kind === "speed") {
          motors = true;
          return `motorSpeed = constrain((int)(${ex(V(b, "S"))}), 0, 255);`;
        }
      },
      header() {
        if (!motors) return distanceHeader();
        const isCar = robot.base === "robot-car";
        const call = (side, value) => {
          const p = motorPins(side, settings);
          const adjusted = isCar ? `trimMotor(${value}, ${side}Reversed, ${side}Trim)` : value;
          return p ? `motor(${p.join(", ")}, ${adjusted});` : "";
        };
        return distanceHeader() + (isCar ? carMotorHeader(settings.carCalibration) : "") + `int motorSpeed = 140;

void motor(int en, int a, int b, int speed) {
  digitalWrite(a, speed > 0 ? HIGH : LOW);
  digitalWrite(b, speed < 0 ? HIGH : LOW);
  analogWrite(en, abs(speed));
}

void drive(int left, int right) {
  ${call("left", "left")}
  ${call("right", "right")}
}

`;
      },
      setup() {
        if (!motors) return [];
        const used = [...(motorPins("left", settings) || []), ...(motorPins("right", settings) || [])];
        used.forEach((p) => out.add(p));
        return [...used.map((p) => `  pinMode(${p}, OUTPUT);`), "  drive(0, 0);"];
      },
    };
  };

  const drawn = window.THREE && (!supplied || base.drive) ? await drawBuiltRobot(window.THREE, robot, parts) : null;
  const mobile = !!base.drive;
  const state = mobile ? createRobot(base.drive) : null;
  let warned = false;
  let physics = null;

  const simulate = () => ({
    expression(b) {
      const a = actions[b.type];
      if (!a) return b.type.startsWith("built_") ? false : undefined;
      if (a.kind === "line") {
        const on = !!state && state.seesBlack(a.side);
        drawn?.controls[a.mount]?.set(on);
        return on;
      }
      if (a.kind === "distance") {
        if (!state || !edited) return 200;
        return Math.round(distanceAhead(physics?.world || edited.data, state));
      }
      if (a.kind === "input") return !!document.getElementById("btn")?.checked;
    },
    statement(b, ev) {
      const a = actions[b.type];
      if (!a) return;
      if (a.kind === "output") drawn?.controls[a.mount]?.set(F(b, "V") !== "LOW");
      if (!state) return;
      if (a.kind === "speed") state.setSpeed(ev(V(b, "S")));
      if (a.kind === "move") {
        state.drive(a.mode);
        for (const side of ["left", "right"]) {
          const link = links.find((l) => l.side === side);
          if (!link || !powered(link)) state[side] = 0;
        }
        if (a.mode !== "stop" && !warned && links.some((l) => !powered(l))) {
          warned = true;
          say("Some motors are not moving. Add a motor driver and a battery in Build.");
        }
      }
    },
  });

  const camera = mobile || edited ? world.camera : {
    position: [10, 9, 20], target: [1.5, 3.5, 0], minDistance: 5, maxDistance: 60,
  };

  const result = {
    id: `built-${robot.id}`,
    format: "built",
    built: robot,
    hasBoard: list.some((a) => role(a.def) === "board"),
    warnings: robotWarnings,
    pinGroups,
    lightActions: Object.fromEntries(Object.entries(actions).filter(([, a]) => a.kind === "output")
      .map(([type, a]) => [type, safe(a.mount)])),
    pinActions: Object.fromEntries(Object.entries(actions).map(([type, a]) => {
      if (a.kind === "distance") return [type, [a.trig, a.echo]];
      if (a.kind === "move" || a.kind === "speed") {
        return [type, pinGroups.filter((g) => g.id.startsWith("motor_")).flatMap((g) => g.pins.map((p) => p.name))];
      }
      return [type, a.setting ? [a.setting] : []];
    })),
    config: {
      title: robot.name,
      heading: robot.name,
      examplePrompt: "Replace your blocks with the starter program for this robot?",
      pins: pinSettings,
      options: list.some((a) => role(a.def) === "line")
        ? [{ name: "invert", label: "Invert sensor output (module reads LOW on black)", default: false }]
        : [],
      camera,
      background: world.background,
    },
    blocks: {
      definitions,
      toolbox: [],
      categories: [
        { name: "Movement", colour: 15, test: (a) => a.kind === "move" || a.kind === "speed" },
        { name: "Sensors", colour: 190, test: (a) => ["line", "input", "distance"].includes(a.kind) },
        { name: "Lights", colour: 210, test: (a) => a.kind === "output" },
      ].map(({ test, ...c }) => ({
        ...c,
        blocks: built.contents.filter((b) => test(built.actions[b.type])),
      })).filter((c) => c.blocks.length),
      customOnly: true,
      example: edited && !edited.data.lines.length && links.length
        ? foreverProgram([{ type: blockType("move_forward") }, wait(2), { type: blockType("move_stop") }, wait(1)])
        : starter(robot, parts, built),
      arduino,
      simulate,
      outputName: () => null,
    },
    model: {
      build({ T, scene, shapes, settings, view }) {
        const customWorld = edited ? startWorldScene({ T, scene, view }, edited) : null;
        physics = edited && state ? attachPhysics(state, edited.data, customWorld.event) : null;
        const room = edited ? null : world.build({ T, scene, shapes });
        const root = drawn?.root || new T.Group();
        root.userData.sensorRobot = true;
        root.rotation.order = "YXZ"; // Turn first, then tilt on ramps.
        scene.add(root);
        if (edited && !mobile) {
          const p = pose(edited.data);
          root.position.set(p.x, 0, p.z);
          root.rotation.y = p.heading;
          root.scale.setScalar(2);
        }
        const outputs = () => list.filter((a) => role(a.def) === "output");
        const resetOutputs = () => outputs().forEach((a) => drawn?.controls[a.mount]?.set(false));
        resetOutputs();
        if (drawn?.notes.length) say(drawn.notes.join("\n"));

        // Time inside the simulation. It follows the running program, so pausing also pauses the world.
        let simulated = 0, running = false, idleSince = performance.now();
        const now = () => !state ? performance.now() : running ? simulated : simulated + performance.now() - idleSince;
        let claps = [];
        const liveWorld = () => physics?.world || edited?.data || null;
        const seat = () => {
          const g = physics?.ground;
          root.position.set(state.x, g?.y || 0, state.z);
          root.rotation.set(g?.pitch || 0, state.heading, g?.roll || 0);
        };

        let trackId = world.tracks?.[0]?.id;
        let startPose = { x: 0, z: 0, heading: 0 };
        let cameraMode = "free", cameras = null;

        const place = () => {
          if (!state) return;
          physics?.reset();
          customWorld?.clear();
          state.place(startPose);
          state.halt();
          physics?.settle();
          claps = [];
          sync();
        };
        const sync = () => {
          if (!state) return;
          if (physics) customWorld.rendered.sync(physics.world, claps, now());
          seat();
          for (const side of ["left", "right"]) {
            const link = links.find((l) => l.side === side);
            const wheel = link && drawn?.controls[link.motor.mount]?.wheel;
            if (wheel) wheel.rotation.x = state[side + "Wheel"];
          }
        };

        const home = () => {
          if (customWorld && !mobile) {
            // Keep a stationary robot large enough to see its lights.
            const box = new T.Box3().setFromObject(root);
            for (const mesh of customWorld.rendered.meshes.values()) box.expandByObject(mesh);
            for (const line of edited.data.lines) {
              for (const [x, z] of line.points) box.expandByPoint(new T.Vector3(x, 0, z));
            }
            const sphere = box.getBoundingSphere(new T.Sphere());
            const aspect = Math.max(view.cam.aspect || 1, 0.3);
            const vertical = T.MathUtils.degToRad(view.cam.fov);
            const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * aspect);
            const distance = Math.max(sphere.radius, 3) * 1.15 / Math.sin(Math.min(vertical, horizontal) / 2);
            view.cam.position.copy(sphere.center).addScaledVector(new T.Vector3(0.35, 0.65, 1).normalize(), distance);
            view.orbit.target.copy(sphere.center);
            view.orbit.update();
          } else if (customWorld) {
            customWorld.home();
          } else if (mobile) {
            const aspect = Math.max(view.cam.aspect || 1, 0.3);
            const scale = Math.max(1, (world.track.width * 1.15) / (2 * Math.tan(T.MathUtils.degToRad(view.cam.fov / 2)) * aspect * 163));
            view.cam.position.set(0, 120 * scale, 110 * scale);
            view.orbit.target.set(0, 0, 0);
            view.orbit.update();
          } else {
            const sphere = new T.Box3().setFromObject(root).getBoundingSphere(new T.Sphere());
            const aspect = Math.max(view.cam.aspect || 1, 0.3);
            const vertical = T.MathUtils.degToRad(view.cam.fov);
            const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * aspect);
            const distance = Math.max(sphere.radius, 3) * 1.1 / Math.sin(Math.min(vertical, horizontal) / 2);
            view.cam.position.copy(sphere.center).addScaledVector(new T.Vector3(0.55, 0.4, 1).normalize(), distance);
            view.orbit.target.copy(sphere.center);
            view.orbit.update();
          }
        };

        const chooseTrack = (id) => {
          trackId = id;
          state.track = edited ? worldTrack(edited.data) : world.buildTrack(id, world.track);
          room?.drawTrack?.(state.track);
          startPose = { ...state.track.start };
          place();
        };

        let live = null;
        if (mobile) {
          view.cam.near = 1;
          view.cam.updateProjectionMatrix();
          chooseTrack(trackId);
          const link = document.createElement("link");
          link.rel = "stylesheet";
          link.href = new URL("../../projects/line-follower/panel.css", import.meta.url).href;
          document.head.append(link);

          const tools = document.createElement("div");
          tools.className = "lf-tools";
          const tracks = document.createElement("select");
          tracks.setAttribute("aria-label", "Track");
          for (const t of world.tracks) tracks.add(new Option(t.name, t.id));
          tracks.onchange = () => chooseTrack(tracks.value);
          if (edited && world.tracks.length === 1) tracks.hidden = true;
          cameras = document.createElement("select");
          cameras.setAttribute("aria-label", "Camera view");
          for (const [v, label] of [["free", "Free view"], ["top", "Top view"], ["follow", "Follow robot"]]) cameras.add(new Option(label, v));
          cameras.onchange = () => {
            cameraMode = cameras.value;
            view.orbit.enabled = cameraMode === "free";
            view.orbit.zoomMode = cameraMode === "free" ? null : cameraMode;
            view.orbit.followZoom = 1;
            if (cameraMode === "free") home();
            if (cameraMode === "top" && customWorld) {
              customWorld.home(true);
            } else if (cameraMode === "top") {
              const distance = 150 / Math.min(1, view.cam.aspect || 1);
              view.cam.position.set(0, distance, 0.1);
              view.orbit.target.set(0, 0, 0);
              view.cam.lookAt(0, 0, 0);
            }
          };
          tools.append(tracks, cameras);
          live = document.createElement("div");
          live.className = "lf-live";
          view.container.parentElement.append(tools, live);
        }

        let framed = false;
        let budget = 0, carry = 0, last = performance.now();
        const nextFrame = () => new Promise((r) => requestAnimationFrame(r));
        return {
          robot: state,
          now, seat: state ? seat : undefined, liveWorld,
          get claps() { return claps; },
          clap(id) {
            const o = liveWorld()?.objects.find((x) => x.id === id);
            const time = now();
            claps = claps.filter((c) => time - c.time <= CLAP_MS);
            if (o) claps.push({ id, x: o.x, z: o.z, time });
          },
          selectObject: edited ? (id) => customWorld.rendered.update(liveWorld(), id) : undefined,
          // Moves or switches an object. Returns false when the car is in the way.
          changeObject(id, values) {
            if (physics) return physics.change(id, values);
            const o = edited?.data.objects.find((x) => x.id === id);
            if (!o) return false;
            Object.assign(o, values);
            if (!o.off) delete o.off;
            customWorld.rendered.sync(edited.data);
            return true;
          },
          clock: state ? {
            stepMs: 2,
            loopMs: 1,
            advance: async (ms, { paused, speed, alive }) => {
              carry += Math.max(0, ms);
              while (carry >= 1) {
                if (!alive()) return;
                if (paused()) {
                  await nextFrame();
                  last = performance.now();
                  continue;
                }
                const now = performance.now();
                budget = Math.min(budget + Math.min(now - last, 100) * Number(speed()), 400);
                last = now;
                if (budget < 1) {
                  await nextFrame();
                  continue;
                }
                const steps = Math.floor(Math.min(carry, budget));
                for (let i = 0; i < steps; i++) state.step(1 / 1000);
                simulated += steps;
                carry -= steps;
                budget -= steps;
              }
            },
          } : undefined,
          writePin(pin, on, level = 1) {
            for (const a of Object.values(actions)) {
              if (a.kind === "output" && settings.pin(a.setting) == pin) drawn?.controls[a.mount]?.set(on, level);
            }
          },
          reset() {
            if (running) {
              running = false;
              idleSince = performance.now();
            }
            state?.halt();
            resetOutputs();
          },
          start() {
            warned = false;
            budget = 0;
            carry = 0;
            last = performance.now();
            state?.setSpeed(base.drive.defaultSpeed);
            place();
            simulated = now();
            running = true;
          },
          resetPosition: state ? place : undefined,
          resetView() {
            cameraMode = "free";
            if (cameras) cameras.value = "free";
            view.orbit.enabled = true;
            view.orbit.zoomMode = null;
            home();
          },
          update() {
            if (!framed && view.container.clientWidth) {
              framed = true;
              view.cam.aspect = view.container.clientWidth / view.container.clientHeight;
              view.cam.updateProjectionMatrix();
              home();
            }
            sync();
            if (state) {
              for (const a of Object.values(actions)) {
                if (a.kind === "line") drawn?.controls[a.mount]?.set(state.seesBlack(a.side));
              }
            }
            if (state && cameraMode === "follow") {
              const fx = Math.sin(state.heading), fz = Math.cos(state.heading);
              const far = view.orbit.followZoom || 1;
              view.cam.position.set(state.x - fx * 30 * far, 25 * far, state.z - fz * 30 * far);
              view.cam.lookAt(state.x, 0, state.z);
            }
            if (live) {
              const text = `Left motor: ${state.left} · Right motor: ${state.right}`;
              if (live.textContent !== text) live.textContent = text;
            }
          },
        };
      },
    },
    wiring: wiring(robot, parts),
    hardware: {
      motors: links.filter((l) => l.driver).map((l) => ({
        side: l.side,
        enable: settingName(`${l.driver.mount}.${l.channel.enable}`),
        a: settingName(`${l.driver.mount}.${l.channel.a}`),
        b: settingName(`${l.driver.mount}.${l.channel.b}`),
        powered: powered(l),
      })),
      sensors: Object.values(actions).filter((a) => ["line", "input", "distance"].includes(a.kind)),
      distance() {
        if (!state || !edited) return 200;
        return Math.round(distanceAhead(physics?.world || edited.data, state));
      },
    },
  };
  if (supplied) {
    result.drawn = drawn;
    result.motion = state;
  }
  return result;
}
