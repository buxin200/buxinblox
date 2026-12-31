import { createModel } from "./car-model.js";
import car, { CAR_ID, CAR_SCALE as S } from "./part.js";
import { createShapes } from "../../js/sim/shapes.js";
import { isElectronics } from "../electronics-defs.js";
import { drawElectronics, fitCarElectronics } from "../electronics-kit.js";

export function createCar(T) {
  const model = createModel(T);
  const root = new T.Group();
  root.name = "RobotCar";
  model.object.scale.setScalar(S);
  root.add(model.object);
  return { root, ...model };
}

function bounds(T, object) {
  object.updateMatrixWorld(true);
  return new T.Box3().setFromObject(object);
}

// Fit a component uniformly into its mounting space.
function placeOn(T, wrapper, position, size, { rotate = false, under = false } = {}) {
  const inner = new T.Group();
  for (const child of [...wrapper.children]) inner.add(child);
  wrapper.add(inner);
  if (rotate) inner.rotation.y = Math.PI / 2;
  let box = bounds(T, inner);
  if (box.isEmpty()) return;
  const dim = box.getSize(new T.Vector3());
  const scale = Math.min(1, size[0] / dim.x, size[1] / dim.y, size[2] / dim.z);
  inner.scale.setScalar(scale);
  box = bounds(T, inner);
  const centre = box.getCenter(new T.Vector3());
  inner.position.set(
    position[0] - centre.x,
    under ? position[1] - box.max.y : position[1] - box.min.y,
    position[2] - centre.z,
  );
  wrapper.updateMatrixWorld(true);
}

function lineSensor(T, shapes, side) {
  const g = new T.Group();
  const x = side * 0.45 * S, z = 2.0 * S;
  const add = (geo, color, dx, y, dz) => shapes.add(geo, color, x + dx * S, y * S, z + dz * S, g);
  // Bracket from the underside of the lower deck down to the sensor board.
  add(shapes.box(0.08 * S, 0.40 * S, 0.08 * S), 0x555b63, 0, 0.72, -0.08);
  add(shapes.box(0.08 * S, 0.04 * S, 0.20 * S), 0x555b63, 0, 0.90, -0.03);
  add(shapes.box(0.30 * S, 0.04 * S, 0.26 * S), 0x1565c0, 0, 0.51, 0);
  add(shapes.cylinder(0.035 * S, 0.035 * S, 0.10 * S), 0x111111, -0.07, 0.44, 0);
  add(shapes.cylinder(0.035 * S, 0.035 * S, 0.10 * S), 0xeeeeee, 0.07, 0.44, 0);
  const led = add(shapes.sphere(0.045 * S, 12, 8), 0x441111, 0, 0.55, 0.08);
  return { group: g, led };
}

// Builds the same car for ready-made projects, custom robots and all previews.
// items: [{ mount, part, colour }]
export async function buildCar(T, items, parts) {
  const model = createCar(T);
  const { root } = model;
  const shapes = createShapes(T, root);
  const controls = {};
  const notes = [];
  const base = parts[CAR_ID] || car;

  const baseWrapper = new T.Group();
  baseWrapper.userData.mount = "base";
  root.add(baseWrapper);
  baseWrapper.add(model.object);
  controls.base = { set() {}, wheel: null, wrapper: baseWrapper, custom: false };

  for (const side of ["left", "right"]) {
    model.motors[side].visible = false;
    model.wheels[side].forEach((w) => { w.visible = false; });
  }

  const { loadGlb, partModelUrl } = await import("../../js/sim/glb.js");
  for (const item of items) {
    const part = parts[item.part];
    const mount = base.mounts.find((m) => m.id === item.mount);
    if (!part || !mount) continue;
    const wrapper = new T.Group();
    wrapper.userData.mount = item.mount;
    root.add(wrapper);
    const side = mount.side || "left";
    const instance = {
      id: item.mount, part: item.part, side,
      colour: item.colour || mount.colour || "red",
      mountPoint: mount,
    };
    let result = {};
    let failed = false;

    try {
      if (item.part === "dc-motor" && (side === "left" || side === "right")) {
        const wheels = model.wheels[side];
        model.motors[side].visible = true;
        wheels.forEach((w) => { w.visible = true; });
        // Keep the original hierarchy and tag the side for selection.
        model.motors[side].userData.mount = item.mount;
        wheels.forEach((w) => { w.userData.mount = item.mount; });
        controls[item.mount] = {
          set() {}, wrapper, custom: false,
          wheel: {
            rotation: {
              get x() { return wheels[0].rotation.x; },
              set x(value) { wheels.forEach((w) => { w.rotation.x = value; }); },
            },
          },
          wheels,
        };
        continue;
      }

      const localShapes = createShapes(T, wrapper);
      const host = { T, root: wrapper, wheels: wrapper, leds: wrapper, sensorBar: false };
      const ctx = { T, scene: wrapper, shapes: localShapes };
      const robotPackage = { parts: { ...parts, [CAR_ID]: base } };

      if (isElectronics(item)) {
        const model = await drawElectronics(T, wrapper, item, mount, "robot-car");
        controls[item.mount] = { set: (on) => model.led?.controls.setOn(on), wheel: null, wrapper, custom: false, led: null };
        continue;
      } else if (item.part === "ir-line") {
        const sensor = lineSensor(T, localShapes, side === "left" ? 1 : -1);
        wrapper.add(sensor.group);
        result = { led: sensor.led };
      } else if (part.hasModel) {
        const mod = await import(new URL(`../${part.id}/model.js`, import.meta.url).href);
        if (["board-uno", "board-nano", "board-esp32"].includes(part.id)) {
          result = mod.build(ctx, instance, host) || {};
        } else if (item.part === "ultrasonic") {
          result = mod.build(ctx, { ...instance, mountPoint: { ...mount, position: [0, 0, 0] } }, robotPackage, host) || {};
        } else if (item.part === "led") {
          result = mod.build(ctx, { ...instance, mountPoint: { ...mount, position: [0, 0, 0] } }, robotPackage, host) || {};
        } else {
          result = mod.build(ctx, instance, robotPackage, host) || {};
        }
      }

      const p = mount.position;
      if (["board-uno", "board-nano", "board-esp32"].includes(item.part)) {
        placeOn(T, wrapper, p, [1.4 * S, 0.4 * S, 1.6 * S], { rotate: true });
      } else if (item.part === "battery-pack") {
        placeOn(T, wrapper, p, [1.3 * S, 0.6 * S, 1.5 * S], { rotate: true });
      } else if (item.part === "l298n") {
        placeOn(T, wrapper, p, [1.1 * S, 0.8 * S, 0.9 * S]);
      } else if (item.part === "ultrasonic") {
        // A bracket carries the full-size sensor over the bumper.
        const back = item.mount === "rear-distance";
        const sign = back ? -1 : 1;
        const y = 1.12 * S;
        const z = sign * 2.27 * S;
        wrapper.clear();
        const sensor = result.ultrasonic.object;
        sensor.scale.setScalar(5);
        sensor.position.set(0, y, z);
        sensor.rotation.set(0, back ? Math.PI : 0, 0);
        wrapper.add(sensor);
        const depth = 0.62 * S;
        const bracket = shapes.add(shapes.box(0.7 * S, 0.06 * S, depth), 0x555b63,
          0, y - 0.03 * S, sign * 2.2 * S, wrapper);
        bracket.name = "ultrasonicBracket";
        const support = shapes.add(shapes.box(0.7 * S, y - p[1], 0.12 * S), 0x555b63,
          0, (y + p[1]) / 2 - 0.03 * S, sign * 1.96 * S, wrapper);
        support.name = "ultrasonicSupport";
      } else if (item.part === "led") {
        placeOn(T, wrapper, p, [0.28 * S, 0.28 * S, 0.28 * S]);
      } else if (part.builder?.role === "extra-sensor") {
        // Full-size sensors, with brackets where the deck does not reach them.
        const bracket = (w, h, d, x, y, z) => {
          const b = localShapes.add(localShapes.box(w, h, d), 0x555b63, x, y, z, wrapper);
          b.name = "sensorBracket";
        };
        if (item.part === "tcrt5000") {
          const top = p[1] + 0.48, deck = 0.92 * S;
          bracket(0.4, deck - top, 0.4, p[0], (deck + top) / 2, p[2] - 0.4);
        } else if (item.part === "rplidar-a1") {
          const deck = 2.02 * S, h = p[1] - deck - 0.2;
          bracket(7.4, 0.2, 10, p[0], p[1] - 0.1, p[2]);
          for (const sx of [-1, 1]) for (const sz of [-1, 1])
            bracket(0.3, h, 0.3, p[0] + sx * 3.5, deck + h / 2, p[2] + sz * 4.4);
        } else if (item.part === "ir-obstacle" && ["left", "right"].includes(mount.facing)) {
          // Side sensors stand on a post on the lower deck and look over the front wheels.
          const out = Math.sign(p[0]), deck = 1.02 * S;
          bracket(3.2, 0.08, 1.6, p[0] - out * 0.4, p[1] - 0.04, p[2]);
          bracket(0.4, p[1] - 0.08 - deck, 0.4, p[0] - out * 1.4, (deck + p[1] - 0.08) / 2, p[2]);
        } else if (item.part === "ir-obstacle") {
          bracket(1.6, 0.08, 3.2, p[0], p[1] - 0.04, p[2] - 0.4);
        } else if (item.mount.startsWith("env-")) {
          const deck = 2.02 * S;
          const inner = Math.sign(p[0]) * 1.03 * S;
          const width = { "rain-sensor": 6.6, "hc-sr501": 3.4, "sound-sensor": 2 }[item.part] || 2.4;
          const depth = { "soil-moisture": 3, "rain-sensor": 5.4 }[item.part] || 3.2;
          // Some arms sit off centre so that they pass clear of the next sensor's bracket.
          const arm = p[2] + ({ "ttp223-touch": 1.3, "sound-sensor": 1 }[item.part] || 0);
          bracket(width, 0.15, depth, p[0], p[1] - 0.16, p[2]);
          bracket(Math.abs(p[0] - inner), 0.2, 0.6, (p[0] + inner) / 2, deck + 0.1, arm);
          const h = p[1] - 0.23 - deck;
          bracket(0.4, h, 0.4, p[0], deck + h / 2, arm);
        } else {
          bracket(1.2, 0.3, 1.2, p[0], p[1] + 0.15, p[2] + (mount.facing === "back" ? 0.7 : -0.7));
        }
      } else if (item.part !== "ir-line") {
        if (!bounds(T, wrapper).isEmpty()) placeOn(T, wrapper, p, [0.8 * S, 0.6 * S, 0.8 * S]);
      }

      const url = partModelUrl(part);
      const custom = url ? await loadCustom(url, loadGlb) : null;
      if (custom) {
        const box = bounds(T, wrapper);
        wrapper.clear();
        const fitted = custom.clone(true);
        fitted.userData.customModel = true;
        wrapper.add(fitted);
        const size = box.isEmpty() ? new T.Vector3(2, 2, 2) : box.getSize(new T.Vector3());
        const cb = bounds(T, fitted);
        const cd = cb.getSize(new T.Vector3());
        fitted.scale.multiplyScalar(Math.max(size.x, size.y, size.z) / Math.max(cd.x, cd.y, cd.z, 0.001));
        placeOn(T, wrapper, item.part === "ir-line" ? p : p, [Math.max(size.x, 0.1), Math.max(size.y, 0.1), Math.max(size.z, 0.1)], { under: item.part === "ir-line" });
        result = {};
      }
    } catch (e) {
      failed = true;
    }

    if (failed || (!part.hasModel && !wrapper.children.length)) {
      if (failed) wrapper.clear();
      shapes.add(shapes.box(1, 1, 1), 0x88a0c8, mount.position[0], mount.position[1] + 0.5, mount.position[2], wrapper);
      if (failed) notes.push(`${part.name}: this model could not load. Showing a simple shape.`);
    }

    const set = (on, level = 1) => {
      if (result.set) result.set(on, level);
      if (result.led) {
        result.led.material.color.setHex(on ? 0xff2a2a : 0x441111);
        result.led.material.emissive.setHex(on ? 0xff2a2a : 0x000000);
      }
    };
    if (part.category === "outputs") set(true);
    controls[item.mount] = { set, wheel: null, wrapper, custom: false, led: result.led || null };
  }

  fitCarElectronics(T, root);

  const setWheels = (left, right) => {
    model.wheels.left.forEach((w) => { w.rotation.x = left; });
    model.wheels.right.forEach((w) => { w.rotation.x = right; });
  };
  return { root, controls, notes, car: { ...model, setWheels } };
}

const customCache = new Map();
async function loadCustom(url, loadGlb) {
  if (!customCache.has(url)) customCache.set(url, loadGlb(url).catch((e) => {
    customCache.delete(url);
    throw e;
  }));
  return customCache.get(url);
}
