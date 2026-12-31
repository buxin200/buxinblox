// The one connection list. The diagram, pin table, 3D wires, blocks, checks and
// Arduino comments all read the list made here.
import { loadCatalogParts, attached, motorLinks, role, clone, family } from "./builder.js";
import { ELECTRONICS } from "../../parts/electronics-defs.js";
import { SENSOR_DEFS } from "../../parts/sensor-defs.js";
import { BOARD_LAYOUT, silkPin, powerPin } from "./board-pins.js";
import { breadboardPlan } from "./breadboard-plan.js";

export { breadboardPlan };

const SIGNAL_COLOURS = [
  "#0a73e8", "#15803d", "#c2410c", "#7c3aed", "#0891b2", "#be185d",
  "#854d0e", "#4338ca", "#4d7c0f", "#a21caf", "#0f766e", "#b45309",
];
export const BOARD_SHORT = { uno: "Uno", nano: "Nano", nanoold: "Nano", esp32: "ESP32" };

// Modules whose printed pins or behaviour differ between makers.
const CHECK_MODULE = {
  "ir-line": "pin order and output level differ between makers",
  tcrt5000: "pin order differs between makers",
  "ir-obstacle": "pin order differs between makers",
  ldr: "pin order differs between makers",
  dht11: "three-pin modules use different pin orders",
  "hc-sr501": "the pin names may be under the white cap",
  "soil-moisture": "pin order differs between makers",
  "rain-sensor": "pin order differs between makers",
  "mq2-gas": "pin order differs between makers",
  "sound-sensor": "pin order differs between makers",
  "flame-sensor": "pin order differs between makers",
  "ttp223-touch": "pin order differs between makers",
  mpu6050: "pin order and supply voltage differ between makers",
  relay: "some modules turn on with HIGH, and some need more than 3.3 V on IN",
  lcd: "the I2C address is 0x27 on some modules and 0x3F on others",
  npn: "the order of the three legs differs between transistor types",
  shifter: "the pin order and width differ between makers",
};

// Pins in the order used on the 3D models. Unused pins are listed too.
const PINS = {
  ultrasonic: ["VCC", "TRIG", "ECHO", "GND"],
  led: ["Long leg (+)", "Short leg (−)"],
  resistor: ["lead 1", "lead 2"],
  npn: ["Collector", "Base", "Emitter"],
  buzzer: ["+", "−"],
  button: ["A1", "A2", "B1", "B2"],
  switch: ["1", "COM", "3"],
  lcd: ["GND", "VCC", "SDA", "SCL"],
  pot: ["End 1", "Wiper", "End 2"],
  relay: ["VCC", "GND", "IN", "NO", "COM", "NC"],
  servo: ["Brown (GND)", "Red (+)", "Orange (signal)"],
  "ir-line": ["VCC", "GND", "OUT"],
  l298n: ["12V", "GND", "5V", "ENA", "IN1", "IN2", "IN3", "IN4", "ENB", "OUT1", "OUT2", "OUT3", "OUT4"],
  motor: ["A", "B"],
  battery: ["+", "−"],
  supply: ["+", "GND"],
};
export const pinsOfPart = (part) => PINS[part] || SENSOR_DEFS[part]?.pins.map((p) => p.name) || [];

// Pin name used in labels. The board drawing shows the printed text.
export function pinName(board, pin) {
  if (pin === null || pin === undefined || pin === "" || Number(pin) < 0) return "no pin";
  const n = Number(pin);
  if (board === "esp32") return silkPin(board, n);
  if (n >= 14) return `A${n - 14}`;
  return `D${n}`;
}

export const endText = (e) => `${e.name} ${e.pin}`.trim();
export const labelOf = (c) => `${endText(c.from)} → ${endText(c.to)}`;
export const isWire = (c) => c.kind !== "note";

const number = (v) => (v === null || v === undefined || v === "" || Number(v) < 0 ? null : Number(v));

function circuit(board, { amps = 1 } = {}) {
  const esp = board === "esp32";
  const wires = [];
  const notes = [];
  const supplies = new Map();
  let resistors = 0;
  let group = "";

  const add = (from, to, type, extra = {}) => wires.push({ from, to, type, group, kind: "wire", ...extra });
  const c = {
    board, esp, wires, notes,
    start(id) { group = id; },
    end: (item, pin, extra = {}) => ({ id: item.id, name: item.name, pin, part: item.kind || item.part, group: item.id, ...extra }),
    add,
    power: (kind, to) => add({ supply: kind }, to, kind === "GND" ? "ground" : "power"),
    unused: (from, reason = "Leave unconnected") => notes.push({
      from, to: { id: "none", name: reason, pin: "" }, type: "none", kind: "note", group,
    }),
    // One wire from a board signal pin.
    signal(item, name, to, extra = {}) {
      const s = item.sig?.[name] || {};
      const pin = number(s.pin);
      const what = `${item.name} ${extra.signal || to.pin}`;
      const problem = s.unsupported ? `${item.name} needs an ESP32. ${BOARD_SHORT[board]} cannot run it.`
        : pin === null ? `${what} has no pin. Choose a free pin for it.` : "";
      add(
        { id: "board", name: BOARD_SHORT[board], pin: s.unsupported ? "needs ESP32" : pinName(board, pin), gpio: s.unsupported ? null : pin },
        to, s.direction === "input" ? "input" : "signal",
        {
          pin: s.unsupported ? null : pin, key: s.key || `${item.id}.${name}`, setting: s.setting || "",
          signalKind: s.kind || "digital", direction: s.direction || "output",
          signalName: extra.signal || to.pin, missing: problem,
          share: s.kind === "i2c" ? String(name).toUpperCase() : "",
        },
      );
    },
    resistor(ohms, purpose) {
      const id = `R${++resistors}`;
      const text = ohms >= 1000 ? `${ohms / 1000} kΩ` : `${ohms} Ω`;
      const g = group;
      return (lead) => ({ id, name: `${id} (${text})`, pin: `lead ${lead}`, part: "resistor", ohms, purpose, onBoard: true, group: g });
    },
    helper(kind, name, extra = {}) {
      const g = group;
      return (pin, more = {}) => ({ id: `${g}-${kind}`, name, pin, part: kind, onBoard: true, group: g, ...extra, ...more });
    },
    // Separate power supplies. Each one shares its ground with the board.
    supply(id = "supply5v", name = "Separate 5 V supply", purpose = `5 V, ${amps} A or more`) {
      if (!supplies.has(id)) {
        supplies.set(id, {
          plus: { id, name, pin: "+", part: "supply", purpose, source: id, group: id },
          gnd: { id, name, pin: "GND", part: "supply", purpose, ground: true, group: id },
        });
      }
      return supplies.get(id);
    },
    supplies,
  };
  return c;
}

// 1 kΩ from the 5 V output to the pin, then 2 kΩ from that pin to GND: 3.3 V.
function divider(c, item, name, output) {
  const r1 = c.resistor(1000, `${item.name} ${output.pin} voltage divider`);
  const r2 = c.resistor(2000, `${item.name} ${output.pin} voltage divider`);
  const key = item.sig?.[name]?.key || `${item.id}.${name}`;
  c.add(output, r1(1), "input", { key });
  c.signal(item, name, r1(2), { signal: output.pin });
  c.add(r1(2), r2(1), "input", { key });
  c.power("GND", r2(2));
}

// Two-way level shifter between a 3.3 V side and a 5 V side.
function shifter(c, item, lines, partIsHigh) {
  const s = c.helper("shifter", "Level shifter", { purpose: `${item.name} I2C, 3.3 V to 5 V` });
  lines.forEach(({ name, end }, i) => {
    const key = item.sig?.[name]?.key || `${item.id}.${name}`;
    c.signal(item, name, s(`${partIsHigh ? "LV" : "HV"}${i + 1}`), { signal: name });
    c.add(s(`${partIsHigh ? "HV" : "LV"}${i + 1}`), end, item.sig?.[name]?.direction === "input" ? "input" : "signal", { key });
  });
  c.power("3V3", s("LV"));
  c.power("5V", s("HV"));
  c.power("GND", s("GND"));
}

function ledCircuit(c, item, signal, led, ohms) {
  const r = c.resistor(ohms || 220, led("").name);
  const key = item.sig?.[signal]?.key || `${item.id}.${signal}`;
  c.signal(item, signal, r(1), { signal: "Long leg (+)" });
  c.add(r(2), led("Long leg (+)"), "signal", { key });
  c.power("GND", led("Short leg (−)", { ground: true }));
}

const onBoardPart = (c, item) => (pin, extra = {}) => c.end(item, pin, { onBoard: true, ...extra });

const GENERATORS = {
  led(c, item) {
    ledCircuit(c, item, "in", item.loose ? onBoardPart(c, item) : (pin, extra) => c.end(item, pin, extra), item.ohms);
  },
  resistor(c, item) {
    const led = { id: `${item.id}-led`, name: "LED", part: "led" };
    ledCircuit(c, item, "a", (pin, extra = {}) => ({ ...c.end(led, pin, { onBoard: true, ...extra }), group: item.id }), item.ohms);
  },
  breadboard(c, item) {
    // The example circuit built on the 3D breadboard, hole by hole.
    const led = { id: `${item.id}-led`, name: "LED", part: "led" };
    const holes = { "Long leg (+)": "b5", "Short leg (−)": "b6" };
    const r = c.resistor(item.ohms || 220, "LED");
    const key = item.sig?.e1?.key || `${item.id}.e1`;
    const l = (pin, extra = {}) => ({ ...c.end(led, pin, { onBoard: true, hole: holes[pin], ...extra }), group: item.id });
    c.signal(item, "e1", { ...r(1), hole: "a1", jumper: "e1" }, { signal: "e1" });
    c.add({ ...r(2), hole: "a5" }, l("Long leg (+)"), "signal", { key });
    c.power("GND", l("Short leg (−)", { ground: true, jumper: "a6" }));
  },
  button(c, item) {
    const e = onBoardPart(c, item);
    c.signal(item, "A1", e("A1"));
    c.power("GND", e("B1", { ground: true }));
    c.unused(e("A2"), "Leave unconnected (joined to A1 inside)");
    c.unused(e("B2"), "Leave unconnected (joined to B1 inside)");
  },
  switch(c, item) {
    c.signal(item, "COM", c.end(item, "COM"));
    c.power("GND", c.end(item, "1", { ground: true }));
    c.unused(c.end(item, "3"));
  },
  buzzer(c, item) {
    const key = item.sig?.IN?.key || `${item.id}.IN`;
    const q = c.helper("npn", "NPN transistor", { purpose: `Switches the ${item.name.toLowerCase()}` });
    const r = c.resistor(1000, `${item.name} transistor base`);
    c.power(c.esp ? "3V3" : "5V", c.end(item, "+"));
    c.signal(item, "IN", r(1), { signal: "signal" });
    c.add(r(2), q("Base"), "signal", { key });
    c.add(q("Collector"), c.end(item, "−"), "signal", { key });
    c.power("GND", q("Emitter", { ground: true }));
  },
  lcd(c, item) {
    c.power("5V", c.end(item, "VCC"));
    c.power("GND", c.end(item, "GND", { ground: true }));
    const ends = ["SDA", "SCL"].map((name) => ({ name, end: c.end(item, name, { volts: 5 }) }));
    if (c.esp) shifter(c, item, ends, true);
    else for (const { name, end } of ends) c.signal(item, name, end);
  },
  pot(c, item) {
    c.power(c.esp ? "3V3" : "5V", c.end(item, "End 2"));
    c.power("GND", c.end(item, "End 1", { ground: true }));
    c.signal(item, "Wiper", c.end(item, "Wiper", { volts: 5, follows: "End 2" }));
  },
  relay(c, item) {
    const load = { id: `${item.id}-load`, name: "Low-voltage load", part: "load" };
    const supply = { id: `${item.id}-supply`, name: "Load supply", part: "load-supply", purpose: "Low voltage only" };
    c.power("5V", c.end(item, "VCC"));
    c.power("GND", c.end(item, "GND", { ground: true }));
    c.signal(item, "IN", c.end(item, "IN"));
    c.add(c.end(supply, "+", { source: supply.id, purpose: supply.purpose }), c.end(item, "COM"), "power");
    c.add(c.end(item, "NO"), c.end(load, "+"), "power");
    c.add(c.end(supply, "−", { purpose: supply.purpose }), c.end(load, "−"), "ground", { isolated: true });
    c.unused(c.end(item, "NC"));
  },
  servo(c, item) {
    const s = item.supply ? c.supply(...item.supply) : c.supply();
    c.add(s.plus, c.end(item, "Red (+)", { motorPower: true }), "power");
    c.add(s.gnd, c.end(item, "Brown (GND)", { ground: true }), "ground");
    c.signal(item, item.signal || "Orange", c.end(item, "Orange (signal)"));
  },
  ultrasonic(c, item) {
    c.power("5V", c.end(item, "VCC"));
    c.power("GND", c.end(item, "GND", { ground: true }));
    c.signal(item, "trig", c.end(item, "TRIG"));
    const echo = c.end(item, "ECHO", { volts: 5 });
    if (c.esp) divider(c, item, "echo", echo);
    else c.signal(item, "echo", echo);
  },
  "ir-line"(c, item) {
    c.power(c.esp ? "3V3" : "5V", c.end(item, "VCC"));
    c.power("GND", c.end(item, "GND", { ground: true }));
    c.signal(item, "out", c.end(item, "OUT", { volts: 5, follows: "VCC" }));
  },
  l298n(c, item) {
    for (const name of ["ena", "in1", "in2", "in3", "in4", "enb"]) {
      if (item.sig?.[name]) c.signal(item, name, c.end(item, name.toUpperCase()));
    }
    c.power("GND", c.end(item, "GND", { ground: true }));
    if (item.battery) {
      const b = (pin, extra) => ({ ...c.end(item.battery, pin, { purpose: "For the motors only", ...extra }) });
      c.add(b("+", { source: item.battery.id }), c.end(item, "12V", { motorPower: true }), "power");
      c.add(b("−", { ground: true }), c.end(item, "GND", { ground: true }), "ground");
    } else {
      c.add({ id: "battery", name: "Battery", pin: "+", part: "battery", purpose: "Not added yet", group: "battery" },
        c.end(item, "12V", { motorPower: true }), "power", { missing: "The motor driver has no battery. Add a battery pack." });
    }
    for (const m of item.motors || []) {
      const motor = { id: m.id, name: m.name, part: "motor" };
      c.add(c.end(item, m.outputs[0]), c.end(motor, "A", { motorPower: true }), "motor");
      c.add(c.end(item, m.outputs[1]), c.end(motor, "B", { motorPower: true }), "motor");
    }
    c.unused(c.end(item, "5V"));
  },
};

function sensor(c, item) {
  const d = SENSOR_DEFS[item.part];
  const supply = d.externalPower ? c.supply() : null;
  const vcc = d.pins.find((p) => p.kind === "power")?.name;
  const lines = [];
  for (const p of d.pins) {
    if (p.kind === "unused") {
      const why = item.part === "esp32-cam" ? "Only for uploading its own program" : "Leave unconnected";
      c.unused(c.end(item, p.name), why);
    } else if (p.kind === "power") {
      if (supply) c.add(supply.plus, c.end(item, p.name), "power");
      else c.power(d.only33 || (c.esp && d.dualVoltage) ? "3V3" : "5V", c.end(item, p.name));
    } else if (p.kind === "ground") {
      if (item.part === "mpu6050" && p.name === "AD0") c.power(item.index === 1 ? "3V3" : "GND", c.end(item, p.name));
      else if (supply) c.add(supply.gnd, c.end(item, p.name, { ground: true }), "ground");
      else c.power("GND", c.end(item, p.name, { ground: true }));
    } else {
      const s = d.signals.find((x) => x.pin === p.name);
      if (!s) continue;
      const out = s.direction !== "output";
      const end = c.end(item, p.name, out ? { volts: d.outputVolts, ...(d.dualVoltage ? { follows: vcc } : {}) } : {});
      if (item.part === "mpu6050" && !c.esp) lines.push({ name: p.name, end });
      else if (item.part === "mq2-gas" && c.esp) divider(c, item, p.name, end);
      else c.signal(item, p.name, end);
    }
  }
  if (lines.length) shifter(c, item, lines, false);
}

function wirePart(c, item) {
  c.start(item.id);
  if (GENERATORS[item.part]) GENERATORS[item.part](c, item);
  else if (SENSOR_DEFS[item.part]) sensor(c, item);
}

// Chooses rails, places parts on the breadboard, then names and colours wires.
function finish(c, items) {
  const { board } = c;
  for (const s of c.supplies.values()) {
    c.start(s.gnd.id);
    c.power("GND", s.gnd);
  }
  const wires = c.wires;
  const layout = BOARD_LAYOUT[board];
  const printed = [...layout.left, ...layout.right, ...layout.bottom];
  const label = { GND: "GND", "5V": powerPin(board, "5v"), "3V3": powerPin(board, "3v3") };
  const uses = (kind) => wires.filter((w) => w.from.supply === kind).length;
  const pinsFor = (kind) => printed.filter((x) => x === label[kind]).length;
  const kinds = ["5V", "3V3", "GND"];
  const useBoard = wires.some((w) => w.from.onBoard || w.to.onBoard) || kinds.some((k) => uses(k) > pinsFor(k));
  const rail = {};
  for (const k of kinds) if (uses(k) > pinsFor(k) || (useBoard && uses(k) > 1)) rail[k] = true;
  const shifted = wires.some((w) => w.to.part === "shifter");
  const where = { GND: "bottom-", "3V3": "bottom+", "5V": rail["3V3"] || shifted ? "top+" : "bottom+" };
  const volts = { GND: "GND", "5V": "5 V", "3V3": "3.3 V" };
  const boardEnd = (kind) => ({ id: "board", name: BOARD_SHORT[board], pin: label[kind], supply: kind });
  const railEnd = (kind, n = 1) => ({
    id: `bb${n}`, name: n > 1 ? `Breadboard ${n}` : "Breadboard", part: "breadboard", rail: where[kind], bb: n, supply: kind,
    pin: `${where[kind].startsWith("top") ? "top" : "bottom"} ${kind === "GND" ? "−" : "+"} rail (${volts[kind]})`,
  });

  const list = [];
  for (const k of kinds) {
    if (rail[k]) list.push({ from: boardEnd(k), to: railEnd(k), type: k === "GND" ? "ground" : "power", kind: "wire", group: "rails" });
  }
  for (const w of wires) {
    list.push(w.from.supply ? { ...w, from: rail[w.from.supply] ? railEnd(w.from.supply) : boardEnd(w.from.supply), supply: w.from.supply } : w);
  }

  // Long circuits continue on another breadboard, with its rails linked.
  const first = breadboardPlan(list);
  for (let n = 2; n <= (first?.boards || 1); n++) {
    const needed = new Set();
    list.forEach((w, i) => {
      if (w.from.rail && w.to.onBoard && first.boardOf(w.to.id) === n) {
        needed.add(w.supply);
        list[i] = { ...w, from: railEnd(w.supply, n) };
      }
    });
    const links = [...needed].map((k) => ({ from: railEnd(k), to: railEnd(k, n), type: k === "GND" ? "ground" : "power", kind: "wire", group: "rails" }));
    list.splice(list.findIndex((w) => w.group !== "rails"), 0, ...links);
  }

  const keys = [...new Set(list.filter((w) => w.key).map((w) => w.key))];
  const colour = (w) => {
    if (w.type === "power") return "#d62828";
    if (w.type === "ground") return "#1f2937";
    if (w.type === "motor") return /[13]$/.test(w.from.pin) ? "#c77700" : "#8a5a00";
    return SIGNAL_COLOURS[Math.max(0, keys.indexOf(w.key)) % SIGNAL_COLOURS.length];
  };
  const seen = new Map();
  const slots = {};
  const out = [...list, ...c.notes].map((w) => {
    let id = `${w.to.id}.${w.to.pin}<${w.from.id}${w.from.id === "board" ? "" : "." + w.from.pin}`;
    if (seen.has(id)) { seen.set(id, seen.get(id) + 1); id += "#" + seen.get(id); } else seen.set(id, 1);
    const item = {
      pin: null, key: "", setting: "", share: "", missing: "", signalName: "", ...w, id,
      from: { ...w.from }, to: { ...w.to },
      colour: w.kind === "note" ? "#64748b" : colour(w),
    };
    if (item.from.id === "board" && item.from.supply) {
      const s = item.from.supply;
      item.from.slot = slots[s] = (slots[s] ?? -1) + 1;
    }
    const part = [item.from, item.to].find((e) => CHECK_MODULE[e.part]);
    item.uncertain = !!part && w.kind !== "note";
    item.label = w.kind === "note" ? `${endText(w.from)}: ${w.to.name}` : labelOf(item);
    item.breadboard = "";
    return item;
  });
  const plan = breadboardPlan(out);
  if (plan) for (const w of out) w.breadboard = plan.text.get(w.id) || "";
  if (items) out.parts = items.map((i) => i.id);
  return out;
}

const AMPS = { "rplidar-a1": 1, "esp32-cam": 1, servo: 1, "mq2-gas": 0.2 };
function build(board, items) {
  const amps = Math.max(1, Math.ceil(items.reduce((n, i) => n + (i.supply ? 0 : AMPS[i.part] || 0), 0)));
  const c = circuit(board, { amps });
  const count = {};
  for (const i of items) count[i.name] = (count[i.name] || 0) + 1;
  for (const item of items) {
    if (count[item.name] > 1) item.name = `${item.name} (${item.label || item.id})`;
    wirePart(c, item);
  }
  return finish(c, items);
}

const CAR_MOTORS = [
  { id: "left-front-motor", name: "Left front motor", outputs: ["OUT1", "OUT2"] },
  { id: "left-rear-motor", name: "Left rear motor", outputs: ["OUT1", "OUT2"] },
  { id: "right-front-motor", name: "Right front motor", outputs: ["OUT3", "OUT4"] },
  { id: "right-rear-motor", name: "Right rear motor", outputs: ["OUT3", "OUT4"] },
];

function trafficItems(board, pinOf) {
  return [["red", "Red light", 12, 25], ["yellow", "Yellow light", 11, 26], ["green", "Green light", 10, 27]]
    .map(([id, name, uno, esp]) => ({
      id, name, part: "led",
      sig: { in: { pin: pinOf ? pinOf(id) : board === "esp32" ? esp : uno, key: id, setting: id, direction: "output" } },
    }));
}

function lineItems(board, pinOf) {
  const sig = (id, uno, esp, kind = "digital", direction = "output") =>
    ({ pin: pinOf ? pinOf(id) : board === "esp32" ? esp : uno, key: id, setting: id, kind, direction });
  return [
    { id: "left", name: "Left line sensor", part: "ir-line", sig: { out: sig("left", 2, 18, "digital", "input") } },
    { id: "right", name: "Right line sensor", part: "ir-line", sig: { out: sig("right", 3, 19, "digital", "input") } },
    {
      id: "driver", name: "L298N", part: "l298n", battery: { id: "battery", name: "Battery pack", part: "battery" }, motors: CAR_MOTORS,
      sig: {
        ena: sig("ena", 5, 25, "pwm"), in1: sig("in1", 8, 26), in2: sig("in2", 9, 27),
        in3: sig("in3", 10, 33), in4: sig("in4", 11, 13), enb: sig("enb", 6, 32, "pwm"),
      },
    },
  ];
}

const shortName = (a) => {
  if (a.part === "ultrasonic") return "HC-SR04";
  if (a.part === "l298n") return "L298N";
  if (a.mount.startsWith("elec-") && ELECTRONICS[a.part]) return ELECTRONICS[a.part].short;
  if (SENSOR_DEFS[a.part]) return SENSOR_DEFS[a.part].short;
  if (role(a.def) === "servo") return `${a.def.name} servo`;
  return a.label || a.def.name;
};

function robotItems(project, robot, parts, board) {
  const pins = robot.pins?.[family(board)] || {};
  const settings = project.config?.pins || [];
  const list = attached(robot, parts);
  const servoSupply = list.find((a) => a.part === "servo-power");
  const armServos = list.some((a) => role(a.def) === "servo");
  const supply = servoSupply || armServos
    ? [servoSupply?.mount || "servo-supply", "Servo power supply", "Regulated 5–6 V, 5 A or more"] : null;
  const battery = list.find((a) => role(a.def) === "power" && a.part !== "servo-power" && !a.mount.startsWith("elec-"));
  const links = motorLinks(robot, parts);
  const seen = {};
  const items = [];

  for (const a of list) {
    const r = role(a.def);
    if (r === "board" || r === "motor" || (r === "power" && !a.mount.startsWith("elec-"))) continue;
    const defs = ELECTRONICS[a.part] && a.mount.startsWith("elec-") ? ELECTRONICS[a.part].signals
      : a.part === "l298n" ? ["ena", "in1", "in2", "in3", "in4", "enb"].map((pin) => ({ pin, kind: /^en/.test(pin) ? "pwm" : "digital", direction: "output" }))
      : a.def.builder?.signals || [];
    const sig = {};
    for (const s of defs) {
      const key = `${a.mount}.${s.pin}`;
      if (a.part === "l298n" && !(key in pins) && !settings.some((p) => p.key === key)) continue;
      sig[s.pin] = {
        pin: pins[key] ?? null, key, kind: s.kind || "digital", direction: s.direction || "output",
        setting: settings.find((p) => p.key === key)?.name || "",
        unsupported: !!s.espOnly && board !== "esp32",
      };
    }
    const index = seen[a.part] = (seen[a.part] ?? -1) + 1;
    const options = project.electronics?.find((x) => x.mount === a.mount)?.options || {};
    const item = {
      id: a.mount, part: a.part, name: shortName(a), sig, index,
      label: String(a.label || a.mount).replace(/ (distance )?sensor$/i, "").toLowerCase(),
      ohms: Number(options.ohms) || undefined,
    };
    if (r === "servo") Object.assign(item, { part: "servo", signal: "signal", supply });
    else if (a.part === "servo" && servoSupply) item.supply = supply;
    if (a.part === "arm-power-light" || a.def.builder?.viaResistor) item.part = "led";
    if (a.part === "led" && a.mount.startsWith("elec-")) item.loose = true;
    if (a.part === "l298n") {
      item.battery = battery ? { id: battery.mount, name: "Battery pack", part: "battery" } : null;
      item.motors = links.filter((l) => l.driver?.mount === a.mount).flatMap((l) => {
        const outputs = l.channel.outputs.split(" and ");
        const side = l.side === "left" ? "Left" : "Right";
        return robot.base === "robot-car"
          ? ["front", "rear"].map((end) => ({ id: `${l.motor.mount}-${end}`, name: `${side} ${end} motor`, outputs }))
          : [{ id: l.motor.mount, name: l.motor.label, outputs }];
      });
    }
    items.push(item);
  }
  // Signals first, then the motor driver with its battery.
  items.sort((a, b) => (a.part === "l298n") - (b.part === "l298n"));
  items.unwired = links.filter((l) => !l.driver).map((l) => l.motor);
  items.noBoard = !list.some((a) => role(a.def) === "board");
  return items;
}

// Sensors placed in the world editor.
function worldItems(project, board, pinOf) {
  const groups = new Map();
  for (const p of project.config?.pins || []) {
    if (!p.worldSensor) continue;
    if (!groups.has(p.worldSensor)) {
      const suffix = p.part === "ultrasonic" ? / (Trig|Echo)$/i : new RegExp(` ${p.signal}$`);
      groups.set(p.worldSensor, { id: p.worldSensor, part: p.part, name: p.label.replace(suffix, ""), sig: {} });
    }
    const name = p.part === "ultrasonic" ? (p.signal === "trigger" ? "trig" : "echo") : p.signal;
    const def = SENSOR_DEFS[p.part]?.signals.find((s) => s.pin === name);
    groups.get(p.worldSensor).sig[name] = {
      pin: pinOf ? pinOf(p.name) : board === "esp32" ? p.esp32 : p.default,
      key: p.name, setting: p.name, kind: p.kind, direction: p.direction,
      unsupported: !!def?.espOnly && board !== "esp32",
    };
  }
  for (const s of project.extraSensors || []) {
    if (s.world && !groups.has(s.id) && !SENSOR_DEFS[s.part]?.signals.length) {
      groups.set(s.id, { id: s.id, part: s.part, name: s.label, sig: {} });
    }
  }
  return [...groups.values()];
}

function applyLivePins(robot, project, board, pinOf) {
  const next = clone(robot);
  next.board = board;
  const fam = family(board);
  next.pins ||= {};
  next.pins[fam] ||= {};
  if (!pinOf) return next;
  for (const p of project.config?.pins || []) {
    if (p.key) next.pins[fam][p.key] = number(pinOf(p.name));
  }
  return next;
}

export async function connectionsFor(project, board, pinOf = null) {
  if (!project) return [];
  let items = [];
  if (project.id === "traffic-light" && !project.built) items = trafficItems(board, pinOf);
  else if (project.id === "line-follower" && !project.built) items = lineItems(board, pinOf);
  else {
    const parts = project.catalog || await loadCatalogParts();
    const robot = project.built || project.wireRobot;
    if (robot) items = robotItems(project, applyLivePins(robot, project, board, pinOf), parts, board);
  }
  const { unwired = [], noBoard = false } = items;
  const all = [...items, ...worldItems(project, board, pinOf)];
  const list = build(board, all);
  for (const m of unwired) {
    list.push({
      id: `${m.mount}<driver`, from: { id: "driver", name: "Motor driver", pin: "not added", part: "l298n" },
      to: { id: m.mount, name: m.label, pin: "A", part: "motor", motorPower: true }, type: "motor", kind: "wire",
      pin: null, key: "", group: m.mount, colour: "#c77700", breadboard: "", label: `Motor driver → ${m.label}`,
      missing: `${m.label}: no motor driver is connected. Add an L298N motor driver.`,
    });
  }
  if (noBoard && list.length) list[0].missing ||= "This robot has no board. Add a board first.";
  return list;
}

// Example circuit for one part, used in the parts library.
export function connectionsForPart(partId, board) {
  const esp = board === "esp32";
  const signalsOf = (defs) => Object.fromEntries(defs.map((s) => [s.pin, {
    pin: s.preferred?.[esp ? "esp32" : "uno"] ?? null, kind: s.kind, direction: s.direction || "output",
    unsupported: !!s.espOnly && !esp,
  }]));
  const one = (part, name, sig, extra = {}) => build(board, [{ id: part, part, name, sig, ...extra }]);
  const line = lineItems(board, null);
  if (["l298n", "dc-motor", "battery-pack"].includes(partId)) return build(board, [line[2]]);
  if (partId === "ir-line") return build(board, [{ ...line[0], name: "Line sensor" }]);
  if (partId === "traffic-light-pole") return build(board, trafficItems(board, null));
  if (partId === "ultrasonic") {
    return one(partId, "HC-SR04", {
      trig: { pin: esp ? 16 : 7, direction: "output" }, echo: { pin: esp ? 17 : 4, direction: "input" },
    });
  }
  const servos = {
    "arm-turntable": ["Base turntable servo", 3, 25], "arm-upper": ["Upper arm servo", 5, 26],
    "arm-forearm": ["Forearm servo", 6, 27], "arm-wrist": ["Wrist servo", 9, 32], "arm-gripper": ["Gripper servo", 10, 33],
  };
  const armSupply = ["servo-supply", "Servo power supply", "Regulated 5–6 V, 5 A or more"];
  if (partId === "servo-power") {
    return build(board, Object.entries(servos).map(([id, [name, uno, e]]) => ({
      id, name, part: "servo", supply: armSupply, sig: { Orange: { pin: esp ? e : uno, direction: "output" } },
    })));
  }
  if (servos[partId]) {
    const [name, uno, e] = servos[partId];
    return one("servo", name, { Orange: { pin: esp ? e : uno, direction: "output" } }, { supply: armSupply });
  }
  if (partId === "arm-power-light") return one("led", "Power light", { in: { pin: esp ? 4 : 13, direction: "output" } });
  if (ELECTRONICS[partId]) return one(partId, ELECTRONICS[partId].short, signalsOf(ELECTRONICS[partId].signals), { loose: partId === "led" });
  if (SENSOR_DEFS[partId]) return one(partId, SENSOR_DEFS[partId].short, signalsOf(SENSOR_DEFS[partId].signals));
  return [];
}

export function checkModuleNotes(list) {
  const found = new Map();
  for (const c of list) {
    if (!isWire(c)) continue;
    for (const e of [c.from, c.to]) {
      if (!CHECK_MODULE[e.part]) continue;
      const key = e.part === "npn" || e.part === "shifter" ? e.part : e.id;
      if (!found.has(key)) found.set(key, { name: e.name, text: CHECK_MODULE[e.part], ids: [] });
      found.get(key).ids.push(c.id);
    }
  }
  return [...found.values()];
}
export const needsCheck = (part) => !!CHECK_MODULE[part];

// Short instructions that belong to the parts in this list.
export function wiringNotes(list, board) {
  const has = (part) => list.some((c) => c.from.part === part || c.to.part === part);
  const notes = ["Unplug the USB cable and every battery before you change a wire. Connect power last."];
  notes.push(`The USB cable powers the ${BOARD_SHORT[board]}.`);
  if (board === "uno") notes.push("The Uno prints D7 as 7 and D6 as ~6. The ~ sign marks a pin that can control speed or brightness.");
  if (board === "esp32") {
    notes.push("This drawing uses the labels of the 30-pin ESP32 board. If your board has different labels, check your board and match the GPIO number.");
    if (list.some((c) => c.from.id === "board" && c.from.pin === "VIN")) notes.push("VIN on the ESP32 gives about 5 V while USB is connected. Never join it to a signal pin.");
  }
  if (has("breadboard")) notes.push("Some breadboards split the long rails in the middle. Check yours, and join the two halves if needed.");
  if (has("led")) notes.push("The long leg of an LED goes towards the resistor. The short leg goes to GND.");
  if (list.some((c) => c.to.ohms === 2000 || c.from.ohms === 2000)) notes.push("The 1 kΩ and 2 kΩ resistors form a voltage divider. They turn 5 V into about 3.3 V for the ESP32 pin.");
  if (has("npn")) notes.push("With a magnetic buzzer, add a diode across the buzzer with its stripe towards +.");
  if (has("l298n")) {
    notes.push("Remove the ENA and ENB jumpers on the L298N so the program can set the speed.");
    if (has("motor")) notes.push("If a wheel turns backwards, swap the two wires of that motor at the L298N.");
  }
  const servos = new Set(list.filter((c) => c.to.part === "servo").map((c) => c.to.id)).size;
  if (servos > 1) notes.push("Share the servo supply through a terminal block rated for 5 A or more. Breadboard rails are too thin for this current.");
  if (has("rain-sensor")) notes.push("Join the rain plate to the two-pin side of the rain module with its two supplied wires. Either way round works.");
  if (has("relay")) notes.push("Use the relay with low-voltage circuits only. Never connect mains electricity.");
  return notes;
}

export const TABLE_HEAD = ["No.", "From", "Pin", "To", "Pin", "Type", "Breadboard", "Connection"];
const TYPE_TEXT = { power: "Power", ground: "Ground", signal: "Signal", input: "Signal", motor: "Motor", none: "Unused" };
export function tableRow(c, i) {
  return [isWire(c) ? i + 1 : "—", c.from.name, c.from.pin, c.to.name, c.to.pin || "—", TYPE_TEXT[c.type] || "Signal", c.breadboard || "—", c.label];
}

export function connectionComments(list) {
  return list.filter(isWire).map((c) => `// ${c.label}`);
}

const escapeHtml = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));

// Rows for one component, found by its mount or sensor id.
export function connectionTableHtml(list, id = "") {
  const rows = (list || []).filter((c) => !id || c.group === id);
  if (!rows.length) return "";
  return `<table class="arm-table"><thead><tr><th>From</th><th>To</th><th>Breadboard</th></tr></thead><tbody>${
    rows.map((c) => `<tr><td>${escapeHtml(`${c.from.name} ${c.from.pin}`)}</td><td>${escapeHtml(`${c.to.name} ${c.to.pin}`)}</td><td>${escapeHtml(c.breadboard || "—")}</td></tr>`).join("")
  }</tbody></table>`;
}
