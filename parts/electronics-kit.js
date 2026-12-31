import { addReflections } from "./component-light.js";
import { ELECTRONICS } from "./electronics-defs.js";
import { electronicsModels } from "./model-registry.js";

const carRacks = new WeakMap();

// Raise the electronics platform above any taller parts already on the car.
export function fitCarElectronics(T, root) {
  root.updateMatrixWorld(true);
  const racks = root.children.filter((c) => carRacks.has(c));
  if (!racks.length) return;
  let y = Math.max(...racks.map((c) => carRacks.get(c).y));
  const obstacles = [];
  for (const child of root.children) {
    if (carRacks.has(child)) continue;
    child.traverseVisible((o) => {
      if (o.userData.boxes) {
        // Joined models keep the size of each piece.
        for (const b of o.userData.boxes) obstacles.push(b.clone().applyMatrix4(o.matrixWorld));
      } else if (o.isMesh) {
        const box = new T.Box3().setFromObject(o);
        if (!box.isEmpty()) obstacles.push(box);
      }
    });
  }
  for (const rack of racks) {
    const r = carRacks.get(rack);
    for (const b of obstacles) {
      if (b.max.x > r.x - r.w / 2 && b.min.x < r.x + r.w / 2
        && b.max.z > r.z - r.d / 2 && b.min.z < r.z + r.d / 2) {
        y = Math.max(y, b.max.y + 0.8);
      }
    }
  }
  for (const rack of racks) carRacks.get(rack).brackets(y);
  root.updateMatrixWorld(true);
}

export async function loadElectronics(part) {
  const file = part === "led" || part === "resistor" ? "detail.js" : "model.js";
  return import(new URL(`./${part}/${file}`, import.meta.url).href);
}

// Places a model so that one of its pins sits at a given point.
function placeAtPin(T, parent, model, pinName, target) {
  const pin = model.pins.find((x) => x.name === pinName);
  model.object.scale.setScalar(5);
  model.object.position.set(
    target.x - pin.position.x * 5,
    target.y - pin.position.y * 5,
    target.z - pin.position.z * 5,
  );
  parent.add(model.object);
}

export function composeElectronics(T, part, mods, colour = "red") {
  const main = mods[part].createModel(T);
  const object = new T.Group();
  object.name = ELECTRONICS[part].name;
  main.object.scale.setScalar(5);
  object.add(main.object);
  const model = { part, object, main, led: part === "led" ? main : null, resistor: part === "resistor" ? main : null };
  const all = [main];

  if (part === "breadboard") {
    // The example circuit from the breadboard wiring table.
    const hole = (name) => main.pins.find((x) => x.name === name).position.clone().multiplyScalar(5);
    const led = mods.led.createModel(T);
    const resistor = mods.resistor.createModel(T);
    placeAtPin(T, object, led, "Anode (+)", hole("b5"));
    placeAtPin(T, object, resistor, "Lead 1", hole("a1"));
    model.led = led;
    model.resistor = resistor;
    all.push(led, resistor);
  } else if (part === "led" || part === "resistor") {
    // Show the series circuit: the LED always needs its resistor.
    const other = part === "led" ? "resistor" : "led";
    const extra = mods[other].createModel(T);
    extra.object.scale.setScalar(5);
    if (part === "led") {
      model.resistor = extra;
      main.object.position.x = -0.9;
      extra.object.position.x = 0.45;
    } else {
      model.led = extra;
      main.object.position.x = -0.45;
      extra.object.position.x = 0.9;
    }
    object.add(extra.object);
    all.push(extra);
  }
  model.led?.controls.setColor(colour);
  model.led?.controls.setOn(false);
  addReflections(T, object);
  model.dispose = () => all.forEach((m) => m.dispose());
  electronicsModels.set(object, model);
  return model;
}

export async function createElectronics(T, part, colour) {
  const needed = new Set([part]);
  if (part === "breadboard" || part === "led" || part === "resistor") {
    needed.add("led");
    needed.add("resistor");
  }
  const mods = {};
  for (const id of needed) mods[id] = await loadElectronics(id);
  return composeElectronics(T, part, mods, colour);
}

// A low platform in centimetres.
export function electronicsStand(T, model) {
  const g = new T.Group();
  const [w, d] = ELECTRONICS[model.part].size;
  const width = Math.max(1.2, w + 0.3), depth = Math.max(1.2, d + 0.3);
  const mat = new T.MeshStandardMaterial({ color: 0x555b63 });
  const base = new T.Mesh(new T.BoxGeometry(width, 0.3, depth), mat);
  base.position.y = 0.15;
  g.add(base);
  model.object.position.y = 0.3;
  g.add(model.object);
  return g;
}

export async function drawElectronics(T, parent, item, mount, base) {
  const model = await createElectronics(T, item.part, item.colour || mount?.colour || "red");
  const position = mount?.position || [0, 0, 0];
  if (base === "robot-car") {
    const S = 3.6;
    const [w, d] = ELECTRONICS[item.part].size;
    const mat = new T.MeshStandardMaterial({ color: 0x555b63 });
    const add = (x, y, z, sx, sy, sz) => {
      const m = new T.Mesh(new T.BoxGeometry(sx, sy, sz), mat);
      m.position.set(x, y, z);
      m.name = "electronicsBracket";
      parent.add(m);
    };
    const [x, , z] = position;
    const deck = 2.02 * S;
    const brackets = (y) => {
      for (const child of [...parent.children]) {
        if (child.name === "electronicsBracket") {
          parent.remove(child);
          child.geometry.dispose();
        }
      }
      add(x, y - 0.1, z, Math.max(1.2, w + 0.2), 0.2, Math.max(1.2, d + 0.2));
      // Side posts carry the upper platform and keep the controller board clear.
      const side = x < 0 ? -1 : 1;
      const outer = side * 1.85 * S;
      const rear = -2.35 * S;
      const h = Math.max(0.2, y - 0.2 - deck);
      add((x + outer) / 2, y - 0.35, z, Math.abs(x - outer) + 0.3, 0.3, 0.3);
      add(outer, y - 0.35, (z + rear) / 2, 0.3, 0.3, Math.abs(z - rear) + 0.3);
      add(outer, deck + h / 2, rear, 0.35, h, 0.35);
      add(side * 1.6 * S, deck + 0.1, rear, 0.5 * S + 0.35, 0.2, 0.35);
      model.object.position.set(x, y, z);
    };
    brackets(position[1]);
    parent.add(model.object);
    carRacks.set(parent, { brackets, y: position[1], x, z, w: Math.max(1.2, w + 0.2), d: Math.max(1.2, d + 0.2) });
  } else {
    const stand = electronicsStand(T, model);
    stand.scale.setScalar(base === "arm-base" ? 0.14 : base === "traffic-light-pole" ? 0.35 : 1);
    stand.position.set(...position);
    parent.add(stand);
  }
  return model;
}
