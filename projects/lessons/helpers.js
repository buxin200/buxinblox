import { numberShadow, wait, foreverProgram, chain } from "../../js/blocks/program.js";
import { ELECTRONICS } from "../../parts/electronics-defs.js";
import { SENSOR_DEFS } from "../../parts/sensor-defs.js";

export { wait, foreverProgram };

const safe = (s) => String(s).replace(/[^a-zA-Z0-9_]/g, "_");
const value = (v) => typeof v === "number" ? numberShadow(v) : { block: v };

const CAR_PLACES = { ultrasonic: "front-distance", "ir-obstacle": "front-ir", "rplidar-a1": "lidar", "esp32-cam": "camera" };

export function mountOf(part) {
  if (CAR_PLACES[part]) return CAR_PLACES[part];
  if (ELECTRONICS[part]) return "elec-" + part;
  if (SENSOR_DEFS[part]) return "env-" + part;
  return part;
}

export const E = (part, kind) => `bb_elec_${part}_${kind}_robot_${safe(mountOf(part))}`;
export const S = (part, kind, mount = mountOf(part)) => ({ type: `bb_sensor_${SENSOR_DEFS[part].key}_${kind}_robot_${safe(mount)}` });
export const button = () => ({ type: E("button", "on") });
export const toggle = () => ({ type: E("switch", "on") });
export const on = (part, state = true) => ({ type: E(part, "switch"), fields: { V: state ? "HIGH" : "LOW" } });
export const lamp = (colour, state = true) => ({ type: `built_out_${colour}_in`, fields: { V: state ? "HIGH" : "LOW" } });
export const servo = (angle) => ({ type: E("servo", "angle"), inputs: { N: value(angle) } });
export const lcd = (line, text) => ({ type: E("lcd", "text"), fields: { LINE: String(line), TEXT: text } });
export const lcdNumber = (line, v) => ({ type: E("lcd", "number"), fields: { LINE: String(line) }, inputs: { N: value(v) } });
export const distance = () => ({ type: "bb_ultra_distance_front_distance" });
export const closer = (cm) => ({ type: "bb_ultra_closer_front_distance", inputs: { N: value(cm) } });
export const move = (mode) => ({ type: "built_move_" + mode });
export const speed = (value) => ({ type: "built_speed", inputs: { S: numberShadow(value) } });

export function iff(condition, yes, no = null) {
  const inputs = { IF0: { block: condition } };
  if (yes?.length) inputs.DO0 = { block: chain(yes) };
  if (no) inputs.ELSE = { block: chain(no) };
  return { type: "controls_if", ...(no ? { extraState: { hasElse: true } } : {}), inputs };
}

export const both = (a, b) => ({ type: "logic_operation", fields: { OP: "AND" }, inputs: { A: { block: a }, B: { block: b } } });
export const either = (a, b) => ({ type: "logic_operation", fields: { OP: "OR" }, inputs: { A: { block: a }, B: { block: b } } });
export const not = (a) => ({ type: "logic_negate", inputs: { BOOL: { block: a } } });
export const random = (from, to) => ({ type: "bb_random", inputs: { A: value(from), B: value(to) } });
export const math = (op, a, b) => ({ type: "math_arithmetic", fields: { OP: op }, inputs: { A: value(a), B: value(b) } });
export const get = (name) => ({ type: "variables_get", fields: { VAR: { id: name } } });
export const set = (name, v) => ({ type: "variables_set", fields: { VAR: { id: name } }, inputs: { VALUE: value(v) } });
export const change = (name, v) => ({ type: "math_change", fields: { VAR: { id: name } }, inputs: { DELTA: value(v) } });

// A program that sets things up once and then repeats. names: the variables it uses.
export function carProgram(first, repeat, names = []) {
  const program = foreverProgram(repeat);
  const start = program.blocks.blocks[0];
  if (first.length) start.next.block = chain([...first, start.next.block]);
  if (names.length) program.variables = names.map((name) => ({ name, id: name }));
  return program;
}

// Wait for a random time, given in tenths of a second.
export const waitRandom = (from, to) => ({ type: "wait", inputs: { S: value(math("DIVIDE", random(from, to), 10)) } });

// Drive around. Near an obstacle, and once in a while, go back and turn by a random amount.
// The second reason helps because sound can bounce away from a wall that is met at an angle.
export const explore = (cm = 22, often = 60) => iff(either(closer(cm), compare("GT", get("steps"), often)),
  [move("backward"), wait(0.3), move("left"), waitRandom(4, 9), set("steps", 0)],
  [move("forward"), change("steps", 1), wait(0.05)]);

export const compare = (op, a, b) => ({ type: "logic_compare", fields: { OP: op }, inputs: { A: value(a), B: value(b) } });

// [uno/nano pin, ESP32 pin]
export const pins = (part, uno, esp32) => {
  const signal = ELECTRONICS[part]?.signals[0] || SENSOR_DEFS[part]?.signals[0];
  return { [`${mountOf(part)}.${signal.pin}`]: [uno, esp32] };
};
// The motor driver pins that every car project uses.
export const drivePins = {
  "driver.ena": [5, 25], "driver.in1": [8, 26], "driver.in2": [9, 27],
  "driver.enb": [6, 32], "driver.in3": [10, 33], "driver.in4": [11, 13],
};
export const lcdPins = { "elec-lcd.SDA": [18, 21], "elec-lcd.SCL": [19, 22] };
export const ultraPins = { "front-distance.trig": [7, 16], "front-distance.echo": [4, 17] };
