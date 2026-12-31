import { SENSOR_DEFS } from "../parts/sensor-defs.js";
import { registry } from "../parts/registry.js";

// Objects that can be placed in an edited world. Sizes are in centimetres.
// solid objects stop robots; flat objects and finish zones can be driven over.
export const OBJECTS = {
  box: { name: "Box", shape: "box", width: 8, depth: 8, height: 8, solid: true },
  wall: { name: "Wall", shape: "box", width: 24, depth: 3, height: 8, solid: true },
  cone: { name: "Cone", shape: "circle", width: 5, depth: 5, height: 6, solid: true },
  tree: { name: "Tree", shape: "circle", width: 6, depth: 6, height: 16, solid: true },
  building: { name: "Building", shape: "box", width: 14, depth: 12, height: 22, solid: true },
  ball: { name: "Ball", shape: "circle", width: 6, depth: 6, height: 6, solid: true, pushable: true },
  goal: { name: "Soccer goal", shape: "goal", width: 24, depth: 6, height: 10, solid: true },
  road: { name: "Road piece", shape: "box", width: 30, depth: 22, height: 0.1, solid: false },
  finish: { name: "Finish zone", shape: "box", width: 14, depth: 14, height: 0.15, solid: false, finish: true },
  ultrasonic: { name: "Ultrasonic sensor", shape: "box", width: 4.5, depth: 3, height: 5.8, solid: true, sensor: true },

  // Things that sensors can notice. "glow" is the height the light, heat or sound comes from.
  "gas-leak": { name: "Pretend gas leak", shape: "circle", width: 9, depth: 9, height: 7, solid: false, source: "gas" },
  lamp: { name: "Lamp", shape: "circle", width: 5, depth: 5, height: 15, solid: true, source: "light", glow: 9 },
  flame: { name: "Pretend flame", shape: "circle", width: 7, depth: 7, height: 10, solid: true, source: "flame", glow: 7 },
  "clap-button": { name: "Clap button", shape: "box", width: 7, depth: 7, height: 9, solid: true, source: "sound", glow: 8 },
  person: { name: "Walking person", shape: "circle", width: 6, depth: 6, height: 20, solid: true, source: "person", glow: 12 },

  // Ramps lift the car. Distance sensors look over them.
  ramp: { name: "Gentle ramp", shape: "box", width: 30, depth: 26, height: 5, solid: false, terrain: "ramp" },
  "steep-ramp": { name: "Steep ramp", shape: "box", width: 30, depth: 16, height: 9, solid: false, terrain: "ramp" },
  platform: { name: "Platform", shape: "box", width: 30, depth: 24, height: 5, solid: false, terrain: "flat" },
  hill: { name: "Hill", shape: "circle", width: 48, depth: 48, height: 4.5, solid: false, terrain: "hill" },

  // Walls and scenery. "fixed" walls stay where the world puts them on the programming page.
  "room-wall": { name: "Room wall", shape: "box", width: 24, depth: 3, height: 18, solid: true, fixed: true },
  "maze-wall": { name: "Maze wall", shape: "box", width: 30, depth: 2, height: 12, solid: true, fixed: true },
  barrel: { name: "Barrel", shape: "circle", width: 7, depth: 7, height: 10, solid: true },
  tank: { name: "Storage tank", shape: "circle", width: 14, depth: 14, height: 20, solid: true },
  machine: { name: "Machine", shape: "box", width: 18, depth: 12, height: 16, solid: true },
  sofa: { name: "Sofa", shape: "box", width: 24, depth: 11, height: 16, solid: true },
  bed: { name: "Bed", shape: "box", width: 20, depth: 28, height: 16, solid: true },
  cupboard: { name: "Cupboard", shape: "box", width: 18, depth: 8, height: 22, solid: true },
  "kitchen-unit": { name: "Kitchen unit", shape: "box", width: 26, depth: 9, height: 17, solid: true },
  plant: { name: "Plant", shape: "circle", width: 6, depth: 6, height: 17, solid: true },
  statue: { name: "Statue", shape: "circle", width: 9, depth: 9, height: 22, solid: true },
  "display-case": { name: "Display case", shape: "box", width: 14, depth: 12, height: 17, solid: true },
  "stop-sign": { name: "Stop sign", shape: "circle", width: 4, depth: 4, height: 17, solid: true },
  "left-sign": { name: "Turn left sign", shape: "circle", width: 4, depth: 4, height: 17, solid: true },
  "right-sign": { name: "Turn right sign", shape: "circle", width: 4, depth: 4, height: 17, solid: true },
  "park-sign": { name: "Parking sign", shape: "circle", width: 4, depth: 4, height: 17, solid: true },
};

// Width, depth and height of each sensor on its stand.
const SENSOR_SIZES = {
  tcrt5000: [2.4, 4.2, 2.4],
  "ir-obstacle": [2.4, 3.6, 3.7],
  "rplidar-a1": [7.4, 10, 5.5],
  "esp32-cam": [3.8, 3.6, 7.3],
  "rcwl-0516": [3.8, 3.6, 5],
  "mpu6050": [2.4, 3.6, 3.3],
  "ttp223-touch": [2.4, 3.6, 3.3],
  "flame-sensor": [2.4, 3.6, 3.7],
  "sound-sensor": [2.4, 3.6, 3.8],
  "mq2-gas": [2.4, 3.6, 5],
  "rain-sensor": [6.6, 5.4, 3.9],
  "soil-moisture": [2.4, 6, 12.3],
  "hc-sr501": [3.8, 3.6, 5.8],
  "dht11": [2.4, 3.6, 4.7],
  "ldr": [2.4, 3.6, 4],
};
for (const [id, [width, depth, height]] of Object.entries(SENSOR_SIZES)) {
  if (registry.includes(id)) OBJECTS[id] = { name: SENSOR_DEFS[id].name, shape: "box", width, depth, height, solid: true, sensor: true };
}
