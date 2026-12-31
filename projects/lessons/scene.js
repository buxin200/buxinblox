import { ELECTRONICS } from "../../parts/electronics-defs.js";
import { SENSOR_DEFS } from "../../parts/sensor-defs.js";
import { createElectronics } from "../../parts/electronics-kit.js";
import { joinSensor } from "../../parts/sensor-kit.js";
import { isExtraSensor } from "../../parts/sensor-defs.js";
import { mountOf } from "./helpers.js";
import { createSceneWires } from "./wires3d.js";

export async function prepareScene(project, parts) {
  const T = window.THREE;
  const lesson = project.lesson;
  const root = new T.Group();
  root.userData.sensorRobot = true;
  const items = {};
  const materials = new Map();

  const mat = (color, extra = {}) => {
    const key = color + JSON.stringify(extra);
    if (!materials.has(key)) materials.set(key, new T.MeshStandardMaterial({ color, roughness: 0.75, ...extra }));
    return materials.get(key);
  };
  const group = (parent, x = 0, y = 0, z = 0) => {
    const g = new T.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };
  const mesh = (geometry, color, x, y, z, parent = root, extra = {}) => {
    const m = new T.Mesh(geometry, mat(color, extra));
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const box = (w, h, d, color, x, y, z, parent = root, extra = {}) =>
    mesh(new T.BoxGeometry(w, h, d), color, x, y + h / 2, z, parent, extra);
  const cyl = (rt, rb, h, color, x, y, z, parent = root, extra = {}) =>
    mesh(new T.CylinderGeometry(rt, rb, h, 24), color, x, y + h / 2, z, parent, extra);
  const ball = (r, color, x, y, z, parent = root, extra = {}) =>
    mesh(new T.SphereGeometry(r, 20, 14), color, x, y, z, parent, extra);

  function place(holder, object, x, y, z, scale = 1) {
    const inner = new T.Group();
    inner.add(object);
    holder.add(inner);
    holder.updateMatrixWorld(true);
    const b = new T.Box3().setFromObject(object);
    if (!b.isEmpty()) {
      const c = b.getCenter(new T.Vector3());
      inner.position.set(-c.x, -b.min.y, -c.z);
    }
    holder.scale.setScalar(scale);
    holder.position.set(x, y, z);
    root.add(holder);
    return holder;
  }

  // Load the same models that the parts library uses.
  const sceneParts = [...project.built.parts];
  if (lesson.parts.includes("traffic-light-pole")) sceneParts.push({ mount: "pole", part: "traffic-light-pole" });
  for (const item of sceneParts) {
    if (lesson.car) break;
    const holder = new T.Group();
    holder.userData.mount = item.mount;
    let object = null;
    let model = null;
    if (ELECTRONICS[item.part] && item.mount.startsWith("elec-")) {
      model = await createElectronics(T, item.part, item.colour || "red");
      object = model.object;
    } else if (item.part === "led") {
      continue;
    } else {
      const mod = await import(new URL(`../../parts/${item.part}/model.js`, import.meta.url).href);
      model = mod.createModel(T);
      if (isExtraSensor(item.part)) joinSensor(T, model);
      object = model.object;
      object.scale.setScalar(5);
    }
    const scale = item.part.startsWith("board-") ? 1.5 : ["button", "switch"].includes(item.part) ? 3 : 1.8;
    place(holder, object, 0, 0, 0, scale);
    items[item.part] = { holder, model };
    items[item.mount] = items[item.part];
  }

  const k = {
    T, root, items, group, mesh, box, cyl, ball, project, lesson,
    state: {},
    updates: [],
    movable: null,
    camera: { center: [0, 7, 0], size: 48 },
    at(part, x, y, z, ry = 0, scale = null) {
      const it = items[part];
      if (!it) return null;
      it.holder.position.set(x, y, z);
      it.holder.rotation.y = ry;
      if (scale !== null) it.holder.scale.setScalar(scale);
      return it.holder;
    },
    elec(part) { return project.electronics?.find((c) => c.part === part)?.state; },
    value(id) {
      const c = lesson.controls.find((x) => x.id === id);
      if (!c) return 0;
      if (c.sensor) {
        const s = project.extraSensors?.find((x) => x.part === c.sensor);
        return s ? s.envValues[c.key] : c.value;
      }
      if (c.input) return project.electronics?.find((x) => x.part === c.input)?.state?.input || 0;
      return k.state[id] ?? c.value;
    },
  };

  for (const c of lesson.controls) k.state[c.id] = c.value;

  k.person = (color = 0x1565c0, height = 14) => {
    const g = new T.Group();
    const s = height / 14;
    const body = group(g);
    body.scale.setScalar(s);
    cyl(0.8, 0.8, 5, 0x26364d, -1, 0, 0, body);
    cyl(0.8, 0.8, 5, 0x26364d, 1, 0, 0, body);
    box(1.7, 0.8, 2.5, 0x222222, -1, 0, 0.3, body);
    box(1.7, 0.8, 2.5, 0x222222, 1, 0, 0.3, body);
    cyl(1.8, 2.1, 4.8, color, 0, 4.8, 0, body);
    const left = cyl(0.65, 0.6, 4.5, color, -2.6, 5, 0, body);
    const right = cyl(0.65, 0.6, 4.5, color, 2.6, 5, 0, body);
    left.rotation.z = -0.12;
    right.rotation.z = 0.12;
    ball(1.65, 0xd9a77c, 0, 11.5, 0, body);
    const hair = mesh(new T.SphereGeometry(1.7, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0x3b2a20, 0, 11.8, 0, body);
    hair.rotation.x = -0.2;
    root.add(g);
    return g;
  };

  k.car = (color = 0xd84343, parent = root) => {
    const g = new T.Group();
    parent.add(g);
    box(8, 2.6, 14, color, 0, 1.5, 0, g, { metalness: 0.2, roughness: 0.4 });
    box(6.6, 2.5, 7.2, 0x334b5c, 0, 4.1, -0.6, g, { metalness: 0.2, roughness: 0.2 });
    box(6.8, 0.5, 6.4, color, 0, 6.6, -0.6, g);
    for (const x of [-4, 4]) for (const z of [-4.3, 4.3]) {
      const w = mesh(new T.CylinderGeometry(1.6, 1.6, 1.2, 20), 0x222222, x, 1.6, z, g);
      w.rotation.z = Math.PI / 2;
    }
    for (const x of [-2.6, 2.6]) {
      box(1.6, 0.8, 0.2, 0xfff4c2, x, 2.8, 7, g);
      box(1.6, 0.8, 0.2, 0x8e1b1b, x, 2.8, -7, g);
    }
    return g;
  };

  k.tree = (x, z, h = 16, parent = root) => {
    const g = group(parent, x, 0, z);
    cyl(h * 0.06, h * 0.09, h * 0.55, 0x795538, 0, 0, 0, g);
    ball(h * 0.3, 0x3f8f45, 0, h * 0.65, 0, g);
    ball(h * 0.23, 0x4fa34e, h * 0.18, h * 0.55, h * 0.08, g);
    ball(h * 0.22, 0x367d3e, -h * 0.17, h * 0.55, -h * 0.04, g);
    return g;
  };

  k.room = (wall = 0xe8dfcf, floor = 0xb58b62) => {
    box(64, 1, 46, floor, 0, -1, 0);
    for (let i = -5; i <= 5; i++) box(0.12, 0.03, 46, 0x9e7652, i * 5.5, 0, 0);
    box(64, 34, 1, wall, 0, 0, -23);
    box(1, 34, 46, wall, -32, 0, 0);
    box(64, 1.5, 0.4, 0xf5f1e8, 0, 0, -22.3);
    box(0.4, 1.5, 46, 0xf5f1e8, -31.3, 0, 0);
  };

  k.outdoor = (ground = 0x78a95b) => {
    box(76, 1, 58, ground, 0, -1, 0);
  };

  k.table = (w = 52, d = 18, z = 10, h = 2) => {
    box(w, h, d, 0x8d6543, 0, 0, z);
    for (let i = 0; i < 4; i++) box(w - 1, 0.03, 0.1, 0x795536, 0, h, z - d / 2 + (i + 0.5) * d / 4);
    return h;
  };

  // Controller and remaining components on a workbench in front of the scene.
  k.bench = (positions = {}, z = 14) => {
    k.benchZ = z;
    const h = k.table(58, 13, z, 1.5);
    const list = ["board", ...lesson.parts].filter((p, i, a) => a.indexOf(p) === i);
    const resolved = list.map((p) => p === "board" ? project.built.parts.find((x) => parts[x.part]?.category === "boards")?.part : p);
    const front = resolved.filter((p) => !positions[p] && p !== "traffic-light-pole");
    front.forEach((p, i) => {
      const x = front.length === 1 ? 0 : -22 + (44 * i) / (front.length - 1);
      k.at(p, x, h, z);
    });
    for (const [p, pos] of Object.entries(positions)) k.at(p === "board" ? resolved[0] : p, ...pos);
    return h;
  };

  // The wires, breadboard and board model all follow the shared connection list.
  let wireOptions = null;
  k.wires = (options = {}) => { wireOptions = options; };

  k.powerSupply = (x, y, z) => {
    const g = group(root, x, y, z);
    box(6, 2.5, 4, 0x30343b, 0, 0, 0, g);
    box(4, 0.05, 2.5, 0xe8e8e8, 0, 2.5, 0, g);
    cyl(0.4, 0.4, 0.5, 0xd32f2f, -1.5, 2.5, 1.5, g);
    cyl(0.4, 0.4, 0.5, 0x111111, 1.5, 2.5, 1.5, g);
    k.posts = {
      ...k.posts,
      "supply5v|+": new T.Vector3(x - 1.5, y + 3, z + 1.5),
      "supply5v|GND": new T.Vector3(x + 1.5, y + 3, z + 1.5),
    };
    return g;
  };

  // Tilt the flat LCD up so its screen faces the viewer.
  k.tiltLCD = () => {
    const it = items.lcd;
    if (!it) return;
    const inner = it.holder.children[0];
    const pivot = new T.Group();
    it.holder.remove(inner);
    pivot.add(inner);
    pivot.rotation.x = 0.65;
    it.holder.add(pivot);
    root.updateMatrixWorld(true);
    const b = new T.Box3().setFromObject(pivot);
    pivot.position.y += (it.holder.position.y - b.min.y) / it.holder.scale.y;
  };

  k.rain = (control = "rain") => {
    const drops = [];
    const geometry = new T.CylinderGeometry(0.08, 0.08, 1.4, 5);
    for (let i = 0; i < 160; i++) {
      const d = new T.Mesh(geometry, mat(0x6fa8dc, { transparent: true, opacity: 0.75 }));
      d.position.set(-35 + Math.random() * 70, Math.random() * 35, -27 + Math.random() * 54);
      root.add(d);
      drops.push(d);
    }
    const clouds = new T.Group();
    root.add(clouds);
    for (const [x, z] of [[-20, -18], [0, -22], [22, -16]]) {
      for (let j = 0; j < 4; j++) {
        const c = ball(4 + (j % 2), 0x77808c, x + j * 3.5 - 5, 36 + (j % 2) * 1.5, z, clouds);
        c.scale.y = 0.6;
      }
    }
    k.updates.push((dt) => {
      const v = k.value(control);
      clouds.visible = v > 0;
      drops.forEach((d, i) => {
        d.visible = i < drops.length * v / 100;
        d.position.y -= dt * 35;
        if (d.position.y < 0) d.position.y = 35;
      });
    });
  };

  k.light = (part, color = 0xffd36b) => {
    const it = items[part];
    const light = new T.PointLight(color, 0, 45, 1);
    if (it) {
      light.position.copy(it.holder.position);
      light.position.y += 5;
    }
    root.add(light);
    (k.lights ||= {})[part] = light;
    k.updates.push(() => { light.intensity = k.elec(part)?.on ? 0.8 : 0; });
    return light;
  };

  k.sky = (factor) => {
    if (!k.scene) return;
    const f = Math.max(0, Math.min(1, factor));
    k.hemi.intensity = 0.18 + 0.92 * f;
    k.sun.intensity = 0.08 + 0.72 * f;
    k.scene.background.copy(new T.Color(0x101a33)).lerp(new T.Color(0xaedcff), f);
  };

  const { importSite } = await import("../../js/account/content.js");
  const builder = (await importSite(`projects/lessons/scenes/${lesson.id}.js`)).default;
  await builder(k);
  if (wireOptions) {
    k.updateWires = await createSceneWires(k, place, wireOptions);
    await k.updateWires();
  }
  return k;
}

export function buildLessonModel(k, context) {
  const { T, scene, view } = context;
  k.scene = scene;
  scene.add(k.root);
  if (k.carRoot) scene.add(k.carRoot);
  const lights = scene.children.filter((o) => o.isLight);
  k.hemi = lights.find((o) => o.isHemisphereLight);
  k.sun = lights.find((o) => o.isDirectionalLight);
  view.cam.far = 1000;
  view.cam.near = 0.5;

  const home = () => {
    const c = new T.Vector3(...k.camera.center);
    const aspect = Math.max(view.container.clientWidth / Math.max(1, view.container.clientHeight), 0.3);
    view.cam.aspect = aspect;
    const vertical = T.MathUtils.degToRad(view.cam.fov);
    const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * aspect);
    const distance = k.camera.size / (2 * Math.tan(Math.min(vertical, horizontal) / 2));
    const dir = new T.Vector3(...(k.camera.direction || [0.35, 0.55, 1])).normalize();
    view.cam.position.copy(c).addScaledVector(dir, distance);
    view.cam.updateProjectionMatrix();
    view.orbit.target.copy(c);
    view.orbit.update();
  };

  k.home = home;

  // Drag the movable object sideways in the 3D view.
  const canvas = view.renderer.domElement;
  const ray = new T.Raycaster();
  let dragging = false;
  const pointer = (e) => {
    const r = canvas.getBoundingClientRect();
    return new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  };
  const hit = (e) => {
    ray.setFromCamera(pointer(e), view.cam);
    return ray.intersectObject(k.movable.object, true).length > 0;
  };
  canvas.addEventListener("pointerdown", (e) => {
    if (k.movable && hit(e)) {
      dragging = true;
      view.orbit.enabled = false;
      canvas.setPointerCapture?.(e.pointerId);
      e.stopImmediatePropagation();
    } else if (k.onClick) {
      ray.setFromCamera(pointer(e), view.cam);
      k.onClick(ray);
    }
  }, true);
  canvas.addEventListener("pointermove", (e) => {
    if (!dragging || !k.movable) return;
    ray.setFromCamera(pointer(e), view.cam);
    const plane = new T.Plane(new T.Vector3(0, 1, 0), 0);
    const p = ray.ray.intersectPlane(plane, new T.Vector3());
    if (p) k.movable.drag(p);
  });
  const end = () => {
    if (dragging) {
      dragging = false;
      view.orbit.enabled = true;
    }
  };
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);

  let framed = false;
  let last = performance.now();
  const model = {
    robot: k.carRoot ? k.project.motion : null,
    clock: k.clock,
    resetPosition: k.resetPosition,
    writePin(pin, on, level = 1) { k.writePin?.(pin, on, level, context.settings); },
    reset() { k.reset?.(); },
    start() { k.start?.(); },
    resetView: home,
    update() {
      if (!framed && view.container.clientWidth) {
        framed = true;
        home();
      }
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      for (const f of k.updates) f(dt, now);
    },
  };
  return model;
}

export { mountOf, SENSOR_DEFS };
