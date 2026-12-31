// Checks a connection list the way a circuit tester would: it follows every
// joined point (a "net") and looks at what is connected to it.
import { silkPin, boardPinSpot } from "./board-pins.js";
import { breadboardPlan, stripOf } from "./breadboard-plan.js";
import { checkModuleNotes, endText, isWire, pinsOfPart } from "./connections.js";

const ESP_ADC = [32, 33, 34, 35, 36, 39];
const ESP_FORBIDDEN = [0, 1, 3, 6, 7, 8, 9, 10, 11];
const ESP_BOOT = { 2: 1, 5: 1, 12: 1, 15: 1 };
const UNO_PWM = [3, 5, 6, 9, 10, 11];

const endKey = (e) => `${e.id}|${e.rail || e.pin}`;

export function netsOf(list) {
  const parent = new Map();
  const find = (k) => {
    if (!parent.has(k)) parent.set(k, k);
    while (parent.get(k) !== k) k = parent.get(k);
    return k;
  };
  const ends = new Map();
  for (const c of list) {
    if (!isWire(c)) continue;
    for (const e of [c.from, c.to]) {
      const k = endKey(e);
      find(k);
      if (!ends.has(k)) ends.set(k, []);
      ends.get(k).push(e);
    }
    parent.set(find(endKey(c.from)), find(endKey(c.to)));
  }
  const nets = new Map();
  for (const k of ends.keys()) {
    const root = find(k);
    if (!nets.has(root)) nets.set(root, { ends: [], ids: new Set() });
    nets.get(root).ends.push(...ends.get(k));
  }
  for (const c of list) if (isWire(c)) nets.get(find(endKey(c.from))).ids.add(c.id);
  return { all: [...nets.values()], of: (e) => (parent.has(endKey(e)) ? nets.get(find(endKey(e))) : null) };
}

const boardVolts = (board, pin) => pin === "5V" || (pin === "VIN" && board === "esp32") ? 5
  : pin === "3.3V" || pin === "3V3" ? 3.3 : pin === "VIN" ? 9 : null;

export function checkConnections(list, { board } = {}) {
  const issues = [];
  const add = (level, message, ids = []) => {
    if (!issues.some((i) => i.message === message)) issues.push({ level, message, ids: [...ids] });
  };
  const wires = (list || []).filter(isWire);
  if (!wires.length) return [{ level: "warning", message: "There are no connections to check yet.", ids: [] }];
  const esp = board === "esp32";
  const nets = netsOf(wires);

  // 1. Missing connections.
  for (const c of wires) {
    if (c.missing) add("error", c.missing, [c.id]);
    else if (!c.from?.pin || !c.to?.pin) add("error", `${c.label || "A connection"} has only one end.`, [c.id]);
    for (const e of [c.from, c.to]) {
      if (e.id === "board" && !c.missing && !boardPinSpot(board, e)) add("error", `This board has no pin called ${e.pin}.`, [c.id]);
    }
  }
  const parts = new Map();
  for (const c of list) {
    for (const e of [c.from, c.to]) {
      if (!e?.id || ["board", "none"].includes(e.id) || e.rail) continue;
      if (!parts.has(e.id)) parts.set(e.id, { id: e.id, name: e.name, part: e.part, pins: new Map(), group: e.group });
      if (!parts.get(e.id).pins.has(e.pin)) parts.get(e.id).pins.set(e.pin, e);
    }
  }
  for (const p of parts.values()) {
    if (["load", "load-supply", "shifter"].includes(p.part)) continue;
    const needed = p.part === "l298n" ? ["12V", "GND"] : pinsOfPart(p.part);
    const missing = needed.filter((pin) => !p.pins.has(pin));
    if (missing.length && !wires.some((c) => c.missing && (c.to.id === p.id || c.from.id === p.id))) {
      add("error", `${p.name}: ${missing.join(" and ")} ${missing.length > 1 ? "are" : "is"} not connected.`, wires.filter((c) => [c.from.id, c.to.id].includes(p.id)).map((c) => c.id));
    }
  }

  // Voltage that a component pin can send out.
  const supplyVolts = (net) => {
    let v = null;
    for (const e of net?.ends || []) {
      const x = e.id === "board" ? boardVolts(board, e.pin) : e.source ? 5 : null;
      if (x !== null) v = Math.max(v ?? 0, x);
    }
    return v;
  };
  const outputVolts = (e) => {
    if (!e.volts) return null;
    if (!e.follows) return e.volts;
    const vcc = parts.get(e.id)?.pins.get(e.follows);
    return Math.min(e.volts, supplyVolts(vcc && nets.of(vcc)) ?? e.volts);
  };
  const netVolts = (net) => {
    let v = supplyVolts(net);
    for (const e of net?.ends || []) {
      const x = outputVolts(e);
      if (x) v = Math.max(v ?? 0, x);
    }
    return v;
  };
  const isGround = (net) => net.ends.some((e) => (e.id === "board" && e.pin === "GND") || e.ground);
  const resistors = [...parts.values()].filter((p) => p.part === "resistor");
  const across = (net) => resistors.flatMap((r) => {
    const [a, b] = ["lead 1", "lead 2"].map((pin) => r.pins.get(pin) && nets.of(r.pins.get(pin)));
    const ohms = [...r.pins.values()][0].ohms;
    return a === net && b && b !== net ? [{ r, ohms, other: b }] : b === net && a && a !== net ? [{ r, ohms, other: a }] : [];
  });

  for (const net of nets.all) {
    // 2. Short circuits.
    const sources = new Set(net.ends.flatMap((e) => {
      if (e.source) return [e.source];
      const v = e.id === "board" ? boardVolts(board, e.pin) : null;
      return v ? [`${e.pin} on the board`] : [];
    }));
    const names = [...sources].map((s) => parts.get(s)?.name || s);
    if (isGround(net) && sources.size) add("error", `Short circuit: ${names.join(" and ")} is joined to GND.`, net.ids);
    if (sources.size > 1) add("error", `Two power supplies are joined: ${names.join(" and ")}.`, net.ids);

    // 3. Pin clashes.
    const gpio = [...new Set(net.ends.filter((e) => e.id === "board" && e.gpio !== null && e.gpio !== undefined).map((e) => e.gpio))];
    if (gpio.length > 1) add("error", `Pin clash: ${gpio.map((n) => silkPin(board, n)).join(" and ")} are joined together.`, net.ids);
    if (gpio.length && isGround(net)) add("error", `Short circuit: signal pin ${silkPin(board, gpio[0])} is joined to GND.`, net.ids);
    if (gpio.length && sources.size) add("error", `Signal pin ${silkPin(board, gpio[0])} is joined to a power pin.`, net.ids);

    // 4. 5 V on ESP32 pins.
    if (esp && gpio.length) {
      const v = netVolts(net);
      const pin = silkPin(board, gpio[0]);
      if (v > 3.4) {
        const from = net.ends.find((e) => outputVolts(e) > 3.4 || e.source || (e.id === "board" && boardVolts(board, e.pin) > 3.4));
        add("error", `${endText(from)} can put ${v} V on ${pin}. ESP32 pins accept 3.3 V. Use a voltage divider or level shifter.`, net.ids);
      }
      const links = across(net);
      for (const link of links) {
        const high = netVolts(link.other);
        if (!(high > 3.4)) continue;
        const low = links.find((l) => isGround(l.other));
        if (!low) add("error", `The voltage divider on ${pin} has no resistor to GND. ${pin} would receive ${high} V.`, net.ids);
        else if (high * low.ohms / (low.ohms + link.ohms) > 3.5) add("error", `The voltage divider on ${pin} gives more than 3.3 V. Use 1 kΩ and 2 kΩ as shown.`, net.ids);
      }
    }

    // 5. Motors and their supplies must stay away from board pins.
    const motor = net.ends.find((e) => e.motorPower);
    const boardEnd = net.ends.find((e) => e.id === "board");
    if (motor && boardEnd && !isGround(net)) {
      add("error", `${motor.name} is powered from board pin ${boardEnd.pin}. Use its separate supply, and share only GND.`, net.ids);
    }
  }

  // The board pin that the wire really starts from.
  const usedPin = (c) => (c.from.id === "board" ? c.from.gpio : null) ?? c.pin ?? null;
  const byPin = new Map();
  for (const c of wires) {
    if (usedPin(c) === null) continue;
    const pin = usedPin(c);
    if (!byPin.has(pin)) byPin.set(pin, []);
    byPin.get(pin).push(c);
  }
  for (const [pin, group] of byPin) {
    const owners = [...new Map(group.map((c) => [c.key, c])).values()];
    const shared = owners.every((c) => c.share && c.share === owners[0].share);
    if (owners.length > 1 && !shared) {
      add("error", `Pin clash: ${owners.map((c) => `${parts.get(c.group)?.name || c.to.name} ${c.signalName}`).join(" and ")} both use pin ${silkPin(board, pin)}.`, group.map((c) => c.id));
    }
  }

  // 6. Pins that cannot do the job.
  const servo = wires.some((c) => c.to.part === "servo");
  for (const c of wires) {
    if (usedPin(c) === null) continue;
    const n = usedPin(c);
    const pin = silkPin(board, n);
    const what = `${parts.get(c.group)?.name || c.to.name} ${c.signalName}`;
    if (esp) {
      if (ESP_FORBIDDEN.includes(n)) add("error", `${pin} is reserved on the ESP32. Choose another pin for ${what}.`, [c.id]);
      if (c.signalKind === "analog" && !ESP_ADC.includes(n)) add("error", `${what} needs an analogue pin: D32, D33, D34, D35, VP or VN.`, [c.id]);
      if (n >= 34 && c.type === "signal") add("error", `${pin} can only read signals. It cannot control ${what}.`, [c.id]);
      if (n >= 34 && ["button", "switch"].includes(c.to.part)) add("error", `${pin} has no internal pull-up. Choose another pin for ${what}.`, [c.id]);
      if (ESP_BOOT[n]) add("warning", `${pin} is read while the ESP32 starts. If it does not start or upload, unplug ${what} first.`, [c.id]);
    } else {
      if (n <= 1) add("error", `${pin} is used by USB. Choose another pin for ${what}.`, [c.id]);
      if (n > 19) add("error", `This board has no pin ${n} for ${what}.`, [c.id]);
      if (c.signalKind === "analog" && n < 14) add("error", `${what} needs an analogue pin from A0 to A5.`, [c.id]);
      if (c.signalKind === "pwm" && !UNO_PWM.includes(n)) add("error", `${pin} cannot control speed. ${what} needs D3, D5, D6, D9, D10 or D11.`, [c.id]);
      if (c.signalKind === "pwm" && servo && [9, 10].includes(n)) add("warning", `A servo stops speed control on ${pin}. Choose D3, D5, D6 or D11 for ${what}.`, [c.id]);
    }
  }

  // 7. Every LED needs its own resistor.
  for (const p of parts.values()) {
    if (p.part !== "led") continue;
    const [long, shortLeg] = ["Long leg (+)", "Short leg (−)"].map((pin) => p.pins.get(pin) && nets.of(p.pins.get(pin)));
    const near = [long, shortLeg].filter(Boolean).flatMap((n) => across(n));
    const ids = [...(long?.ids || []), ...(shortLeg?.ids || [])];
    if (!near.length) add("error", `${p.name} has no resistor. Add a 220 Ω resistor in series.`, ids);
    else if (near.every((l) => l.ohms < 100)) add("error", `The resistor for ${p.name} is too small. Use 220 Ω.`, ids);
    if (long && isGround(long)) add("error", `${p.name} is the wrong way round. The long leg must face the signal pin.`, ids);
  }

  // 8. All grounds must be one net.
  const grounds = nets.all.filter((n) => isGround(n));
  const main = grounds.find((n) => n.ends.some((e) => e.id === "board"));
  for (const n of grounds) {
    if (n === main) continue;
    const e = n.ends.find((x) => x.ground);
    add("error", `${endText(e)} is not joined to the board GND. Join every ground together.`, n.ids);
  }

  // 9. Breadboard rows must agree with the list.
  const plan = breadboardPlan(list);
  if (plan) {
    const rows = new Map();
    const put = (bb, hole, net, id) => {
      const key = `${bb}:${/^(top|bottom)/.test(hole) ? hole.split(" ")[0] : stripOf(hole)}`;
      if (!rows.has(key)) rows.set(key, new Map());
      rows.get(key).set(net, id);
    };
    for (const p of plan.parts) {
      for (const [pin, hole] of Object.entries(p.pins)) {
        const e = parts.get(p.id)?.pins.get(pin);
        const net = e && nets.of(e);
        if (net) put(p.bb, hole, net, [...net.ids][0]);
      }
    }
    for (const j of plan.jumpers) {
      put(j.bb, j.from, nets.of(j.c.from), j.id);
      if (j.to) put(j.bbTo, j.to, nets.of(j.c.from), j.id);
    }
    for (const [key, found] of rows) {
      if (found.size > 1) add("error", `Short circuit on the breadboard in ${key.split(":")[1]}: two different connections share these holes.`, [...found.values()]);
    }
    if (plan.problems.length) add("error", "There are not enough free holes for this circuit. Use a larger breadboard.", plan.problems);
  }

  const failed = issues.some((i) => i.level === "error");
  for (const n of checkModuleNotes(list)) add("module", `Check your module: ${n.name} — ${n.text}.`, n.ids);
  if (!failed) {
    issues.unshift({
      level: "ok", ids: [],
      message: "All automatic checks passed: no missing connections, pin clashes, short circuits, 5 V on ESP32 pins, LEDs without resistors or motors powered from board pins.",
    });
  }
  return issues;
}
