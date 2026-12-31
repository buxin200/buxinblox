import { createShapes } from "./shapes.js";
import { loadGlb, partModelUrl } from "./glb.js";
import { role } from "../core/builder.js";
import { isExtraSensor } from "../../parts/sensor-defs.js";
import { sensorStand } from "../../parts/sensor-stand.js";
import { hideUnattachedTrafficLamps } from "../../parts/traffic-light-pole/lamps.js";
import { isElectronics } from "../../parts/electronics-defs.js";
import { drawElectronics } from "../../parts/electronics-kit.js";

const cache = new Map();

async function customModel(part) {
  const url = partModelUrl(part);
  if (!url) return null;
  if (!cache.has(url)) {
    cache.set(url, loadGlb(url).then((model) => ({ model }), (error) => ({ error })));
  }
  const result = await cache.get(url);
  if (result.error) throw result.error;
  return result.model ? result.model.clone(true) : null;
}

function fit(T, object, box) {
  object.updateMatrixWorld(true);
  const source = new T.Box3().setFromObject(object);
  if (source.isEmpty()) throw new Error("Empty model");
  const size = source.getSize(new T.Vector3());
  const centre = source.getCenter(new T.Vector3());
  const target = box.getSize(new T.Vector3());
  const targetCentre = box.getCenter(new T.Vector3());
  const scale = Math.max(target.x, target.y, target.z, 0.1) / Math.max(size.x, size.y, size.z, 0.001);
  const inner = new T.Group();
  inner.add(object);
  inner.scale.setScalar(scale);
  inner.position.set(-centre.x * scale, -source.min.y * scale, -centre.z * scale);
  const outer = new T.Group();
  outer.add(inner);
  outer.position.set(targetCentre.x, box.min.y, targetCentre.z);
  return outer;
}

function simple(T, shapes, parent, position, colour = 0x0a73e8) {
  return shapes.add(shapes.box(1.6, 1.2, 1.6), colour, position[0], position[1] + 0.6, position[2], parent);
}

// Draws a robot made in the builder. Each part is tagged so it can be clicked.
async function drawArm(T, robot, parts) {
  const { createModel } = await import("../../parts/arm-base/arm-model.js");
  const { addPowerSupply } = await import("../../parts/arm-base/part-model.js");
  const root = new T.Group();
  const model = createModel(T);
  const board = robot.parts.find((p) => ["board-uno", "board-nano", "board-esp32"].includes(p.part));
  const { replaceArmBoard } = await import("../../parts/board-shape.js");
  await replaceArmBoard(T, model, board?.part || "board-uno");
  root.add(model.object);
  const present = robot.parts.map((p) => p.mount);
  model.setComponents(present);
  const controls = {
    base: { set() {}, wrapper: model.object, custom: false },
  };
  for (const item of robot.parts) {
    const component = model.components[item.mount];
    if (component) {
      controls[item.mount] = {
        set: item.mount === "power-light" ? (on) => model.controls.setLed(on) : () => {},
        wrapper: component,
        custom: false,
      };
    } else if (item.part === "servo-power") {
      const supply = addPowerSupply(T, root);
      supply.userData.mount = item.mount;
      controls[item.mount] = { set() {}, wrapper: supply, custom: false };
    } else if (item.part === "ultrasonic") {
      const mount = parts[robot.base].mounts.find((m) => m.id === item.mount);
      const wrapper = new T.Group();
      wrapper.userData.mount = item.mount;
      root.add(wrapper);
      const shapes = createShapes(T, wrapper);
      const [x, y, z] = mount.position;
      // A raised post lets the sensor look past the arm base.
      shapes.add(shapes.cylinder(0.06, 0.08, 0.8), 0x555b63, x, y + 0.4, z, wrapper);
      shapes.add(shapes.box(0.5, 0.05, 0.3), 0x555b63, x, y + 0.8, z, wrapper);
      const ultrasonic = await import("../../parts/ultrasonic/model.js");
      const result = ultrasonic.build({ T }, { ...item, mountPoint: { ...mount, position: [x, y + 0.825, z] } },
        { parts }, { root: wrapper });
      result.ultrasonic.object.scale.setScalar(5 * 0.14);
      controls[item.mount] = { set() {}, wrapper, custom: false };
    } else if (isElectronics(item)) {
      const mount = parts[robot.base].mounts.find((m) => m.id === item.mount);
      const wrapper = new T.Group();
      wrapper.userData.mount = item.mount;
      root.add(wrapper);
      const model = await drawElectronics(T, wrapper, item, mount, robot.base);
      controls[item.mount] = { set: (on) => model.led?.controls.setOn(on), wrapper, custom: false };
    } else if (isExtraSensor(item.part)) {
      const mount = parts[robot.base].mounts.find((m) => m.id === item.mount);
      const wrapper = new T.Group();
      wrapper.userData.mount = item.mount;
      root.add(wrapper);
      const mod = await import(new URL(`../../parts/${item.part}/model.js`, import.meta.url).href);
      const stand = sensorStand(T, item.part, mod.createModel).object;
      stand.scale.setScalar(0.14);
      stand.position.set(...mount.position);
      if (mount.facing === "back") stand.rotation.y = Math.PI;
      wrapper.add(stand);
      controls[item.mount] = { set() {}, wrapper, custom: false };
    } else if (item.part === "led") {
      const mount = parts[robot.base].mounts.find((m) => m.id === item.mount);
      const wrapper = new T.Group();
      wrapper.userData.mount = item.mount;
      root.add(wrapper);
      const led = await import("../../parts/led/model.js");
      const result = led.build({ T, scene: wrapper, shapes: createShapes(T, wrapper) },
        { ...item, colour: item.colour || "red", mountPoint: mount }, { parts });
      // The standard lamp is large; fit it onto the arm's deck.
      wrapper.children.forEach((child) => {
        if (child.isMesh) child.scale.set(0.4, 0.4, 0.4);
      });
      controls[item.mount] = { set: result.set, wrapper, custom: false };
    }
  }
  return { root, controls, notes: [], arm: model };
}

export async function drawBuiltRobot(T, robot, parts) {
  if (robot.base === "arm-base") return drawArm(T, robot, parts);
  if (robot.base === "robot-car") {
    const { buildCar } = await import("../../parts/robot-car/assembly.js");
    return buildCar(T, robot.parts, parts);
  }
  const root = new T.Group();
  const wheels = new T.Group();
  const leds = new T.Group();
  root.add(wheels, leds);
  const host = { T, root, wheels, leds, sensorBar: false };
  const shapes = createShapes(T, root);
  const ctx = { T, scene: root, shapes };
  const base = parts[robot.base];
  const robotPackage = { parts: { ...parts, [base.id]: base } };
  const controls = {};
  const notes = new Set();

  const list = [
    { id: "base", part: robot.base, mountInfo: null },
    ...robot.parts.map((a) => ({
      id: a.mount,
      part: a.part,
      colour: a.colour,
      mountInfo: base.mounts.find((m) => m.id === a.mount),
    })),
  ];

  for (const item of list) {
    const part = parts[item.part];
    if (!part) continue;
    const before = new Set();
    root.traverse((o) => before.add(o));

    const mount = item.mountInfo;
    const instance = {
      id: item.id,
      part: item.part,
      side: mount?.side || "left",
      colour: item.colour || mount?.colour || "red",
      mountPoint: mount || null,
    };
    let result = {};
    let failed = false;

    if (isElectronics({ part: item.part, mount: item.id })) {
      try {
        const model = await drawElectronics(T, root, item, mount, robot.base);
        result = { electronics: model, set: (on) => model.led?.controls.setOn(on) };
      } catch (e) {
        failed = true;
      }
    } else if (part.hasModel) {
      try {
        const mod = await import(new URL(`../../parts/${part.id}/model.js`, import.meta.url).href);
        if (["board-uno", "board-nano", "board-esp32"].includes(part.id)) {
          result = mod.build(ctx, instance, host) || {};
        } else if (isExtraSensor(part.id)) {
          const stand = sensorStand(T, part.id, mod.createModel);
          // The traffic light pole is a small model, so match its scale.
          if (robot.base === "traffic-light-pole") stand.object.scale.setScalar(0.35);
          stand.object.position.set(...(mount?.position || [0, 0, 0]));
          if (mount?.facing === "back") stand.object.rotation.y = Math.PI;
          root.add(stand.object);
          result = { sensor: stand.model };
        } else {
          result = mod.build(ctx, instance, robotPackage, host) || {};
        }
      } catch (e) {
        failed = true;
      }
    }

    const added = [];
    root.traverse((o) => {
      if (!before.has(o) && o.parent && before.has(o.parent)) added.push(o);
    });

    // Wrap this part so it can be moved as one piece.
    const wrapper = new T.Group();
    wrapper.userData.mount = item.id;
    root.add(wrapper);
    root.updateMatrixWorld(true);
    for (const o of added) wrapper.attach(o);

    let box = new T.Box3().setFromObject(wrapper);
    const native = !mount || part.builder?.place === "mount" || part.builder?.nativeBase === robot.base;
    if (mount && !native && !box.isEmpty()) {
      const centre = box.getCenter(new T.Vector3());
      wrapper.position.set(mount.position[0] - centre.x, mount.position[1] - box.min.y, mount.position[2] - centre.z);
      root.updateMatrixWorld(true);
      box = new T.Box3().setFromObject(wrapper);
    }

    const position = mount?.position || [0, 0, 0];
    if (box.isEmpty()) {
      box = new T.Box3(
        new T.Vector3(position[0] - 0.8, position[1], position[2] - 0.8),
        new T.Vector3(position[0] + 0.8, position[1] + 1.2, position[2] + 0.8),
      );
    }

    let custom = null;
    try {
      custom = await customModel(part);
      if (custom) {
        const fitted = fit(T, custom, box);
        fitted.userData.customModel = true;
        wrapper.clear();
        wrapper.position.set(0, 0, 0);
        wrapper.add(fitted);
        result = {};
      }
    } catch (e) {
      failed = true;
    }

    if (failed) {
      wrapper.clear();
      wrapper.position.set(0, 0, 0);
      const centre = box.getCenter(new T.Vector3());
      const size = box.getSize(new T.Vector3());
      shapes.add(
        shapes.box(Math.max(size.x, 0.3), Math.max(size.y, 0.3), Math.max(size.z, 0.3)),
        0x88a0c8, centre.x, centre.y, centre.z, wrapper,
      );
      result = {};
      notes.add(`${part.name}: this model could not load. Showing a simple shape.`);
    } else if (!custom && !part.hasModel) {
      simple(T, shapes, wrapper, position);
    }

    const set = (on, level = 1) => {
      if (result.set) result.set(on, level);
      if (result.led) {
        result.led.material.color.setHex(on ? 0xff2a2a : 0x441111);
        result.led.material.emissive.setHex(on ? 0xff2a2a : 0x000000);
      }
    };
    if (role(part) === "output") set(true);
    controls[item.id] = { set, wheel: result.wheel || null, wrapper, custom: !!custom && !failed };
  }

  hideUnattachedTrafficLamps(root);
  return { root, controls, notes: [...notes] };
}

export function disposeObject(object) {
  // Custom models share geometry with the cache. Dispose only built-in shapes.
  const shared = new Set();
  object.traverse((o) => {
    if (o.userData.customModel) o.traverse((child) => shared.add(child));
  });
  object.traverse((o) => {
    if (shared.has(o)) return;
    o.geometry?.dispose();
    for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
      m.map?.dispose();
      m.dispose();
    }
  });
}
