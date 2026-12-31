import { registry as partRegistry } from "../../parts/registry.js";
import { loadParts } from "./packages.js";
import { BOARD_PARTS } from "./robot.js";
import { checkRobot } from "./safety.js";
import { SENSOR_DEFS } from "../../parts/sensor-defs.js";
import { envPinProblem } from "../../parts/environment-sensor-defs.js";
import { ELECTRONICS, isElectronics, electronicsPinProblem, sharedI2C, electronicsConnections } from "../../parts/electronics-defs.js";

const isElectronicSignal = (s) => !!s?.electronics;
const flexible = (s) => !!SENSOR_DEFS[s.part]?.env || isElectronicSignal(s);
const signalProblem = (board, pin, s) => isElectronicSignal(s)
  ? electronicsPinProblem(board, pin, s.part, s.pinName)
  : envPinProblem(board, pin, s.part, s.pinName);
const inputOnlyAllowed = (s, board) => (s.direction === "input"
  && (!!SENSOR_DEFS[s.part] || (isElectronicSignal(s) && s.part === "pot")))
  || (isElectronicSignal(s) && board !== "esp32" && ["lcd", "button", "switch"].includes(s.part));

const STARTUP_PINS = [0, 2, 5, 12, 15]; // These affect how an ESP32 starts.
const PULL_UP = ["button", "switch"]; // The light on Uno pin 13 stops these from working there.

const STORE = "bb2-built-robots";
export const clone = (value) => JSON.parse(JSON.stringify(value));
export const family = (board) => (board === "esp32" ? "esp32" : "avr");

export const BOARD_NAMES = {
  uno: "Arduino Uno",
  nano: "Arduino Nano",
  nanoold: "Nano (old bootloader)",
  esp32: "ESP32",
};

export async function loadCatalogParts() {
  return loadParts(partRegistry);
}

export function role(part) {
  if (!part) return "passive";
  if (part.builder?.role) return part.builder.role;
  return {
    boards: "board", drivers: "driver", motors: "motor",
    sensors: "input", outputs: "output", power: "power",
  }[part.category] || "passive";
}

export function accepts(mount, part) {
  if (!mount || !part) return false;
  if (part.builder?.role === "electronics") return (mount.accepts || []).includes(part.id);
  return (mount.accepts || []).includes(part.id)
    || (mount.acceptsCategories || []).includes(part.category)
    || (!!mount.type && (part.fits || []).includes(mount.type));
}

export const mountLabel = (mount) => mount?.label || String(mount?.id || "").replace(/-/g, " ");
export const isBase = (part) => role(part) === "base" || (!part.builder && part.category === "structure" && (part.mounts || []).length > 0);

export function newRobot(parts, baseId, name = "My robot", board = "uno") {
  const robot = {
    version: 1,
    id: "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name,
    base: baseId,
    board,
    parts: [],
    pins: { avr: {}, esp32: {} },
    blockHistory: {},
  };
  const boardPart = parts[BOARD_PARTS[board]];
  const mount = parts[baseId].mounts.find((m) => accepts(m, boardPart));
  if (mount) robot.parts.push({ mount: mount.id, part: boardPart.id });
  return robot;
}

export function templateRobot(parts, source, board = "uno") {
  const base = source.parts.find((p) => isBase(parts[p.part]));
  if (!base) throw new Error("This robot has no base.");
  const robot = newRobot(parts, base.part, `My ${source.name}`, board);
  robot.parts = robot.parts.filter((p) => role(parts[p.part]) === "board");
  for (const instance of source.parts) {
    if (!instance.mount || role(parts[instance.part]) === "board") continue;
    const item = { mount: instance.mount.point, part: instance.part };
    const colours = parts[instance.part]?.colours;
    if (colours) {
      const mount = parts[robot.base].mounts.find((m) => m.id === instance.mount.point);
      item.colour = instance.colour || mount?.colour || Object.keys(colours)[0];
    }
    robot.parts.push(item);
  }
  assignPins(robot, parts);
  return robot;
}

function signalsOf(part) {
  if (part.builder?.signals) return part.builder.signals;
  const r = role(part);
  if (!["input", "output", "line"].includes(r)) return [];
  return (part.pins || [])
    .filter((p) => ["digital", "pwm", "analog"].includes(p.kind))
    .map((p) => ({ pin: p.name, kind: p.kind, direction: r === "output" ? "output" : "input" }));
}

export function attached(robot, parts) {
  const base = parts[robot.base];
  return robot.parts.map((a) => {
    const mount = base.mounts.find((m) => m.id === a.mount);
    const part = parts[a.part];
    return { ...a, mountInfo: mount, def: part, label: mountLabel(mount) || part?.name };
  });
}

export function motorLinks(robot, parts) {
  const list = attached(robot, parts);
  const driver = list.find((a) => role(a.def) === "driver");
  const channels = driver?.def.builder?.channels || [];
  const used = new Set();
  return list.filter((a) => role(a.def) === "motor").map((motor) => {
    const wanted = motor.mountInfo?.channel || motor.mountInfo?.side;
    const channel = channels.find((c) => c.id === wanted && !used.has(c.id))
      || channels.find((c) => !used.has(c.id));
    if (channel) used.add(channel.id);
    return { motor, driver: channel ? driver : null, channel: channel || null, side: motor.mountInfo?.side || channel?.id || "left" };
  });
}

export function signals(robot, parts) {
  const list = attached(robot, parts);
  const result = [];
  for (const link of motorLinks(robot, parts)) {
    if (!link.driver) continue;
    const { driver, channel } = link;
    [channel.enable, channel.a, channel.b].forEach((pin, i) => {
      result.push({
        key: `${driver.mount}.${pin}`,
        mount: driver.mount,
        part: driver.part,
        label: `${driver.label} ${pin.toUpperCase()}`,
        pinName: pin,
        kind: i === 0 ? "pwm" : "digital",
        direction: "output",
        preferred: { uno: channel.uno?.[i], esp32: channel.esp32?.[i] },
      });
    });
  }
  for (const a of list) {
    const electronics = isElectronics(a);
    for (const s of electronics ? ELECTRONICS[a.part].signals : signalsOf(a.def)) {
      result.push({
        key: `${a.mount}.${s.pin}`,
        mount: a.mount,
        part: a.part,
        label: `${a.label} ${s.pin.toUpperCase()}`,
        pinName: s.pin,
        kind: s.kind || "digital",
        direction: s.direction || "output",
        preferred: a.mountInfo?.signalPins?.[s.pin] || s.preferred || a.mountInfo?.preferred || {},
        ...(s.espOnly ? { espOnly: true } : {}),
        ...(electronics ? { electronics: true } : {}),
      });
    }
  }
  return result;
}

export function availablePins(robot, parts) {
  const board = parts[BOARD_PARTS[robot.board] || BOARD_PARTS.uno];
  const list = (board.pins || [])
    .filter((p) => /^\d+$/.test(p.name))
    .map((p) => ({ pin: Number(p.name), pwm: !!p.pwm }))
    .filter((p) => {
      if (robot.board === "esp32") return !(board.forbiddenPins || []).includes(p.pin);
      return p.pin !== 0 && p.pin !== 1; // Serial uses pins 0 and 1.
    });
  // Uno and Nano analog pins can read the extra sensors as digital inputs.
  if (robot.board !== "esp32") {
    for (const pin of [14, 15, 16, 17, 18, 19]) {
      if (!list.some((p) => p.pin === pin)) list.push({ pin, pwm: false, inputOnly: true });
    }
  }
  // Input-only ESP32 pins are offered only to the extra sensors that need them.
  if (robot.board === "esp32") {
    for (const pin of [34, 35, 36, 39]) {
      if (!list.some((p) => p.pin === pin) && !(board.forbiddenPins || []).includes(pin))
        list.push({ pin, pwm: false, inputOnly: true });
    }
  }
  return list;
}

function fitsSignal(available, pin, s, board) {
  if (!pinFits(available, pin, s.kind)) return false;
  if (board && signalProblem(board, pin, s)) return false;
  const p = available.find((a) => a.pin === Number(pin));
  return !p.inputOnly || inputOnlyAllowed(s, board);
}

function pinFits(available, pin, kind) {
  const p = available.find((a) => a.pin === Number(pin));
  return !!p && (kind !== "pwm" || p.pwm);
}

// Two MPU6050 sensors can share the same I2C bus.
export function sharedBus(a, b) {
  if ((a?.part === "lcd" || b?.part === "lcd") && sharedI2C(a, b)) return true;
  return !!a && !!b && a.part === "mpu6050" && b.part === "mpu6050"
    && String(a.pinName || a.signal).toUpperCase() === String(b.pinName || b.signal).toUpperCase()
    && ["SDA", "SCL"].includes(String(a.pinName || a.signal).toUpperCase());
}

// Assigns a unique pin to every signal. Existing valid assignments are kept.
export function assignPins(robot, parts) {
  robot.pins ||= {};
  for (const fam of ["avr", "esp32"]) {
    const board = fam === "esp32" ? "esp32" : (robot.board === "esp32" ? "uno" : robot.board);
    const view = { ...robot, board };
    const available = availablePins(view, parts);
    const previous = robot.pins[fam] || {};
    const list = signals(robot, parts).filter((s) => fam === "esp32" || !s.espOnly);
    const next = {};
    const used = new Set();

    const blocked = (s, pin) => used.has(Number(pin))
      && !(s.kind === "i2c" && list.every((o) => next[o.key] !== Number(pin) || sharedBus(s, o)));

    for (const s of list) {
      const old = previous[s.key];
      if (old !== undefined && old !== null && fitsSignal(available, old, s, board) && !blocked(s, old)) {
        next[s.key] = Number(old);
        used.add(Number(old));
      }
    }

    const priority = (s) => s.kind === "pwm" ? 3 : s.kind === "i2c" ? 2 : s.kind === "analog" ? 1 : 0;
    const pending = list.filter((s) => next[s.key] === undefined)
      .sort((a, b) => priority(b) - priority(a));

    // Free the I2C pins for a newly added MPU6050 by moving other new sensors.
    for (const s of pending.filter((x) => x.kind === "i2c")) {
      const want = fam === "esp32" ? s.preferred.esp32 : s.preferred.uno;
      if (!blocked(s, want)) continue;
      const occupants = list.filter((o) => next[o.key] === want);
      if (!occupants.length || occupants.some((o) => !flexible(o) || o.kind === "i2c")) continue;
      const o = occupants[0];
      const alternatives = available.map((p) => p.pin).filter((n) => !used.has(n)
        && fitsSignal(available, n, o, board)
        && !(fam === "esp32" ? [0, 2, 5, 12, 15, 21, 22] : [18, 19]).includes(n));
      if (alternatives.length) {
        next[o.key] = alternatives[0];
        used.delete(want);
        used.add(alternatives[0]);
      }
    }

    // Reserve preferred pins before taking any remaining free pin.
    for (const s of pending) {
      const preferred = fam === "esp32" ? s.preferred.esp32 : s.preferred.uno;
      if (preferred !== undefined && fitsSignal(available, preferred, s, board) && !blocked(s, preferred)) {
        next[s.key] = preferred;
        used.add(preferred);
      }
    }
    for (const s of pending) {
      if (next[s.key] !== undefined) continue;
      let candidates = available.filter((p) => !blocked(s, p.pin) && (s.kind !== "pwm" || p.pwm)
        && (!p.inputOnly || inputOnlyAllowed(s, board))
        && !signalProblem(board, p.pin, s));
      if (flexible(s)) {
        // Keep analogue pins and the I2C bus free for sensors that need them.
        const bus = fam === "esp32" ? [21, 22] : [18, 19];
        const adc = fam === "esp32" ? [32, 33, 34, 35, 36, 39] : [14, 15, 16, 17, 18, 19];
        const score = (p) => (s.kind !== "i2c" && bus.includes(p.pin) ? 4 : 0)
          + (!["analog", "i2c"].includes(s.kind) && adc.includes(p.pin) ? 2 : 0)
          + (fam === "esp32" && STARTUP_PINS.includes(p.pin) ? 8 : 0)
          + (fam === "avr" && p.pin === 13 && PULL_UP.includes(s.part) ? 8 : 0);
        candidates = [...candidates].sort((a, b) => score(a) - score(b));
      }
      // Prefer ESP32 pins that do not affect how the board starts.
      const free = (board === "esp32" && candidates.find((p) => ![0, 2, 5, 12, 15].includes(p.pin))) || candidates[0];
      if (!free) {
        // Keep the other board family usable when only the inactive family lacks pins.
        if (fam !== family(robot.board)) continue;
        const kind = s.kind === "pwm" ? "speed-control (PWM) " : s.kind === "analog" ? "analogue " : s.kind === "i2c" ? "I2C " : "";
        return `There is no free ${kind}pin for ${s.label}${flexible(s) ? " on " + BOARD_NAMES[board] : ""}. Remove another part first.`;
      }
      next[s.key] = free.pin;
      used.add(free.pin);
    }
    robot.pins[fam] = next;
  }
  return "";
}

export function attach(robot, parts, mountId, partId, { replace = false } = {}) {
  const base = parts[robot.base];
  const mount = base.mounts.find((m) => m.id === mountId);
  const part = parts[partId];
  if (!mount || !part) return { error: "Choose a mounting point and a part." };
  if (!accepts(mount, part)) return { error: `${part.name} does not fit on ${mountLabel(mount)}. Choose a matching mounting point.` };
  const existing = robot.parts.find((p) => p.mount === mountId);
  if (existing && !replace) return { error: `${mountLabel(mount)} already has a part. Remove it before adding another.` };

  const next = clone(robot);
  next.parts = next.parts.filter((p) => p.mount !== mountId);
  if (existing && existing.part !== partId) {
    for (const fam of Object.keys(next.pins || {})) {
      for (const key of Object.keys(next.pins[fam])) {
        if (key.startsWith(mountId + ".")) delete next.pins[fam][key];
      }
    }
  }
  const item = { mount: mountId, part: partId };
  if (part.colours) item.colour = mount.colour && part.colours[mount.colour] !== undefined ? mount.colour : Object.keys(part.colours)[0];
  next.parts.push(item);
  if (role(part) === "board") {
    const ids = part.builder?.boardIds || Object.keys(BOARD_PARTS).filter((b) => BOARD_PARTS[b] === part.id);
    if (!ids.includes(next.board)) next.board = ids[0] || "uno";
  }
  const error = assignPins(next, parts);
  return error ? { error } : { robot: next };
}

export function detach(robot, parts, mountId) {
  const next = clone(robot);
  next.parts = next.parts.filter((p) => p.mount !== mountId);
  assignPins(next, parts);
  return next;
}

export function setBoard(robot, parts, board) {
  const next = clone(robot);
  const partId = BOARD_PARTS[board];
  const mount = parts[next.base].mounts.find((m) => accepts(m, parts[partId]));
  if (!mount) return { error: "This base has no mounting point for that board." };
  next.board = board;
  next.parts = next.parts.filter((p) => role(parts[p.part]) !== "board");
  next.parts.push({ mount: mount.id, part: partId });
  const error = assignPins(next, parts);
  return error ? { error } : { robot: next };
}

// Signals that have a pin which works, but is a poor choice for them.
function riskySignals(robot, parts) {
  const pins = robot.pins[family(robot.board)] || {};
  return signals(robot, parts).filter((s) => robot.board === "esp32"
    ? STARTUP_PINS.includes(pins[s.key]) && pins[s.key] !== s.preferred.esp32
    : pins[s.key] === 13 && PULL_UP.includes(s.part));
}

const addsRisk = (before, after, parts) => {
  const old = new Set(riskySignals(before, parts).map((s) => s.key));
  return riskySignals(after, parts).some((s) => !old.has(s.key));
};
const needsEsp32 = (part) => signalsOf(part).some((s) => s.espOnly);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Gives the signals with few suitable pins their pins first. On/off sensors, which can use
// almost any pin, take what is left.
function replan(robot, parts) {
  const fam = family(robot.board);
  const list = signals(robot, parts);
  const movable = new Set(robot.parts.map((p) => p.mount).filter((mount) => {
    const own = list.filter((s) => s.mount === mount);
    return own.length && own.every((s) => s.kind === "digital" && s.direction === "input" && inputOnlyAllowed(s, robot.board));
  }));
  const next = clone(robot);
  const first = { ...clone(robot), parts: next.parts.filter((p) => !movable.has(p.mount)) };
  let error = assignPins(first, parts);
  if (!error) {
    next.pins[fam] = first.pins[fam];
    error = assignPins(next, parts);
  }
  return error ? { error } : { robot: next };
}

// Adds a part only when every signal gets a safe pin. With `move`, other sensors may change pins to make room.
// Otherwise explains why; reason is "board" or "pins".
export function attachSafely(robot, parts, mountId, partId, { move = false } = {}) {
  const mount = parts[robot.base].mounts.find((m) => m.id === mountId);
  const part = parts[partId];
  if (!accepts(mount, part) || robot.parts.some((p) => p.mount === mountId)) return attach(robot, parts, mountId, partId);
  const name = mountLabel(mount);
  const board = BOARD_NAMES[robot.board];
  if (needsEsp32(part) && robot.board !== "esp32") {
    return { error: `${part.name} needs an ESP32 board. It does not work with ${board}.`, reason: "board" };
  }
  const result = attach(robot, parts, mountId, partId);
  if (!result.error && !addsRisk(robot, result.robot, parts)) return result;
  if (move) {
    const item = { mount: mountId, part: partId };
    if (part.colours) item.colour = part.colours[mount.colour] !== undefined ? mount.colour : Object.keys(part.colours)[0];
    const moved = replan({ ...robot, parts: [...robot.parts, item] }, parts);
    if (!moved.error && !addsRisk(robot, moved.robot, parts)) return moved;
  }

  const old = new Set(signals(robot, parts).map((s) => s.key));
  const counts = {};
  for (const s of signals({ ...robot, parts: [...robot.parts, { mount: mountId, part: partId }] }, parts)) {
    if (old.has(s.key)) continue;
    const kind = { pwm: "speed-control (PWM) pin", analog: "analogue pin", i2c: "I2C pin" }[s.kind] || "digital pin";
    counts[kind] = (counts[kind] || 0) + 1;
  }
  const needs = Object.entries(counts).map(([kind, n]) => plural(n, kind)).join(" and ");
  return {
    error: `${name} needs ${needs}, and ${board} does not have enough safe pins left. Remove another part first.`,
    reason: "pins",
  };
}

export function setBoardSafely(robot, parts, board, { move = false } = {}) {
  const esp = robot.parts.find((p) => needsEsp32(parts[p.part]));
  if (esp && board !== "esp32") {
    return { error: `${parts[esp.part].name} needs an ESP32 board. Remove it before you choose ${BOARD_NAMES[board]}.` };
  }
  const result = setBoard(robot, parts, board);
  if (!result.error && !addsRisk(robot, result.robot, parts)) return result;
  const mount = parts[robot.base].mounts.find((m) => accepts(m, parts[BOARD_PARTS[board]]));
  if (move && mount) {
    const others = robot.parts.filter((p) => role(parts[p.part]) !== "board");
    const moved = replan({ ...robot, board, parts: [...others, { mount: mount.id, part: BOARD_PARTS[board] }] }, parts);
    if (!moved.error && !addsRisk(robot, moved.robot, parts)) return moved;
  }
  return { error: `${BOARD_NAMES[board]} does not have enough safe pins for all the parts on this robot. Remove some parts first.` };
}

// How many of the board's pins this robot uses.
export function pinCount(robot, parts) {
  const pins = robot.pins?.[family(robot.board)] || {};
  const available = availablePins(robot, parts).map((p) => p.pin);
  const used = new Set(signals(robot, parts).map((s) => pins[s.key]).filter((p) => available.includes(p)));
  return { used: used.size, total: available.length };
}

export function changePin(robot, parts, key, value) {
  const list = signals(robot, parts);
  const signal = list.find((s) => s.key === key);
  const pin = Number(value);
  if (!signal) return { error: "This connection no longer exists." };
  if (value === "" || !Number.isInteger(pin) || !fitsSignal(availablePins(robot, parts), pin, signal, robot.board)) {
    const problem = value !== "" && Number.isInteger(pin) ? signalProblem(robot.board, pin, signal) : "";
    if (problem) return { error: problem };
    return {
      error: signal.kind === "pwm"
        ? `Pin ${value} cannot control motor speed on ${BOARD_NAMES[robot.board]}. Choose a PWM pin.`
        : `Pin ${value} is not available on ${BOARD_NAMES[robot.board]}. Choose another pin.`,
    };
  }
  const current = robot.pins[family(robot.board)] || {};
  const clash = list.find((s) => s.key !== key && current[s.key] === pin && !sharedBus(s, signal));
  if (clash) return { error: `Pin ${pin} is already used by ${clash.label}. Choose a different pin.` };
  const next = clone(robot);
  next.pins[family(robot.board)][key] = pin;
  return { robot: next };
}

export function wiring(robot, parts) {
  const list = attached(robot, parts);
  const board = list.find((a) => role(a.def) === "board");
  const driver = list.find((a) => role(a.def) === "driver");
  const battery = list.find((a) => role(a.def) === "power");
  const pins = robot.pins?.[family(robot.board)] || {};
  const wires = [];
  const boardName = board ? board.def.name : "Board (not added)";

  for (const s of signals(robot, parts)) {
    const a = list.find((x) => x.mount === s.mount);
    if (isElectronics(a)) continue;
    const resistor = !!a.def.builder?.viaResistor || (a.def.needs || []).includes("resistor");
    const unsupported = !!s.espOnly && robot.board !== "esp32";
    wires.push({
      key: s.key,
      from: a.label,
      fromPart: a.mount,
      fromPin: s.pinName.toUpperCase(),
      to: boardName,
      toPart: "board",
      toPin: unsupported ? "Needs ESP32" : (pins[s.key] === null || pins[s.key] === undefined ? "No pin" : `Pin ${SENSOR_DEFS[s.part] && robot.board !== "esp32" && pins[s.key] >= 14 ? "A" + (pins[s.key] - 14) : pins[s.key]}`),
      pin: pins[s.key] ?? null,
      kind: s.kind,
      type: s.direction === "input" ? "input" : "signal",
      via: resistor ? "220 Ω resistor"
        : robot.board === "esp32" && s.direction === "input" && (a.def.power?.outputVolts || 0) > 3.3
          && !SENSOR_DEFS[a.part]?.dualVoltage ? "Voltage divider"
        : robot.board !== "esp32" && a.part === "mpu6050" ? "I2C level shifter" : "",
          connected: !!board && !unsupported && pins[s.key] !== null && pins[s.key] !== undefined,
    });
  }

  for (const a of list) {
    const r = role(a.def);
    if (r === "board" || r === "motor") continue;
    if (isElectronics(a)) {
      const values = {};
      for (const s of ELECTRONICS[a.part].signals) values[s.pin] = pins[`${a.mount}.${s.pin}`] ?? null;
      const index = list.filter((x) => x.part === a.part && isElectronics(x)).findIndex((x) => x.mount === a.mount);
      for (const c of electronicsConnections(a.part, robot.board, values, index)) {
        const toBoard = c.to === "board";
        const supply = a.part === "servo" && c.from === "Red" ? list.find((x) => x.part === "servo-power") : null;
        wires.push({
          ...(c.signal ? { key: `${a.mount}.${c.signal}`, pin: c.value, kind: ELECTRONICS[a.part].signals.find((s) => s.pin === c.signal).kind } : {}),
          from: a.label, fromPart: a.mount, fromPin: c.from,
          to: toBoard ? boardName : supply ? supply.def.name : c.to,
          toPart: toBoard ? "board" : supply ? supply.mount : a.mount,
          toPin: c.pin, type: c.type, via: c.via || "",
          connected: toBoard ? !!board && (!c.signal || c.value !== null) : true,
        });
      }
      continue;
    }
    const defs = a.def.pins || [];
    const hasGround = defs.some((p) => p.kind === "ground");
    if (r === "output") {
      wires.push({ from: a.label, fromPart: a.mount, fromPin: "GND", to: boardName, toPart: "board", toPin: "GND", type: "ground", connected: !!board });
      continue;
    }
    if (r === "power") continue;
    if (r === "servo") {
      const supply = list.find((x) => x.part === "servo-power");
      wires.push({
        from: a.label, fromPart: a.mount, fromPin: "+ (red)",
        to: supply ? supply.def.name : "5–6 V, 5 A supply (not added)",
        toPart: supply?.mount || "power", toPin: "+ 5–6 V",
        type: "power", connected: !!supply,
      });
      wires.push({
        from: a.label, fromPart: a.mount, fromPin: "− (brown)",
        to: supply ? supply.def.name : "5–6 V, 5 A supply (not added)",
        toPart: supply?.mount || "power", toPin: "GND",
        type: "ground", connected: !!supply,
      });
      continue;
    }
    const extra = SENSOR_DEFS[a.part];
    if (extra) {
      for (const p of defs) {
        if (p.kind === "power") {
          const external = !!extra.externalPower;
          wires.push({
            from: a.label, fromPart: a.mount, fromPin: p.name.toUpperCase(),
            to: external ? "Separate 5 V supply (1 A or more)" : boardName,
            toPart: external ? "external-power" : "board",
            toPin: external ? "+ 5V" : extra.only33 || robot.board === "esp32" && extra.dualVoltage ? "3.3V" : "5V",
            type: "power", connected: external || !!board,
          });
        } else if (p.kind === "ground") {
          const secondMpu = a.part === "mpu6050" && p.name === "AD0"
            && list.filter((x) => x.part === "mpu6050").findIndex((x) => x.mount === a.mount) === 1;
          wires.push({
            from: a.label, fromPart: a.mount, fromPin: p.name.toUpperCase(),
            to: extra.externalPower ? `${boardName} and supply ground` : boardName,
            toPart: "board", toPin: secondMpu ? "3.3V" : "GND", type: secondMpu ? "power" : "ground", connected: !!board,
          });
        }
      }
      continue;
    }
    for (const p of defs.filter((p) => p.kind === "power")) {
      if (r === "driver") {
        wires.push({
          from: a.label, fromPart: a.mount, fromPin: p.name.toUpperCase(),
          to: battery ? battery.def.name : "Battery (not added)", toPart: battery?.mount || "battery",
          toPin: "+", type: "power", connected: !!battery,
        });
      } else {
        wires.push({
          from: a.label, fromPart: a.mount, fromPin: p.name.toUpperCase(),
          to: boardName, toPart: "board", toPin: robot.board === "esp32" && a.def.builder?.role !== "distance" ? "3.3V" : "5V",
          type: "power", connected: !!board,
        });
      }
    }
    if (hasGround) {
      wires.push({ from: a.label, fromPart: a.mount, fromPin: "GND", to: boardName, toPart: "board", toPin: "GND", type: "ground", connected: !!board });
    }
  }

  const servoSupply = list.find((x) => x.part === "servo-power");
  if (robot.base === "arm-base" && list.some((a) => role(a.def) === "servo")) {
    wires.push({
      from: servoSupply ? servoSupply.def.name : "5–6 V, 5 A supply (not added)",
      fromPart: servoSupply?.mount || "power", fromPin: "GND",
      to: boardName, toPart: "board", toPin: "GND",
      type: "ground", connected: !!servoSupply && !!board,
    });
  }

  for (const link of motorLinks(robot, parts)) {
    const names = robot.base === "robot-car"
      ? [`${link.side === "left" ? "Left" : "Right"} front motor`, `${link.side === "left" ? "Left" : "Right"} rear motor`]
      : [link.motor.label];
    for (const name of names) {
      wires.push({
        from: name, fromPart: link.motor.mount, fromPin: "A and B",
        to: link.driver ? link.driver.def.name : "Motor driver (not added)",
        toPart: link.driver?.mount || "driver",
        toPin: link.channel ? link.channel.outputs : "—",
        type: "motor", connected: !!link.driver,
      });
    }
  }
  if (battery && driver) {
    wires.push({
      from: battery.label, fromPart: battery.mount, fromPin: "GND",
      to: driver.label, toPart: driver.mount, toPin: "GND",
      type: "ground", connected: true,
    });
  }
  if (driver) {
    wires.push({
      from: driver.label, fromPart: driver.mount, fromPin: "5V",
      to: "Leave unconnected", toPart: "none", toPin: "—",
      type: "power", via: "Do not power the board from the motor driver", connected: true,
    });
  }
  return wires;
}

export function assembled(robot, parts) {
  const instances = [{ id: "base", part: robot.base }];
  for (const a of robot.parts) {
    instances.push({
      id: a.mount,
      part: a.part,
      mount: { on: "base", point: a.mount },
      ...(role(parts[a.part]) === "board" ? { role: "board" } : {}),
    });
    if ((parts[a.part].needs || []).includes("resistor")) {
      instances.push({ id: `${a.mount}-resistor`, part: "resistor", for: a.mount });
    }
    if (isElectronics(a) && a.part === "breadboard") {
      instances.push({ id: `${a.mount}-led`, part: "led", for: a.mount, auxiliary: true });
      instances.push({ id: `${a.mount}-resistor`, part: "resistor", for: a.mount });
    }
    if (isElectronics(a) && a.part === "resistor") {
      instances.push({ id: `${a.mount}-led`, part: "led", for: a.mount, auxiliary: true });
    }
  }
  const pins = robot.pins?.[family(robot.board)] || {};
  const connections = signals(robot, parts).map((s) => ({
    setting: settingName(s.key),
    label: s.label,
    from: "board",
    to: s.key,
    pins: {
      uno: robot.pins.avr?.[s.key],
      nano: robot.pins.avr?.[s.key],
      nanoold: robot.pins.avr?.[s.key],
      esp32: robot.pins.esp32?.[s.key],
    },
    pin: pins[s.key],
  }));
  return { id: robot.id, name: robot.name, version: 1, instances, parts, connections, boardId: robot.board };
}

export const settingName = (key) => "bp_" + key.replace(/[^a-zA-Z0-9_]/g, "_");

export function warnings(robot, parts) {
  const list = attached(robot, parts);
  const result = [];
  if (!list.some((a) => role(a.def) === "board")) result.push("Add a board. The board runs your program.");
  const description = assembled(robot, parts);
  description.connections = description.connections.map((c) => ({ ...c, pins: { [robot.board]: c.pin } }));
  for (const message of checkRobot(description)) {
    let text = message;
    for (const a of list) text = text.replace(`${a.def.name} “${a.mount}”`, a.label);
    result.push(text);
  }
  if (robot.board === "esp32") {
    for (const a of list) {
      if ((a.def.power?.outputVolts || 0) > 3.3 && !SENSOR_DEFS[a.part]?.dualVoltage) {
        result.push(`${a.label} sends ${a.def.power.outputVolts} V. ESP32 pins use 3.3 V, so add a voltage divider.`);
      }
    }
  }
  for (const a of list) {
    if (["mq2-gas", "flame-sensor"].includes(a.part))
      result.push(`${a.def.name}: learning tool only. Do not use it as a safety, gas, smoke or fire alarm.`);
  }
  for (const a of list.filter(isElectronics)) {
    if (a.part === "relay") result.push(`${a.label}: low-voltage learning circuits only. Never connect mains electricity.${robot.board === "esp32" ? " Use a relay module that accepts 3.3 V logic." : ""}`);
    if (a.part === "lcd" && robot.board === "esp32") result.push(`${a.label}: connect SDA and SCL to the ESP32 through a two-way level shifter.`);
    if (a.part === "servo" && !list.some((x) => x.part === "servo-power")) result.push(`${a.label}: use a separate 5 V supply (1 A or more) and join its ground to the board ground.`);
  }
  if (list.filter((a) => a.part === "lcd").length > 2) result.push("Use at most two LCD displays with one board.");
  if (list.filter((a) => a.part === "mpu6050").length > 2)
    result.push("Use at most two MPU6050 sensors with one board.");
  for (const a of list) {
    if (SENSOR_DEFS[a.part]?.espOnly && robot.board !== "esp32")
      result.push(`${a.def.name} needs a classic ESP32. Switch the board to ESP32 to use it on a real robot.`);
  }
  if (robot.base === "arm-base") {
    const chain = [
      ["turntable", "Base turntable"], ["shoulder", "Upper arm"], ["elbow", "Forearm"],
      ["wrist", "Wrist"], ["gripper", "Gripper"],
    ];
    for (let i = 1; i < chain.length; i++) {
      if (list.some((a) => a.mount === chain[i][0]) && !list.some((a) => a.mount === chain[i - 1][0])) {
        result.push(`${chain[i][1]} needs ${chain[i - 1][1].toLowerCase()} to hold it.`);
      }
    }
  }
  if (parts[robot.base].drive && !list.some((a) => role(a.def) === "motor")) {
    result.push("Add motors if you want this robot to move.");
  }
  return [...new Set(result)];
}

export function partsList(robot, parts) {
  const counts = new Map();
  for (const instance of assembled(robot, parts).instances) {
    const part = parts[instance.part];
    const paired = robot.base === "robot-car" && instance.part === "dc-motor";
    const name = paired ? "DC motor and wheel" : part.name + (part.ohms ? ` (${part.ohms} Ω)` : "");
    counts.set(name, (counts.get(name) || 0) + (paired ? 2 : 1));
  }
  return [...counts].map(([name, count]) => ({ name, count }));
}

// Converts saved two-wheel cars to the four-wheel car. Programs and pins stay as saved.
function convertCar(robot, parts) {
  const removed = [];
  const changed = [];
  robot.base = "robot-car";
  robot.parts = robot.parts.filter((item) => {
    if (item.part === "caster") {
      removed.push("Caster wheel");
      return false;
    }
    if (item.part === "dc-motor") {
      changed.push(item.mount === "right-motor"
        ? "Right motor now controls the right front and rear motors"
        : "Left motor now controls the left front and rear motors");
    }
    return true;
  });
  robot.carConversion = { version: 1, removed, changed, blocksChanged: [] };
  return robot;
}

export function loadBuilds(parts) {
  try {
    const raw = localStorage.getItem(STORE);
    const data = JSON.parse(raw || "null");
    if (!data || !Array.isArray(data.robots)) return { version: 1, current: null, robots: [] };
    let converted = false;
    for (const r of data.robots) {
      if (r && r.id && r.base === "chassis-2wd" && parts["robot-car"] && Array.isArray(r.parts)) {
        convertCar(r, parts);
        converted = true;
      }
    }
    if (converted) {
      try {
        if (localStorage.getItem(STORE + "-before-four-wheel") === null) {
          localStorage.setItem(STORE + "-before-four-wheel", raw);
        }
        localStorage.setItem(STORE, JSON.stringify(data));
      } catch (e) {
        // Keep the converted robots available in memory if storage is full.
      }
    }
    data.robots = data.robots.filter((r) => r && r.id && parts[r.base] && Array.isArray(r.parts));
    return data;
  } catch (e) {
    return { version: 1, current: null, robots: [] };
  }
}

export function saveBuilds(data) {
  try {
    localStorage.setItem(STORE, JSON.stringify(data));
    return true;
  } catch (e) {
    return false;
  }
}
