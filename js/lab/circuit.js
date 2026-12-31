// Joins the breadboard to the BuxinBlox programming system.
// The shared blocks, code generator and Arduino runtime use this one object: wires decide which pins the parts use,
// and the running program drives the simulated circuit through the same pins.
import { PARTS } from "./parts.js";
import { joined, partName, simulate, terminals } from "./sim.js";
import { ELECTRONICS } from "../../parts/electronics-defs.js";
import { SENSOR_DEFS } from "../../parts/sensor-defs.js";
import { BOARD_NAMES, settingName } from "../core/builder.js";
import { isPwm, pinLabel, pinProblem } from "../core/pin-blocks.js";
import { pinsInCode } from "../core/arduino-check.js";

// Lab part -> BuxinBlox component, and component signal -> lab pin.
const PROGRAMMED = {
  btn: ["button", { A1: null }], sw: ["switch", { COM: null }], pot: ["pot", { Wiper: "W" }],
  buz: ["buzzer", { IN: null }], servo: ["servo", { Orange: "SIG" }], relay: ["relay", { IN: "IN" }],
  lcd: ["lcd", { SDA: "SDA", SCL: "SCL" }], sonar: ["ultrasonic", { trig: "TRIG", echo: "ECHO" }],
  dht: ["dht11", { DATA: "DATA" }], pir: ["hc-sr501", { OUT: "OUT" }], ir: ["ir-obstacle", { OUT: "OUT" }],
  gas: ["mq2-gas", { AO: "AO" }], soil: ["soil-moisture", { AOUT: "AO" }],
};
const RGB = { R: "RGB red", G: "RGB green", B: "RGB blue" };
const BOARDS = { uno: "uno", nano: "nano", esp: "esp32" };
const mountOf = (p) => `${p.type}_${p.id}`;

export function createCircuit({ state, onPaint, onStop }) {
  let host = null; // The programming page, once it is ready.
  let project = null;
  let pins = {}, readings = 0, version = 0, painting = false;
  let shape = null, solved = new Map();
  const angles = {}; // A servo stays at its last angle.

  // ---- Wires

  // What is joined to what. This changes only when the circuit changes.
  function topology() {
    if (shape?.version === version) return shape;
    const S = state(), T = terminals(S), { node, net } = joined(S, T);
    const mcu = S.parts.find((p) => PARTS[p.type].board) || null;
    const board = mcu && PARTS[mcu.type].board, gpio = board?.gpio || {};
    const pinOf = new Map(), power = new Map(), netOf = {};
    for (const name in gpio) {
      const n = net(`P${mcu.id}.${name}`);
      netOf[gpio[name]] = n;
      pinOf.set(n, [...(pinOf.get(n) || []), gpio[name]]);
    }
    for (const t of T) {
      if (!t.part) continue;
      if (t.part === mcu && /^(GND\d?|5V|3V3|VIN|IOREF)$/.test(t.pin)) power.set(net(t.key), /^GND/.test(t.pin) ? "GND" : "+");
      else if (/^bat/.test(t.part.type) && !power.has(net(t.key))) power.set(net(t.key), t.pin === "-" ? "GND" : "+");
    }
    // Small parts that pass a signal on. `inside` joins two legs of the same button side.
    const links = [];
    const link = (p, a, b, oneWay = false, inside = false) => {
      const na = net(`P${p.id}.${a}`), nb = net(`P${p.id}.${b}`);
      links.push({ p, from: na, to: nb, inside });
      if (!oneWay) links.push({ p, from: nb, to: na, inside });
    };
    for (const p of S.parts) {
      if (p.type === "res") link(p, "1", "2");
      else if (p.type === "diode") link(p, "K", "A", true);
      else if (p.type === "led") link(p, "K", "A", true);
      else if (p.type === "btn") { link(p, "1", "1b", false, true); link(p, "2", "2b", false, true); }
      else if (p.type === "npn") { link(p, "C", "B", true); link(p, "E", "B", true); }
      else if (p.type === "l298") for (const k of [1, 2, 3, 4]) link(p, `OUT${k}`, `IN${k}`, true);
    }
    shape = { version, S, T, node, net, mcu, board, gpio, netOf, pinOf, power, links };
    return shape;
  }

  // Follows the wires from a part's pin to a board pin: { pin, via }.
  function trace(p, name) {
    const t = topology();
    const start = t.net(`P${p.id}.${name}`), seen = new Set([start]);
    const queue = [{ net: start, via: [] }];
    while (queue.length) {
      const { net, via } = queue.shift();
      if (t.pinOf.has(net)) return { pin: t.pinOf.get(net)[0], via };
      if (t.power.has(net)) continue;
      for (const l of t.links) {
        if (l.from !== net || (l.p === p && !l.inside) || seen.has(l.to)) continue;
        seen.add(l.to);
        queue.push({ net: l.to, via: l.inside ? via : [...via, l.p] });
      }
    }
    return null;
  }
  const powerAt = (p, name) => topology().power.get(topology().net(`P${p.id}.${name}`)) || (p.type === "btn" && !name.endsWith("b") ? powerAt(p, name + "b") : "");

  // The board pin for one signal of a part. `warn` explains wiring that the blocks cannot use as expected.
  function connection(p, signal) {
    const named = PROGRAMMED[p.type]?.[1][signal];
    if (named) return trace(p, named);
    const name = partName(state(), p);
    if (p.type === "led" || p.type === "rgb") {
      const plus = trace(p, p.type === "led" ? "A" : signal);
      if (plus) return plus;
      const minus = trace(p, p.type === "led" ? "K" : "C");
      if (!minus) return null;
      const switched = minus.via.some((q) => q.type === "npn");
      return { ...minus, warn: switched ? "" : `${name} is wired between + and its pin, so it lights when the pin is LOW. The light blocks work the other way round. Connect its long leg (+) to the pin and its short leg (−) to GND.` };
    }
    if (p.type === "buz") {
      const plus = trace(p, "+");
      if (plus) return plus;
      const minus = trace(p, "-");
      return minus && { ...minus, warn: minus.via.some((q) => q.type === "npn") ? "" : `${name} is wired between + and its pin, so it sounds when the pin is LOW.` };
    }
    if (p.type === "btn" || p.type === "sw") {
      const [first, second] = p.type === "btn" ? ["1", "2"] : ["2", "1"];
      for (const [a, b] of [[first, second], [second, first]]) {
        const found = trace(p, a);
        if (found) return { ...found, warn: powerAt(p, b) === "GND" ? "" : `Connect the other side of ${name} to GND. Its block reads LOW as ${p.type === "btn" ? "pressed" : "on"}.` };
      }
    }
    return null;
  }

  // Motors without their own block, and light and heat sensors without a module.
  const RAW_OUT = ["motor", "vib", "fan", "pump"];
  function rawPins() {
    const out = { digital: [], analog: [], motors: [] };
    for (const p of topology().S.parts) {
      if (RAW_OUT.includes(p.type)) {
        const found = trace(p, "+") || trace(p, "-");
        if (found && !found.via.some((q) => q.type === "l298")) out.digital.push({ p, ...found });
      } else if (p.type === "ldr" || p.type === "ntc") {
        const t = topology();
        for (const leg of ["1", "2"]) {
          const pin = t.pinOf.get(t.net(`P${p.id}.${leg}`))?.[0];
          if (pin !== undefined) { out.analog.push({ p, pin, via: [] }); break; }
        }
      } else if (p.type === "l298") {
        const [a, b, c, d] = ["IN1", "IN2", "IN3", "IN4"].map((n) => trace(p, n)?.pin);
        if (a !== undefined && b !== undefined) out.motors.push({ p, A: a, B: b, name: "IN1 and IN2" });
        if (c !== undefined && d !== undefined) out.motors.push({ p, A: c, B: d, name: "IN3 and IN4" });
      }
    }
    return out;
  }

  // ---- Shared pin groups, components and toolbox

  const items = () => state().parts.filter((p) => PROGRAMMED[p.type])
    .map((p) => ({ part: PROGRAMMED[p.type][0], mount: mountOf(p), no: p.no }));

  function groups() {
    const list = [];
    const pin = (p, signal, info) => {
      const found = connection(p, signal);
      const wired = found ? found.pin : null;
      return { name: settingName(`${mountOf(p)}.${signal}`), kind: "digital", direction: "output", default: wired, esp32: wired, wired, warn: found?.warn || "", via: found?.via || [], ...info };
    };
    const seen = {};
    const parts = state().parts;
    for (const p of [...parts].sort((a, b) => a.no - b.no)) {
      if (p.type !== "led") continue;
      seen[p.color] = (seen[p.color] || 0) + 1;
      list.push({ id: mountOf(p), label: `${p.color}${seen[p.color] > 1 ? ` ${seen[p.color]}` : ""} light`, light: true, pins: [pin(p, "", { signal: "", part: "led" })] });
    }
    for (const p of parts) {
      const no = p.no > 1 ? ` ${p.no}` : "";
      if (p.type === "rgb") {
        for (const k in RGB) list.push({ id: `${mountOf(p)}_${k}`, label: `${RGB[k]}${no} light`, light: true, pins: [pin(p, k, { signal: "", part: "led" })] });
        continue;
      }
      if (!PROGRAMMED[p.type]) continue;
      const [part] = PROGRAMMED[p.type], mount = mountOf(p);
      if (part === "ultrasonic") {
        list.push({
          id: mount, label: `distance sensor${no}`, light: false,
          pins: [pin(p, "trig", { signal: "trigger", part }), pin(p, "echo", { signal: "echo", direction: "input", part })],
        });
        continue;
      }
      const d = ELECTRONICS[part] || SENSOR_DEFS[part];
      list.push({
        id: mount, label: d.short + no, light: false,
        pins: d.signals.map((s) => pin(p, s.pin, { signal: s.pin, direction: s.direction, kind: s.kind, part, electronics: !!ELECTRONICS[part] })),
      });
    }
    return list;
  }

  // Blocks for parts that use a plain pin. The pin numbers come from the wires.
  function categories() {
    const t = topology(), raw = rawPins(), list = [];
    if (!t.mcu) return list;
    if (raw.motors.length) {
      list.push({ name: "Motors", colour: 120, blocks: raw.motors.map((m) => ({ kind: "block", type: "motor", fields: { A: m.A, B: m.B, D: "1" } })) });
    }
    if (raw.analog.length) {
      list.push({ name: "Sensors", colour: 190, blocks: raw.analog.map((r) => ({ kind: "block", type: "analog", fields: { PIN: r.pin } })) });
    }
    const outputs = raw.digital.length ? raw.digital.map((r) => r.pin) : [t.mcu.type === "esp" ? 2 : 13];
    list.push({
      name: "Input/Output", colour: 210,
      blocks: [...[...new Set(outputs)].map((n) => ({ kind: "block", type: "set", fields: { PIN: n, V: "HIGH" } })), { kind: "block", type: "read" }],
    });
    return list;
  }

  // ---- Checks

  const boardId = () => BOARDS[topology().mcu?.type] || "";
  const nameOfBoard = () => BOARD_NAMES[boardId()] || "board";
  const builtinPin = () => (boardId() === "esp32" ? 2 : 13);
  // True when a wire or a breadboard strip joins the board pin to another part.
  function connected(pin) {
    const t = topology(), net = t.netOf[pin];
    return net !== undefined && t.T.some((q) => q.part && q.part !== t.mcu && t.net(q.key) === net);
  }

  function pinUse(pin, output) {
    const t = topology();
    if (!t.mcu) return null;
    const label = pinLabel(boardId(), pin);
    if (!(pin in t.netOf)) return { level: "error", message: `Pin ${label} is not on the ${nameOfBoard()}.` };
    if (connected(pin)) return null;
    return { level: "warning", message: output && pin === builtinPin()
      ? `Nothing is wired to pin ${label}, so only the small light on the board shows it.`
      : `Nothing is connected to pin ${label}. Connect a part to it with a wire, or change the pin.` };
  }

  // Blocks with plain pin numbers. Blocks for a named part are checked with their pin block.
  const PIN_FIELDS = { set: ["PIN"], servo: ["PIN"], motor: ["A", "B"], read: ["PIN"], analog: ["PIN"], distance: ["T", "E"] };
  function issues(blocks) {
    const list = [];
    if (!topology().mcu) return list;
    const used = new Set();
    for (const block of blocks) {
      if (block.type === "bb_set_pins") used.add(block.groupId);
      for (const field of PIN_FIELDS[block.type] || []) {
        const pin = Number(block.getFieldValue(field));
        const output = !["read", "analog"].includes(block.type) && field !== "E";
        const problem = pinProblem(boardId(), pin, output ? "output" : "input");
        const use = problem ? { level: "error", message: problem } : pinUse(pin, output);
        if (use) list.push({ block, ...use });
      }
    }
    for (const g of groups()) {
      const block = used.has(g.id) && blocks.find((b) => b.type === "bb_set_pins" && b.groupId === g.id);
      for (const p of g.pins) if (block && p.warn) list.push({ block, level: "warning", message: p.warn });
    }
    return list;
  }

  // The same check for written code. Returns messages with line numbers.
  function codeIssues(program) {
    const t = topology();
    if (!t.mcu) return ["Add a controller board to the breadboard to run this code."];
    const uses = pinsInCode(program, analogPin, builtinPin());
    const known = !uses.some((u) => u.pin === null);
    const byPin = new Map();
    for (const u of uses) {
      if (u.pin === null) continue;
      const pin = u.use === "analogRead" && u.pin < 8 && boardId() !== "esp32" ? analogPin(u.pin) : u.pin; // analogRead(0) means A0.
      byPin.set(pin, [...(byPin.get(pin) || []), u]);
    }
    const list = [];
    for (const [pin, all] of byPin) {
      const first = all[0], label = pinLabel(boardId(), pin);
      if (t.board.readOnly && Object.values(t.board.readOnly).includes(pin)) continue;
      const output = all.some((u) => ["digitalWrite", "analogWrite", "servo", "tone"].includes(u.use) || u.mode === "OUTPUT");
      const wrong = pin in t.netOf && pinProblem(boardId(), pin, output ? "output" : "input");
      const problem = wrong ? { message: wrong } : pinUse(pin, output);
      if (problem) list.push({ line: first.line, message: problem.message });
      const write = all.find((u) => u.use === "digitalWrite");
      const ready = all.some((u) => (u.use === "pinMode" && u.mode === "OUTPUT") || ["analogWrite", "tone"].includes(u.use));
      if (known && write && !ready && !problem) list.push({ line: write.line, message: `Pin ${label} is not an output yet. Add pinMode(${label}, OUTPUT); to setup().` });
    }
    return list.sort((a, b) => a.line - b.line).map((i) => `Line ${i.line}: ${i.message}`);
  }

  function canRun() {
    if (!topology().mcu) return "Add a controller board first: Arduino Uno, Arduino Nano or ESP32.";
    return simulate(state(), {}).powered ? "" : `The ${nameOfBoard()} has no power. Select it and click “Plug in USB”, or connect a battery to VIN and GND.`;
  }

  // Comments at the top of the Arduino code: what each pin is wired to.
  function comments() {
    const t = topology();
    if (!t.mcu) return [];
    const lines = new Map();
    const add = (pin, name, via) => {
      const through = [...new Set(via.map((q) => partName(t.S, q)))].join(", ");
      const text = name.charAt(0).toUpperCase() + name.slice(1) + (through ? ` (through ${through})` : "");
      lines.set(pin, [...(lines.get(pin) || []), text]);
    };
    for (const g of groups()) for (const p of g.pins) if (p.wired !== null) add(p.wired, g.label + (g.pins.length > 1 ? ` ${p.signal}` : ""), p.via);
    const raw = rawPins();
    for (const r of [...raw.digital, ...raw.analog]) add(r.pin, partName(t.S, r.p), r.via);
    for (const m of raw.motors) { const [a, b] = m.name.split(" and "); add(m.A, `${partName(t.S, m.p)} ${a}`, []); add(m.B, `${partName(t.S, m.p)} ${b}`, []); }
    return [`// Board: ${nameOfBoard()}`, ...[...lines].sort((a, b) => a[0] - b[0]).map(([pin, names]) => `// Pin ${pinLabel(boardId(), pin)} -> ${names.join(", ")}`)];
  }

  // ---- The running program and the simulated circuit

  const reading = (p) => {
    const sensors = host?.sensors, mount = mountOf(p);
    const s = sensors?.extra.sensors.find((x) => x.mount === mount);
    if (!s) return {};
    return s.part === "ir-obstacle" ? { near: s.mode === "near" } : s.envValues || {};
  };

  // Solves the circuit when something changed. Equal pin states use the earlier answer.
  function sim() {
    const key = `${version}|${readings}|${JSON.stringify(pins)}`;
    let result = solved.get(key);
    if (!result) {
      result = simulate(state(), pins, reading);
      const now = pins;
      result.screen = screen;
      result.relay = (p) => result.els.some((e) => e.part === p && e.tag === "NO" && !e.off);
      result.high = (pin) => result.powered && now[pin]?.mode === 1 && now[pin].value > 0;
      if (solved.size > 40) solved.clear();
      solved.set(key, result);
    }
    for (const id in result.servo) angles[id] = result.servo[id];
    return result;
  }

  // Text and light of an LCD.
  function screen(p) {
    const s = host?.sensors.electronics.list.find((c) => c.mount === mountOf(p))?.state;
    return s ? { lines: s.lines, backlight: s.backlight } : null;
  }

  function paint() {
    if (painting) return;
    painting = true;
    requestAnimationFrame(() => {
      painting = false;
      const now = sim();
      if (host?.running() && !now.powered) onStop("The program stopped because the board lost its power.");
      onPaint();
    });
  }
  const set = (pin, values) => { pins = { ...pins, [pin]: { mode: 0, value: 0, ...pins[pin], ...values } }; paint(); };
  function volts(pin) {
    const t = topology(), now = sim();
    if (!t.mcu || !now.powered) return 0;
    const all = { ...t.gpio, ...t.board.readOnly }, name = Object.keys(all).find((k) => all[k] === pin);
    return name ? now.v(now.node[`P${t.mcu.id}.${name}`]) - now.v(now.node[`P${t.mcu.id}.GND`]) : 0;
  }
  const analogPin = (i) => (boardId() === "esp32" ? [36, 39, 34, 35, 32, 33][i] ?? -1 : 14 + i);

  function supplied(p, least) {
    const now = sim();
    return now.powered && now.v(now.node[`P${p.id}.VCC`]) - now.v(now.node[`P${p.id}.GND`]) >= least;
  }
  const partAt = (mount) => state().parts.find((p) => mountOf(p) === mount);
  // True when a sensor has power and its wires go to the pins that the program uses.
  function linked(mount, chosen) {
    const p = partAt(mount);
    return !!p && supplied(p, 3) && Object.entries(chosen).every(([signal, pin]) => connection(p, signal)?.pin === Number(pin));
  }

  const io = {
    reset() {
      pins = {};
      project?.electronicsControl?.reset();
      paint();
    },
    pinMode(pin, mode) { set(pin, { mode, servo: undefined }); },
    write(pin, value, analog = false) {
      if (!analog) set(pin, { value });
      else set(pin, { mode: 1, value: isPwm(boardId(), pin) ? value : value >= 128 ? 255 : 0 });
    },
    tone(pin, frequency) { set(pin, { mode: 1, value: frequency > 0 ? 255 : 0 }); },
    servo(action, pin, angle) { set(pin, { servo: angle ?? pins[pin]?.servo ?? 90 }); },
    read: (pin) => volts(pin) > (topology().board?.high || 5) / 2,
    analogRead(pin) {
      const board = topology().board;
      if (!board) return 0;
      const n = pin < 8 && boardId() !== "esp32" ? analogPin(pin) : pin; // analogRead(0) means A0 on Arduino boards.
      const max = boardId() === "esp32" ? 4095 : 1023;
      return Math.max(0, Math.min(max, Math.round(volts(n) / board.high * max)));
    },
    pulseIn(pin) {
      const p = topology().S.parts.find((q) => q.type === "sonar" && trace(q, "ECHO")?.pin === pin);
      const trigger = p && trace(p, "TRIG")?.pin;
      if (!p || pins[trigger]?.mode !== 1 || !supplied(p, 4)) return 0;
      const s = host?.sensors.sensors.find((x) => x.mount === mountOf(p));
      const cm = s ? host.sensors.read(s) : -1;
      return cm < 0 ? 0 : cm * 2 / 0.0343;
    },
    lcd(address, action, a, b) {
      const bus = boardId() === "esp32" ? { SDA: 21, SCL: 22 } : { SDA: 18, SCL: 19 };
      const electronics = host?.sensors.electronics;
      const c = electronics?.list.find((x) => x.part === "lcd" && Number(electronics.address(x)) === Number(address));
      if (!c || !linked(c.mount, bus) || !supplied(partAt(c.mount), 4.5)) return;
      project.electronicsControl.lcd(address, action, a, b);
      paint();
    },
  };

  return {
    io, sim, groups, items, categories, issues, codeIssues, comments, canRun, linked, analogPin, connected, angles, paint,
    hasBoard: () => !!topology().mcu,
    // The board on the breadboard. A Nano can have either of its two bootloaders.
    board: (wanted) => (boardId() === "nano" && wanted === "nanoold" ? wanted : boardId() || wanted || "uno"),
    boardId,
    builtinPin,
    mountOf, screen,
    // Call after every change to parts or wires.
    touch() { version++; solved.clear(); },
    // A sensor value changed.
    changed() { readings++; solved.clear(); paint(); },
    connect(page) { host = page; },
    use(value) { project = value; },
    get host() { return host; },
    get pins() { return pins; },
  };
}
