import { createShapes } from "./shapes.js";
import { loadPart } from "../core/packages.js";
import { assembleRobot } from "../core/robot.js";
import { loadGlb, partModelUrl } from "./glb.js";
import { registry as projects } from "../../projects/registry.js";
import { createMainView, disposeAll, sharedRenderer } from "./view3d.js";

const COLOUR = {
  boards: 0x00878f,
  sensors: 0x1565c0,
  motors: 0x222222,
  drivers: 0xc62828,
  outputs: 0xff4444,
  power: 0x3d8b4f,
  structure: 0x1f6fd1,
  robots: 0x0a73e8,
};

const FAILED = "This model could not load. Showing a simple shape.";

function simpleShape(T, shapes, category) {
  const group = new T.Group();
  const colour = COLOUR[category] ?? 0x88a0c8;
  if (category === "motors") {
    const wheel = shapes.add(shapes.cylinder(1.4, 1.4, 0.8), colour, 0, 1.4, 0, group);
    wheel.rotation.z = Math.PI / 2;
  } else if (category === "outputs") {
    shapes.add(shapes.sphere(1.1, 24, 16), colour, 0, 1.2, 0, group);
  } else if (category === "sensors") {
    shapes.add(shapes.box(1.6, 0.4, 2.4), colour, 0, 0.4, 0, group);
  } else if (category === "boards") {
    shapes.add(shapes.box(5.2, 0.3, 3.6), colour, 0, 0.3, 0, group);
  } else {
    shapes.add(shapes.box(3.2, 1.6, 2.4), colour, 0, 0.8, 0, group);
  }
  return group;
}

// Returns a wrapper whose model is centred on x and z and sits on y = 0.
function fitModel(T, object, size = 6) {
  object.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(object);
  if (box.isEmpty()) throw new Error("Empty model");
  const dim = box.getSize(new T.Vector3());
  const centre = box.getCenter(new T.Vector3());
  const scale = size / Math.max(dim.x, dim.y, dim.z, 0.001);
  const inner = new T.Group();
  inner.add(object);
  inner.scale.setScalar(scale);
  inner.position.set(-centre.x * scale, -box.min.y * scale, -centre.z * scale);
  const wrapper = new T.Group();
  wrapper.add(inner);
  return wrapper;
}

function frame(T, cam, orbit, object) {
  object.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(object);
  if (box.isEmpty()) return;
  const sphere = box.getBoundingSphere(new T.Sphere());
  const radius = Math.max(sphere.radius, 0.1);
  const vertical = (cam.fov * Math.PI) / 180;
  const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * cam.aspect);
  const distance = (radius / Math.sin(Math.min(vertical, horizontal) / 2)) * 1.05;
  const direction = new T.Vector3(1.1, 0.8, 1.6).normalize();
  cam.near = Math.max(0.01, distance / 100);
  cam.far = Math.max(200, distance * 20);
  cam.updateProjectionMatrix();
  cam.position.copy(sphere.center).addScaledVector(direction, distance);
  orbit.target.copy(sphere.center);
  orbit.minDistance = radius * 0.6;
  orbit.maxDistance = distance * 3;
  orbit.update();
}

function makeContext(T) {
  const group = new T.Group();
  const root = new T.Group();
  const wheels = new T.Group();
  const leds = new T.Group();
  root.add(wheels, leds);
  group.add(root);
  const host = { T, root, wheels, leds, sensorBar: false };
  return { T, scene: group, shapes: createShapes(T, group), host };
}

function objects(ctx) {
  const found = new Set();
  ctx.scene.traverse((o) => found.add(o));
  return found;
}

function newObjects(ctx, before) {
  const added = [];
  ctx.scene.traverse((o) => {
    if (!before.has(o) && (!o.parent || before.has(o.parent))) added.push(o);
  });
  return added;
}

function bounds(T, list) {
  const box = new T.Box3();
  for (const o of list) {
    o.updateMatrixWorld(true);
    box.expandByObject(o);
  }
  return box;
}

async function buildPart(ctx, part, instance, robot) {
  const mod = await import(new URL(`../../parts/${part.id}/model.js`, import.meta.url).href);
  if (!mod.build) throw new Error("No model");
  if (part.id === "led" && instance.detailed) {
    const result = mod.build(ctx, instance, robot, ctx.host);
    result.set?.(true);
    return result;
  }
  // The board models read their host from the third argument.
  const result = part.category === "boards" && ["board-uno", "board-nano", "board-esp32"].includes(part.id)
    ? mod.build(ctx, instance, ctx.host)
    : mod.build(ctx, instance, robot, ctx.host);
  result?.set?.(true);
  return result || {};
}

async function drawPart(ctx, part, instance, robot, inRobot = false) {
  const { T, host } = ctx;
  let failed = false;
  let glb = null;
  try {
    const url = partModelUrl(part);
    glb = url ? await loadGlb(url) : null;
    if (glb) {
      const wrapped = fitModel(T, glb);
      if (!inRobot) {
        host.root.add(wrapped);
        return "";
      }
      glb = wrapped;
    }
  } catch (e) {
    failed = true;
    glb = null;
  }

  const before = objects(ctx);
  let original = [];
  // Resistors added automatically to existing LEDs are listed in the wiring.
  const automaticResistor = inRobot && part.id === "resistor" && !instance.mountPoint;
  if (automaticResistor) return "";
  if (part.hasModel && (!failed || inRobot)) {
    try {
      await buildPart(ctx, part, instance, robot);
    } catch (e) {
      failed = true;
    }
    original = newObjects(ctx, before);
  }

  if (!inRobot) {
    if (!failed && original.some((o) => !bounds(T, [o]).isEmpty())) return "";
    for (const o of original) o.parent?.remove(o);
    host.root.add(simpleShape(T, ctx.shapes, part.category));
    return failed ? FAILED : "";
  }

  if (!failed && !glb) return "";

  const box = bounds(T, original);
  if (!glb && !failed) return "";
  // Keep the traffic light's loose board hidden, as in the project itself.
  if (part.category === "boards" && !instance.mountPoint) return "";

  for (const o of original) o.visible = false;
  let replacement;
  if (glb) {
    const size = box.isEmpty() ? 3 : Math.max(...box.getSize(new T.Vector3()).toArray());
    replacement = fitModel(T, glb, size);
  } else {
    replacement = simpleShape(T, ctx.shapes, part.category);
    if (!box.isEmpty()) replacement = fitModel(T, replacement, Math.max(...box.getSize(new T.Vector3()).toArray()));
  }
  if (!box.isEmpty()) {
    const centre = box.getCenter(new T.Vector3());
    replacement.position.set(centre.x, box.min.y, centre.z);
  } else if (instance.mountPoint) {
    replacement.position.set(...instance.mountPoint.position);
  } else if (!part.hasModel && !failed && glb) {
    // A part without a built-in model has no visible place in the robot.
    return "";
  }
  host.root.add(replacement);
  return failed ? FAILED : "";
}

async function robotForPart(part) {
  const chassis = part.id === "robot-car" ? part : await loadPart("robot-car").catch(() => null);
  return { parts: { "robot-car": chassis, [part.id]: part } };
}

async function drawRobot(ctx, robotId) {
  const { T, host } = ctx;
  const robot = await assembleRobot(robotId);

  // A whole-robot model can be declared in the robot file or in its project.
  const urls = [];
  if (robot.glb) urls.push(new URL(`../../robots/${robot.glb}`, import.meta.url).href);
  for (const entry of projects) {
    if (!entry?.packaged) continue;
    if (entry.id !== "traffic-light") continue;
    const { default: project } = await import(new URL(`../../projects/${entry.id}/project.js`, import.meta.url).href);
    if (project.robot === robotId && project.model?.file) {
      urls.push(new URL(`../../projects/${entry.id}/${project.model.file}`, import.meta.url).href);
    }
  }
  for (const url of urls) {
    try {
      const glb = await loadGlb(url);
      if (glb) {
        host.root.add(fitModel(T, glb, 16));
        return { text: "" };
      }
    } catch (e) {
      host.root.add(simpleShape(T, ctx.shapes, "robots"));
      return { text: FAILED };
    }
  }

  if (robot.parts["robot-car"]) {
    const { buildCar } = await import("../../parts/robot-car/assembly.js");
    const items = robot.instances.filter((i) => i.mount).map((i) => ({
      mount: i.mount.point, part: i.part, colour: i.colour,
    }));
    const drawn = await buildCar(T, items, robot.parts);
    host.root.add(drawn.root);
    return { text: drawn.notes.join("\n") };
  }

  const mounts = {};
  for (const instance of robot.instances) {
    for (const mount of robot.parts[instance.part].mounts || []) {
      mounts[`${instance.id}.${mount.id}`] = mount;
    }
  }
  const order = [...robot.instances].sort((a, b) => {
    const rank = (p) => (robot.parts[p.part].category === "structure" ? 0 : 1);
    return rank(a) - rank(b);
  });
  let text = "";
  for (const instance of order) {
    const part = { ...robot.parts[instance.part], id: instance.part };
    const mountPoint = instance.mount ? mounts[`${instance.mount.on}.${instance.mount.point}`] : null;
    const note = await drawPart(ctx, part, { ...instance, mountPoint }, robot, true);
    if (note) text = note;
  }
  return { text };
}

export function createPreview(container) {
  const T = window.THREE;
  const unavailable = () => {
    container.textContent = "3D could not load. Check your internet and refresh.";
    return { async show() { return { text: "" }; }, destroy() {} };
  };
  if (!T) return unavailable();

  const scene = new T.Scene();
  scene.background = new T.Color(0xf5f8fe);
  const cam = new T.PerspectiveCamera(40, 1, 0.1, 200);
  let renderer;
  try {
    renderer = sharedRenderer();
  } catch (e) {
    return unavailable();
  }
  container.append(renderer.domElement);
  const orbit = new T.OrbitControls(cam, renderer.domElement);
  orbit.enableDamping = true;
  scene.add(new T.HemisphereLight(0xffffff, 0x557744, 0.95));
  const sun = new T.DirectionalLight(0xffffff, 0.55);
  sun.position.set(5, 10, 8);
  scene.add(sun);

  const view = createMainView({ container, scene, cam, update: () => orbit.update() });

  let token = 0;
  const clear = () => {
    [...scene.children].forEach((child) => {
      if (!child.isLight) {
        scene.remove(child);
        disposeAll(child);
      }
    });
  };

  return {
    async show(item) {
      const mine = ++token;
      clear();
      // Each selection builds in its own group, so a slow earlier load cannot mix models.
      const ctx = makeContext(T);
      let note;
      try {
        if (item.kind === "robot") {
          note = await drawRobot(ctx, item.id);
        } else {
          const robot = await robotForPart(item);
          const instance = {
            id: item.id,
            part: item.id,
            side: "left",
            colour: item.colours ? Object.keys(item.colours)[0] : "red",
            mountPoint: { position: [0, 1.2, 0] },
            ...(item.id === "led" ? { detailed: true } : {}),
          };
          note = { text: await drawPart(ctx, item, instance, robot) };
        }
      } catch (e) {
        ctx.scene.clear();
        ctx.scene.add(simpleShape(T, ctx.shapes, item.category));
        note = { text: FAILED };
      }
      if (mine !== token) {
        disposeAll(ctx.scene);
        return null;
      }
      view.resize();
      scene.add(ctx.scene);
      frame(T, cam, orbit, ctx.scene);
      return note;
    },
    destroy() {
      token++;
      view.close();
      orbit.dispose();
      clear();
    },
  };
}
