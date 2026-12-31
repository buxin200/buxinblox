import { OBJECTS } from "./object-sizes.js";
import { SENSOR_DEFS } from "../parts/sensor-defs.js";
import { ultrasonicModels } from "../parts/model-registry.js";

export { OBJECTS };

const sensors = new Map(); // Sensor id -> createModel
let stand = null;
let scenery = null; // The models in scenery.js, loaded only for worlds that use them.
const BASIC = ["box", "wall", "cone", "tree", "building", "ball", "goal", "road", "finish"];

// Loads the models that a world needs. Call it before makeObject.
export async function prepareObjects(types) {
  const needed = [...new Set(types)].filter((id) => OBJECTS[id]?.sensor && !sensors.has(id));
  if (needed.some((id) => SENSOR_DEFS[id]) && !stand) stand = (await import("../parts/sensor-stand.js")).sensorStand;
  if (!scenery && types.some((id) => OBJECTS[id] && !OBJECTS[id].sensor && !BASIC.includes(id))) scenery = (await import("./scenery.js")).SCENERY;
  await Promise.all(needed.map(async (id) => {
    sensors.set(id, (await import(new URL(`../parts/${id}/model.js`, import.meta.url).href)).createModel);
  }));
}

export function makeObject(T, shapes, type) {
  const g = new T.Group();
  const { add, box: B, cylinder: C, sphere: S } = shapes;
  const a = (geometry, colour, x, y, z) => add(geometry, colour, x, y, z, g);

  if (scenery?.[type]) {
    scenery[type](T, g);
    return g;
  }
  if (type === "box") {
    a(B(8, 8, 8), 0xc98b4b, 0, 4, 0);
    a(B(8.1, 1, 8.1), 0x9b6433, 0, 4, 0);
    a(B(1.6, 8.1, 8.1), 0x9b6433, 0, 4, 0);
  } else if (type === "wall") {
    a(B(24, 8, 3), 0x6f86b8, 0, 4, 0);
    a(B(24.2, 0.8, 3.2), 0x4d6294, 0, 8, 0);
  } else if (type === "cone") {
    a(B(5, 0.6, 5), 0xe85d04, 0, 0.3, 0);
    a(C(0.5, 2.2, 5.5), 0xf97316, 0, 3.2, 0);
    a(C(1.05, 1.45, 1.2), 0xffffff, 0, 3.2, 0);
  } else if (type === "tree") {
    a(C(1, 1.3, 7), 0x7a5230, 0, 3.5, 0);
    a(S(4.5, 16, 12), 0x2f7d32, 0, 10.5, 0);
    a(S(3, 16, 12), 0x3f9a43, 0, 14, 0);
  } else if (type === "building") {
    a(B(14, 22, 12), 0xb8c7da, 0, 11, 0);
    a(B(15, 1, 13), 0x71839e, 0, 22.5, 0);
    for (const y of [5, 11, 17]) for (const x of [-4, 0, 4]) {
      a(B(2, 3, 0.2), 0x4b6f9e, x, y, 6.05);
      a(B(2, 3, 0.2), 0x4b6f9e, x, y, -6.05);
    }
  } else if (type === "ball") {
    a(S(3, 20, 16), 0xffffff, 0, 3, 0);
    for (const [x, y, z] of [[0, 2.8, 0], [2.8, 0, 0], [-2.8, 0, 0], [0, 0, 2.8], [0, 0, -2.8]]) {
      a(S(0.9, 10, 8), 0x222222, x, 3 + y, z);
    }
  } else if (type === "goal") {
    a(C(0.5, 0.5, 10), 0xffffff, -12, 5, 3);
    a(C(0.5, 0.5, 10), 0xffffff, 12, 5, 3);
    a(B(25, 1, 1), 0xffffff, 0, 10, 3);
    a(B(24, 0.4, 0.4), 0x8a94a8, 0, 0.2, -3);
    for (let x = -12; x <= 12; x += 4) a(B(0.25, 10, 0.25), 0x9aa3ad, x, 5, -3);
    for (let y = 2; y <= 10; y += 2) a(B(24, 0.25, 0.25), 0x9aa3ad, 0, y, -3);
  } else if (type === "ultrasonic") {
    // A fixed stand holds the sensor above the floor, facing +Z.
    a(B(3.4, 0.3, 2.4), 0x555b63, 0, 0.15, 0);
    a(B(0.8, 2.5, 0.8), 0x555b63, 0, 1.5, 0);
    a(B(3.4, 0.3, 2.4), 0x555b63, 0, 2.85, 0);
    const sensor = sensors.get(type)?.(T);
    if (sensor) {
      sensor.object.scale.setScalar(5);
      sensor.object.position.y = 3;
      ultrasonicModels.set(sensor.object, sensor);
      g.add(sensor.object);
    }
  } else if (sensors.has(type)) {
    g.add(stand(T, type, sensors.get(type)).object);
  } else if (type === "road") {
    a(B(30, 0.08, 22), 0x4b5058, 0, 0.05, 0);
    for (const x of [-10, 0, 10]) a(B(5, 0.1, 0.8), 0xffffff, x, 0.11, 0);
  } else if (type === "finish") {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      a(B(3.5, 0.12, 3.5), (i + j) % 2 ? 0xffffff : 0x14265c, -5.25 + i * 3.5, 0.08, -5.25 + j * 3.5);
    }
    a(C(0.25, 0.25, 12), 0x333333, 7, 6, -7);
    a(B(5, 3, 0.3), 0x15803d, 4.5, 10.5, -7);
  }
  g.traverse((o) => {
    if (o.isMesh && OBJECTS[type] && !OBJECTS[type].solid) {
      o.material.polygonOffset = true;
      o.material.polygonOffsetFactor = -1;
      o.material.polygonOffsetUnits = -2;
    }
  });
  return g;
}
