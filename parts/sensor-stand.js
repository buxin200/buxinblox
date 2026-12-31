import { sensorModels } from "./model-registry.js";
import { joinSensor } from "./sensor-kit.js";
import { createShapes } from "../js/sim/shapes.js";

// A stand measured in centimetres. The rear support leaves the sensor's view clear.
export function sensorStand(T, part, createModel) {
  const g = new T.Group();
  const shapes = createShapes(T, g);
  const down = part === "tcrt5000";
  const height = down ? 1.3 : part === "rplidar-a1" ? 0.3 : 3;
  const width = part === "rplidar-a1" ? 7.4 : part === "rain-sensor" ? 6.6
    : part === "rcwl-0516" || part === "esp32-cam" || part === "hc-sr501" ? 3.8 : 2.4;
  const depth = part === "rplidar-a1" ? 10 : part === "soil-moisture" ? 6 : part === "rain-sensor" ? 5.4 : 3.6;
  const colour = 0x555b63;
  const add = (w, h, d, x, y, z) => {
    const m = shapes.add(shapes.box(w, h, d), colour, x, y, z, g);
    m.name = "sensorBracket";
  };
  if (down) {
    // Hold the line sensor from behind so it can look straight down.
    add(width, 0.2, 1.2, 0, 0.1, -2.8);
    add(0.5, height + 0.3, 0.4, 0, (height + 0.3) / 2, -2.8);
    add(0.5, 0.2, 1.6, 0, height + 0.3, -2.1);
  } else if (part === "rplidar-a1") {
    add(width, 0.3, depth, 0, 0.15, 0);
  } else {
    add(width, 0.3, depth, 0, 0.15, -0.3);
    add(0.7, height - 0.3, 0.7, 0, (height - 0.3) / 2 + 0.15, -1.2);
    add(width, 0.2, depth - 0.6, 0, height - 0.1, -0.3);
  }
  const model = createModel(T);
  joinSensor(T, model);
  model.object.scale.setScalar(5);
  model.object.position.y = height;
  sensorModels.set(model.object, model);
  g.add(model.object);
  return { object: g, model };
}
