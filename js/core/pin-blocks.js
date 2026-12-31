import { numberShadow } from "../blocks/program.js";
import { envPinProblem } from "../../parts/environment-sensor-defs.js";
import { electronicsPinProblem, sharedI2C } from "../../parts/electronics-defs.js";

const componentProblem = (board, pin, p) => p?.electronics
  ? electronicsPinProblem(board, pin, p.part, p.signal)
  : envPinProblem(board, pin, p?.part, p?.signal);
const sharedPins = (a, b) => !!a && !!b && (
  (a.part === "mpu6050" && b.part === "mpu6050" && a.signal === b.signal)
  || ((a.part === "lcd" || b.part === "lcd") && sharedI2C(a, b)));

export const safeId = (s) => String(s).replace(/[^a-zA-Z0-9_]/g, "_");
const family = (b) => (b === "esp32" ? "esp32" : "avr");
const capital = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);

const AVR_PWM = [3, 5, 6, 9, 10, 11];
const ESP_PINS = [0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39];
const ESP_SAFE = [4, 13, 14, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33];
const ESP_STRAPPING = [0, 2, 5, 12, 15];

export function isPwm(board, pin) {
  if (pin === null || pin === undefined || pin === "") return false;
  pin = Number(pin);
  if (board === "esp32") return ESP_PINS.includes(pin) && pin < 34 && !pinProblem(board, pin, "output");
  return AVR_PWM.includes(pin);
}

export function pinProblem(board, pin, direction = "output", kind = "digital") {
  if (pin === null || pin === undefined || pin === "" || !Number.isInteger(Number(pin))) return "Choose a pin.";
  pin = Number(pin);
  if (board === "esp32") {
    if (pin >= 6 && pin <= 11) return `Pin ${pin} is used by the ESP32 memory. Choose another pin.`;
    if (pin === 1 || pin === 3) return `Pin ${pin} is used by the ESP32 to talk to the computer. Choose another pin.`;
    if (!ESP_PINS.includes(pin)) return `Pin ${pin} is not available on ESP32. Choose another pin.`;
    if (pin === 0) return "Pin 0 controls how the ESP32 starts. Choose another pin.";
    if (pin >= 34 && direction !== "input") return `ESP32 pin ${pin} can only read signals. Choose another pin.`;
  } else {
    if (pin === 0 || pin === 1) return `Pin ${pin} is used by Arduino to talk to the computer. Choose another pin.`;
    if (pin < 0 || pin > 19) return `Pin ${pin} is not available on this Arduino. Choose another pin.`;
  }
  if (kind === "pwm" && !isPwm(board, pin)) {
    return `Pin ${pin} cannot control motor speed. Choose a PWM pin${board === "esp32" ? "" : " (3, 5, 6, 9, 10 or 11)"}.`;
  }
  return "";
}

export function pinLabel(board, pin) {
  pin = Number(pin);
  if (board !== "esp32" && pin >= 14 && pin <= 19) return `A${pin - 14}`;
  return String(pin);
}

function originalGroups(project) {
  const groups = [];
  const pins = new Map(project.config.pins.map((p) => [p.name, p]));
  const add = (id, label, entries, extra = {}) => {
    const list = entries.filter(([name]) => pins.has(name)).map(([name, signal, direction = "output", kind = "digital"]) => ({
      ...pins.get(name), signal, direction, kind,
    }));
    if (list.length) groups.push({ id, label, pins: list, ...extra });
  };
  if (project.id === "traffic-light") {
    for (const c of ["red", "yellow", "green"]) add(c, `${c} light`, [[c, ""]], { light: true });
  } else if (project.id === "line-follower") {
    add("motor_left", "left motor", [["ena", "speed", "output", "pwm"], ["in1", "IN1"], ["in2", "IN2"]]);
    add("motor_right", "right motor", [["enb", "speed", "output", "pwm"], ["in3", "IN3"], ["in4", "IN4"]]);
    add("left", "left line sensor", [["left", "", "input"]]);
    add("right", "right line sensor", [["right", "", "input"]]);
  }
  const covered = new Set(groups.flatMap((g) => g.pins.map((p) => p.name)));
  for (const p of project.config.pins.filter((p) => p.extraSensor)) {
    if (covered.has(p.name)) continue;
    const list = project.config.pins.filter((x) => x.extraSensor && x.worldSensor === p.worldSensor);
    groups.push({ id: p.worldSensor, label: p.label.slice(0, -(p.signal.length + 1)).toLowerCase(), pins: list.map((x) => ({ ...x })), light: false });
    for (const x of list) covered.add(x.name);
  }
  for (const p of project.config.pins.filter((p) => p.worldSensor && p.direction === "output" && !p.extraSensor)) {
    const echo = project.config.pins.find((x) => x.worldSensor === p.worldSensor && x.direction === "input");
    if (echo) {
      groups.push({ id: p.worldSensor, label: p.label.replace(/ Trig$/, "").toLowerCase(), pins: [{ ...p }, { ...echo }] });
      covered.add(p.name);
      covered.add(echo.name);
    }
  }
  for (const p of project.config.pins) {
    if (!covered.has(p.name)) add(p.name, p.label, [[p.name, ""]]);
  }
  return groups;
}

export function createPinSystem(project, settings, boardSelect) {
  const circuit = project.circuit || null; // On the breadboard, wires decide which pins the parts use.
  const groups = circuit ? circuit.groups() : project.built || project.arm ? project.pinGroups : originalGroups(project);
  const byId = new Map();
  const pinInfo = new Map();
  const lights = [];
  function index() {
    byId.clear();
    pinInfo.clear();
    for (const g of groups) {
      byId.set(g.id, g);
      for (const p of g.pins) pinInfo.set(p.name, { ...p, group: g });
    }
    lights.splice(0, lights.length, ...groups.filter((g) => g.light));
  }
  index();
  const isWired = (g) => !circuit || g.pins.some((p) => p.wired !== null);
  const lastWired = new Map();
  const board = () => boardSelect.value;
  let ws = null;
  let known = new Set();
  const memory = { avr: {}, esp32: {} };

  for (const g of groups) for (const p of g.pins) {
    memory.avr[p.name] = p.default;
    memory.esp32[p.name] = p.esp32;
  }

  const current = new Map();
  const lightStates = new Map();

  function defaultFor(p, b = board()) {
    if (circuit) return p.wired;
    const v = memory[family(b)][p.name];
    return v ?? (family(b) === "esp32" ? p.esp32 : p.default);
  }

  function options(p) {
    const b = board();
    const candidates = b === "esp32" ? ESP_PINS : Array.from({ length: 20 }, (_, i) => i);
    const safe = [], unsafe = [];
    for (const n of candidates) {
      const problem = pinProblem(b, n, p.direction, p.kind) || componentProblem(b, n, p);
      let label = pinLabel(b, n);
      if (problem) {
        // Only show unsafe pins that exist on the board, so children can learn why.
        if (b !== "esp32" && n > 13 && n < 14) continue;
        unsafe.push([`${label} ⚠`, String(n)]);
      } else {
        if (isPwm(b, n)) label += " (PWM)";
        if (b === "esp32" && ESP_STRAPPING.includes(n)) label += " (careful)";
        safe.push([label, String(n)]);
      }
    }
    return [["choose…", ""], ...safe, ...unsafe];
  }

  // Pins and lights change with the board and the program, so always use current choices.
  function dynamicDropdown(generator) {
    const field = new Blockly.FieldDropdown(generator);
    field.doClassValidation_ = function (value) {
      return this.getOptions(false).some((option) => option[1] === value) ? value : null;
    };
    return field;
  }

  function refreshDropdowns() {
    if (!ws) return;
    for (const b of ws.getAllBlocks(false)) {
      if (!["bb_set_pins", "bb_light", "bb_light_toggle", "bb_light_brightness"].includes(b.type)) continue;
      let changed = false;
      for (const input of b.inputList) {
        for (const f of input.fieldRow) {
          if (!(f instanceof Blockly.FieldDropdown)) continue;
          const option = f.getOptions(false).find((o) => o[1] === f.getValue());
          if (option && f.selectedOption?.[0] !== option[0]) {
            f.selectedOption = option;
            f.forceRerender();
            changed = true;
          } else if (option) {
            f.selectedOption = option;
          }
        }
      }
      if (changed && b.rendered) b.render();
    }
  }

  function buildPinBlock(block, id) {
    block.groupId = id;
    const g = byId.get(id);
    while (block.inputList.length) block.removeInput(block.inputList[0].name);
    const input = block.appendDummyInput("PINS");
    if (!g) {
      const saved = block.removedLabel || id.replace(/_/g, " ");
      input.appendField(`set ${saved} pins (part removed)`);
    } else if (g.pins.length === 1) {
      const p = g.pins[0];
      input.appendField(`set ${g.label} to pin`);
      input.appendField(dynamicDropdown(() => options(p)), "P0");
    } else {
      input.appendField(`set ${g.label} pins`);
      g.pins.forEach((p, i) => {
        const row = i % 2 === 0 ? block.appendDummyInput(`PINS${i}`) : block.getInput(`PINS${i - 1}`);
        row.appendField(p.signal);
        row.appendField(dynamicDropdown(() => options(p)), `P${i}`);
      });
    }
    if (g) {
      g.pins.forEach((p, i) => {
        const v = defaultFor(p);
        block.getField(`P${i}`).setValue(v === undefined || v === null ? "" : String(v));
      });
    }
  }

  function lightOptions(pwmOnly, field) {
    const result = [];
    for (const g of lights) {
      const p = current.get(g.pins[0].name);
      if (!pwmOnly || isPwm(board(), p)) result.push([g.label.replace(/ light$/, ""), g.id]);
    }
    const selected = field?.getValue?.();
    if (selected && !result.some((o) => o[1] === selected)) {
      const g = byId.get(selected);
      const pin = g && current.get(g.pins[0].name);
      const suffix = pin === null || pin === undefined ? "no pin" : "needs PWM";
      result.push([g ? `${g.label.replace(/ light$/, "")} (${suffix})` : `${selected.replace(/_/g, " ")} (removed)`, selected]);
    }
    if (!result.length) result.push([pwmOnly ? "choose a PWM light" : "no lights", ""]);
    return result;
  }

  function define() {
    Blockly.Blocks.bb_set_pins = {
      init() {
        this.setPreviousStatement(true);
        this.setNextStatement(true);
        this.setColour(30);
        this.setTooltip("Choose the pin where this part is connected. Connect this block under when Arduino starts.");
        this.appendDummyInput("PINS");
      },
      saveExtraState() {
        const label = byId.get(this.groupId)?.label || this.removedLabel;
        return {
          group: this.groupId,
          ...(label ? { label } : {}),
          ...(this.removedPins ? { removedPins: this.removedPins } : {}),
        };
      },
      loadExtraState(state) {
        this.removedLabel = state?.label || "";
        buildPinBlock(this, state?.group || "");
        if (state?.removedPins) {
          if (!byId.has(this.groupId)) this.removedPins = { ...state.removedPins };
          else {
            for (const [name, value] of Object.entries(state.removedPins)) {
              this.getField(name)?.setValue(value);
            }
          }
        }
      },
    };
    // New blocks dragged from the toolbox receive extraState after creation.
    const lightField = (pwm) => {
      const f = dynamicDropdown(function () { return lightOptions(pwm, this); });
      // Saved programs can load a light block before its pin blocks are read.
      // Keep the chosen light; validation explains if it needs a PWM pin.
      f.doClassValidation_ = function (value) {
        if (typeof value === "string") return value;
        return null;
      };
      return f;
    };
    const baseLight = (b) => {
      b.setPreviousStatement(true);
      b.setNextStatement(true);
      b.setColour(210);
    };
    Blockly.Blocks.bb_light = {
      init() {
        this.appendDummyInput().appendField("turn").appendField(lightField(false), "L").appendField("light")
          .appendField(new Blockly.FieldDropdown([["on", "HIGH"], ["off", "LOW"]]), "V");
        baseLight(this);
        this.setTooltip("Turn the chosen light on or off.");
      },
    };
    Blockly.Blocks.bb_light_toggle = {
      init() {
        this.appendDummyInput().appendField("toggle").appendField(lightField(false), "L").appendField("light");
        baseLight(this);
        this.setTooltip("If the light is on, turn it off. If it is off, turn it on.");
      },
    };
    Blockly.Blocks.bb_light_brightness = {
      init() {
        this.appendDummyInput().appendField("set").appendField(lightField(true), "L").appendField("light");
        this.appendValueInput("B").setCheck("Number").appendField("brightness");
        this.appendDummyInput().appendField("%");
        this.setInputsInline(true);
        baseLight(this);
        this.setTooltip("Set how bright the light is, from 0% to 100%. The light must use a PWM pin.");
      },
    };
  }

  function pinToolbox(g) {
    return { kind: "block", type: "bb_set_pins", extraState: { group: g.id } };
  }

  function toolboxCategories(existing) {
    const result = [];
    if (groups.length) {
      result.push({ name: "Pins", colour: 30, blocks: groups.map(pinToolbox) });
    }
    for (const c of existing) {
      if (c.name !== "Lights") result.push(c);
    }
    if (lights.length) {
      const first = lights[0].id;
      const pwm = lights.find((g) => isPwm(board(), current.has(g.pins[0].name) ? current.get(g.pins[0].name) : defaultFor(g.pins[0])));
      const list = [
        { kind: "block", type: "bb_light", fields: { L: first, V: "HIGH" } },
        { kind: "block", type: "bb_light", fields: { L: first, V: "LOW" } },
        { kind: "block", type: "bb_light_toggle", fields: { L: first } },
      ];
      if (pwm) {
        list.push({ kind: "block", type: "bb_light_brightness", fields: { L: pwm.id }, inputs: { B: numberShadow(50) } });
      }
      if (project.arm) {
        const own = existing.filter((c) => c.name === "Lights").flatMap((c) => c.blocks);
        result.push({ name: "Lights", colour: 210, blocks: [...own, ...list] });
      } else result.push({ name: "Lights", colour: 210, blocks: list });
    } else if (project.arm) {
      result.push(...existing.filter((c) => c.name === "Lights"));
    }
    return result;
  }

  // Which pin settings a block needs.
  function required(b) {
    const t = b.type;
    if (["bb_light", "bb_light_toggle", "bb_light_brightness"].includes(t)) {
      const g = byId.get(b.getFieldValue("L"));
      return g ? g.pins.map((p) => p.name) : [];
    }
    if (t === "light") return [b.getFieldValue("C")];
    if (t === "lf_sensor") return [b.getFieldValue("SIDE")];
    if (t.startsWith("lf_")) return groups.filter((g) => g.id.startsWith("motor_")).flatMap((g) => g.pins.map((p) => p.name));
    if (project.pinActions?.[t]) return project.pinActions[t];
    return [];
  }

  function connected(b) {
    const root = b.getRootBlock();
    return root.type === "start" && b.isEnabled();
  }

  function readPins() {
    const values = new Map();
    const assignments = [];
    if (!ws) return { values, assignments };
    for (const b of ws.getAllBlocks(false)) {
      if (b.type !== "bb_set_pins" || !connected(b)) continue;
      const g = byId.get(b.groupId);
      if (!g) continue;
      g.pins.forEach((p, i) => {
        const raw = b.getFieldValue(`P${i}`);
        const value = raw === "" || raw === null || raw === undefined ? null : Number(raw);
        assignments.push({ block: b, group: g, pin: p, value });
        if (!values.has(p.name)) values.set(p.name, value);
      });
    }
    return { values, assignments };
  }

  function sync() {
    const { values } = readPins();
    current.clear();
    for (const [name, p] of pinInfo) {
      const v = values.has(name) ? values.get(name) : null;
      current.set(name, v);
      settings.setPin?.(name, v);
    }
    refreshDropdowns();
  }

  // Compares a pin in the program with the wires on the breadboard.
  function wireProblem(p, label, value) {
    if (p.wired === value) return "";
    const chosen = pinLabel(board(), value);
    return p.wired === null
      ? `${capital(label)} uses pin ${chosen} in this program, but no wire connects it to a board pin.`
      : `${capital(label)} uses pin ${chosen} in this program, but its wire goes to pin ${pinLabel(board(), p.wired)}. Change the pin in this block or move the wire.`;
  }

  function validate() {
    const issues = [];
    if (!ws) return issues;
    const b = board();
    const { values, assignments } = readPins();
    const add = (block, message, level = "error") => {
      if (!issues.some((i) => i.block === block && i.message === message)) issues.push({ block, message, level });
    };
    const seenGroups = new Map();
    for (const a of assignments) {
      const first = seenGroups.get(a.group.id);
      if (first && first !== a.block) add(a.block, `${capital(a.group.label)} has two set pin blocks. Delete one of them.`);
      else seenGroups.set(a.group.id, a.block);

      const label = a.group.pins.length > 1 ? `${a.group.label} ${a.pin.signal}` : a.group.label;
      if (a.pin.part === "rplidar-a1" && b !== "esp32") {
        add(a.block, "RPLIDAR A1 needs a classic ESP32. Choose ESP32 to use it on a real robot.", "warning");
        continue;
      }
      if (a.value === null) {
        add(a.block, circuit && a.pin.wired === null
          ? `${capital(label)} is not connected to a board pin. Connect it with wires first.`
          : `${capital(label)} has no pin. Choose a pin in this block.`);
        continue;
      }
      const problem = pinProblem(b, a.value, a.pin.direction, a.pin.kind) || componentProblem(b, a.value, a.pin);
      if (problem) add(a.block, `${capital(label)}: ${problem}`);
      else if (b === "esp32" && ESP_STRAPPING.includes(a.value)) {
        add(a.block, `ESP32 pin ${a.value} can affect how the board starts. A safer choice is ${ESP_SAFE.join(", ")}.`, "warning");
      }
      const loose = circuit && wireProblem(a.pin, label, a.value);
      if (loose) add(a.block, loose, "warning");
      const clash = assignments.find((o) => o !== a && o.value === a.value && o.pin.name !== a.pin.name
        && !sharedPins(a.pin, o.pin) && !(circuit && a.group.light && o.group.light));
      if (clash) {
        const other = clash.group.pins.length > 1 ? `${clash.group.label} ${clash.pin.signal}` : clash.group.label;
        add(a.block, `${capital(label)} and ${other} both use pin ${pinLabel(b, a.value)}. ${circuit ? "They will work together." : "Choose a different pin."}`, circuit ? "warning" : "error");
      }
    }

    for (const block of ws.getAllBlocks(false)) {
      if (block.type === "bb_set_pins" || !connected(block)) continue;
      for (const name of required(block)) {
        const p = pinInfo.get(name);
        if (!p) continue;
        if (circuit && p.wired === null && values.get(name) === undefined) {
          add(block, `${capital(p.group.label)} is not connected to a board pin. Connect it with wires first.`);
        } else if (!values.has(name)) {
          const loose = ws.getAllBlocks(false).find((x) => x.type === "bb_set_pins" && x.groupId === p.group.id);
          add(block, loose
            ? `${capital(p.group.label)} has no pin. Connect its set pin block to “when Arduino starts”.`
            : `${capital(p.group.label)} has no pin. Add a set pin block from Pins.`);
        }
      }
      if (block.type === "bb_light_brightness") {
        const g = byId.get(block.getFieldValue("L"));
        const v = g && values.get(g.pins[0].name);
        if (v !== undefined && v !== null && !isPwm(b, v)) {
          add(block, `${capital(g.label)} uses pin ${pinLabel(b, v)}, which cannot change brightness. Choose a PWM pin in its set pin block.`);
        }
        if (!g) add(block, "This light has no pin. Choose a light that uses a PWM pin.");
      } else if ((block.type === "bb_light" || block.type === "bb_light_toggle") && !byId.get(block.getFieldValue("L"))) {
        add(block, circuit ? "This light was removed from the circuit. Choose another light or add it back."
          : "This light was removed. Choose another light or add the light back with Edit robot.");
      }
    }
    if (circuit) for (const i of circuit.issues(ws.getAllBlocks(false).filter(connected))) add(i.block, i.message, i.level);
    return issues;
  }

  function showWarnings() {
    if (!ws) return [];
    const issues = validate();
    const messages = new Map();
    for (const i of issues) {
      if (!messages.has(i.block)) messages.set(i.block, []);
      messages.get(i.block).push(i.message);
    }
    for (const b of ws.getAllBlocks(false)) {
      const text = messages.get(b)?.join("\n") || null;
      if ((b.__pinWarning || null) !== text) {
        b.setWarningText(text);
        b.__pinWarning = text;
      }
    }
    return issues;
  }

  function insertPins(ids) {
    if (!ids.length) return;
    let start = ws.getBlocksByType("start")[0];
    for (const id of ids) {
      const g = byId.get(id);
      if (!g) continue;
      const b = ws.newBlock("bb_set_pins");
      buildPinBlock(b, id);
      b.initSvg();
      b.render();
      if (start) {
        // Add after the pin blocks already at the beginning of the program.
        let previous = start;
        while (previous.getNextBlock()?.type === "bb_set_pins") previous = previous.getNextBlock();
        const next = previous.getNextBlock();
        if (next) previous.nextConnection.disconnect();
        previous.nextConnection.connect(b.previousConnection);
        if (next) b.nextConnection.connect(next.previousConnection);
      } else {
        b.moveBy(30, 30 + ws.getTopBlocks(false).length * 60);
      }
    }
  }

  function convertLights(data) {
    const mapping = new Map();
    if (project.id === "traffic-light") {
      // Original traffic light blocks are converted below.
    }
    for (const [type, names] of Object.entries(project.lightActions || {})) mapping.set(type, names);
    const walk = (v) => {
      if (!v || typeof v !== "object") return;
      if (v.type === "light" && project.id === "traffic-light") {
        v.type = "bb_light";
        v.fields = { L: v.fields?.C || "red", V: v.fields?.V || "HIGH" };
      } else if (mapping.has(v.type)) {
        const light = mapping.get(v.type);
        v.type = "bb_light";
        v.fields = { L: light, V: v.fields?.V || "HIGH" };
      }
      Object.values(v).forEach(walk);
    };
    const copy = JSON.parse(JSON.stringify(data));
    walk(copy);
    return copy;
  }

  function setBlockPins(block, source) {
    const g = byId.get(block.groupId);
    if (!g) return;
    g.pins.forEach((p, i) => {
      const v = source(p);
      block.getField(`P${i}`)?.setValue(v === undefined || v === null ? "" : String(v));
    });
  }

  function remember() {
    if (!ws) return;
    for (const b of ws.getBlocksByType("bb_set_pins", false)) {
      const g = byId.get(b.groupId);
      if (!g) continue;
      g.pins.forEach((p, i) => {
        const raw = b.getFieldValue(`P${i}`);
        if (raw !== "" && raw !== null) memory[family(activeBoard)][p.name] = Number(raw);
      });
    }
  }

  let activeBoard = board();

  // Blocks for a part that is missing now stay in the program but do nothing.
  function markRemoved() {
    for (const b of ws.getAllBlocks(false)) {
      if (b.type === "bb_set_pins") b.setDisabledReason(!byId.has(b.groupId), "removed-part");
      if (["bb_light", "bb_light_toggle", "bb_light_brightness"].includes(b.type)) {
        const l = b.getFieldValue("L");
        b.setDisabledReason(!!l && !byId.has(l), "removed-part");
      }
    }
  }

  function rememberWires() {
    for (const [name, p] of pinInfo) if (p.wired !== null && p.wired !== undefined) lastWired.set(name, p.wired);
  }

  // The breadboard changed: pin blocks follow the wires. A pin that the student chose differently stays and gets a warning.
  // Returns true when the program changed.
  function setGroups(next) {
    const before = new Map(groups.map((g) => [g.id, g]));
    groups.splice(0, groups.length, ...next);
    index();
    if (!ws) return false;
    let changed = false;
    Blockly.Events.disable();
    try {
      const present = new Set();
      for (const b of ws.getBlocksByType("bb_set_pins", false)) {
        const g = byId.get(b.groupId), old = before.get(b.groupId);
        if (!g) {
          if (old) { b.dispose(true); changed = true; }
          continue;
        }
        present.add(g.id);
        const values = g.pins.map((p, i) => b.getFieldValue(`P${i}`) ?? "");
        if (!old || old.label !== g.label) {
          b.removedLabel = "";
          buildPinBlock(b, g.id);
        }
        g.pins.forEach((p, i) => {
          const follow = p.wired !== null && (values[i] === "" || values[i] === String(lastWired.get(p.name)));
          const value = follow ? String(p.wired) : values[i];
          if (value !== values[i]) changed = true;
          if (b.getFieldValue(`P${i}`) !== value) b.getField(`P${i}`).setValue(value);
        });
        if (b.rendered) b.render();
      }
      for (const id of before.keys()) {
        if (byId.has(id)) continue;
        known.delete(id);
        for (const p of before.get(id).pins) lastWired.delete(p.name);
      }
      const added = groups.filter((g) => isWired(g) && !known.has(g.id) && !present.has(g.id));
      insertPins(added.map((g) => g.id));
      for (const g of groups) if (isWired(g)) known.add(g.id);
      if (added.length) changed = true;
      markRemoved();
      rememberWires();
    } finally {
      Blockly.Events.enable();
    }
    if (changed) ws.clearUndo();
    sync();
    return changed;
  }

  function changeBoard(next) {
    if (circuit) {
      activeBoard = next;
      refreshDropdowns();
      showWarnings();
      return;
    }
    const previous = activeBoard;
    if (family(previous) === family(next)) {
      activeBoard = next;
      showWarnings();
      return;
    }
    remember();
    activeBoard = next;
    Blockly.Events.disable();
    try {
      for (const b of ws.getBlocksByType("bb_set_pins", false)) {
        setBlockPins(b, (p) => memory[family(next)][p.name]);
        b.render();
      }
    } finally {
      Blockly.Events.enable();
    }
    ws.clearUndo();
    sync();
    showWarnings();
  }

  return {
    groups, lights, define, setGroups, toolboxCategories, required, validate, showWarnings, sync, changeBoard,
    attach(workspace) { ws = workspace; },

    prepare(data) {
      const copy = convertLights(data);
      const meta = copy.bbPins;
      const keepRemoved = (v) => {
        if (!v || typeof v !== "object") return;
        if (v.type === "bb_set_pins" && v.extraState && !byId.has(v.extraState.group) && v.fields) {
          v.extraState.removedPins = { ...(v.extraState.removedPins || {}), ...v.fields };
        }
        Object.values(v).forEach(keepRemoved);
      };
      keepRemoved(copy);
      if (circuit) boardSelect.value = circuit.board(meta?.board);
      else if (meta && !project.built && meta.board && [...boardSelect.options].some((o) => o.value === meta.board)) {
        boardSelect.value = meta.board;
      }
      if (meta?.memory) {
        for (const f of ["avr", "esp32"]) Object.assign(memory[f], meta.memory[f] || {});
      }
      return copy;
    },

    loaded(data) {
      const meta = data?.bbPins;
      activeBoard = board();
      Blockly.Events.disable();
      try {
        if (meta) {
          known = new Set(meta.known || []);
          if (!circuit && meta.board && family(meta.board) !== family(activeBoard)) {
            // The board was changed in the robot editor.
            for (const b of ws.getBlocksByType("bb_set_pins", false)) {
              setBlockPins(b, (p) => family(activeBoard) === "esp32" ? p.esp32 : p.default);
            }
          }
        } else {
          known = new Set();
        }
        const existing = new Set(ws.getBlocksByType("bb_set_pins", false).map((b) => b.groupId));
        insertPins(groups.filter((g) => isWired(g) && !known.has(g.id) && !existing.has(g.id)).map((g) => g.id));
        for (const g of groups) if (isWired(g)) known.add(g.id);
        markRemoved();
        rememberWires();
      } finally {
        Blockly.Events.enable();
      }
      sync();
      showWarnings();
      ws.clearUndo();
    },

    metadata() {
      remember();
      return { version: 1, board: activeBoard, known: [...known], memory: JSON.parse(JSON.stringify(memory)) };
    },

    pin(name) {
      return current.has(name) ? current.get(name) : null;
    },

    // Save valid choices back to a custom robot so its wiring diagram matches.
    persistCustom() {
      if (!project.built) return;
      try {
        const data = JSON.parse(localStorage.getItem("bb2-built-robots"));
        const robot = data?.robots?.find((r) => r.id === project.built.id);
        if (!robot) return;
        const fam = family(activeBoard);
        const pins = { ...(robot.pins?.[fam] || {}) };
        for (const [name, value] of current) {
          const p = pinInfo.get(name);
          if (p?.key && value !== null) pins[p.key] = value;
        }
        const values = Object.values(pins);
        if (new Set(values).size !== values.length) {
          const entries = Object.entries(pins);
          const info = (key) => [...pinInfo.values()].find((p) => p.key === key);
          const clash = entries.some(([key, value], i) => entries.some(([other, v], j) => {
            if (j <= i || v !== value) return false;
            const a = info(key), b = info(other);
            return !sharedPins(a, b);
          }));
          if (clash) return;
        }
        for (const [name, value] of current) {
          const p = pinInfo.get(name);
          if (value !== null && (pinProblem(activeBoard, value, p.direction, p.kind) || componentProblem(activeBoard, value, p))) return;
        }
        if (JSON.stringify(pins) === JSON.stringify(robot.pins?.[fam] || {})) return;
        robot.pins ||= {};
        robot.pins[fam] = pins;
        localStorage.setItem("bb2-built-robots", JSON.stringify(data));
      } catch (e) {
        console.warn("Could not save pins.", e);
      }
    },

    setupLines() {
      const lines = [];
      const map = new Map();
      const { assignments } = readPins();
      for (const a of assignments) {
        if (a.value === null) continue;
        if (a.pin.electronics && a.pin.kind === "i2c") continue;
        const pullup = a.pin.electronics && ["button", "switch"].includes(a.pin.part);
        const mode = a.pin.direction === "input" ? (pullup ? "INPUT_PULLUP" : "INPUT") : "OUTPUT";
        const comment = `// ${a.group.label}${a.pin.signal ? " " + a.pin.signal : ""}`;
        if (a.pin.electronics && a.pin.part === "relay") {
          // Active-low relay: start switched off.
          lines.push({ block: a.block, line: `  digitalWrite(${a.value}, HIGH); ${comment}`, pin: a.value, mode: "PRESET" });
        }
        const line = `  pinMode(${a.value}, ${mode}); ${comment}`;
        lines.push({ block: a.block, line, pin: a.value, mode });
      }
      return lines;
    },

    resetLights() {
      lightStates.clear();
    },

    simulateLight(b, ev, io) {
      const g = byId.get(b.getFieldValue("L"));
      if (!g) return;
      const pin = current.get(g.pins[0].name);
      if (pin === null || pin === undefined) return;
      let level = lightStates.get(g.id) || 0;
      if (b.type === "bb_light") level = b.getFieldValue("V") === "LOW" ? 0 : 1;
      else if (b.type === "bb_light_toggle") level = level > 0 ? 0 : 1;
      else {
        const value = Number(ev(b.getInputTargetBlock("B")));
        level = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0)) / 100;
      }
      lightStates.set(g.id, level);
      io.writePin(pin, level > 0, level);
    },
  };
}
