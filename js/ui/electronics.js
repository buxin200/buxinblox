import { ELECTRONICS, isElectronics, electronicsConnections } from "../../parts/electronics-defs.js";
import { connectionTableHtml } from "../core/connections.js";
import { electronicsModels } from "../../parts/model-registry.js";
import { settingName, BOARD_NAMES } from "../core/builder.js";
import { dropdown, numberInput, statement } from "../blocks/fields.js";
import { numberShadow } from "../blocks/program.js";
import { field as F, input as V } from "../core/program-reader.js";

const safe = (s) => String(s).replace(/[^a-zA-Z0-9_]/g, "_");
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));
const clamp = (v, lo, hi) => {
  const n = Number(v);
  return Math.max(lo, Math.min(hi, Number.isFinite(n) ? n : lo));
};
const onOff = () => dropdown("V", [["on", "HIGH"], ["off", "LOW"]]);
const lineField = () => dropdown("LINE", [["1", "0"], ["2", "1"]]);
const RESISTORS = [100, 220, 330, 470, 1000, 2200, 4700, 10000];

export function breadboardHoles() {
  const holes = [];
  for (let c = 1; c <= 30; c++) for (const r of "abcdefghij") holes.push(`${r}${c}`);
  for (const rail of ["top+", "top-", "bottom+", "bottom-"]) for (let i = 1; i <= 25; i++) holes.push(`${rail} ${i}`);
  return holes;
}

export function electronicsRows(part, board, pins = {}, index = 0) {
  return electronicsConnections(part, board, pins, index).map((c) => {
    const target = c.to === "board" ? c.pin : c.to === "Leave unconnected" ? c.to : `${c.to}: ${c.pin}`;
    return [c.from, c.via ? `${target} (through ${c.via})` : target];
  });
}

function cpp(text) {
  const clean = String(text ?? "").slice(0, 16).replace(/[^\x20-\x7e]/g, "?");
  return '"' + clean.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\?\?/g, "?\\?") + '"';
}

function definition(c, b) {
  const type = c.types[b.id];
  const n = c.index ? ` ${c.index + 1}` : ""; // Tells two equal parts apart.
  const tooltip = ELECTRONICS[c.part].explain;
  const make = (message, args = []) => statement(type, message, args, 250, { tooltip });
  if (b.kind !== "statement") {
    return {
      type, message0: `${b.label} (${ELECTRONICS[c.part].short}${n})`,
      output: b.kind === "number" ? "Number" : "Boolean", colour: 190, tooltip,
    };
  }
  switch (`${c.part}.${b.id}`) {
    case "breadboard.highlight": return make("highlight breadboard hole %1", [{ type: "field_input", name: "TEXT", text: "a1" }]);
    case "buzzer.tone": return make(`play passive buzzer${n} at %1 Hz`, [numberInput("N")]);
    case "buzzer.stop": return make(`stop buzzer${n}`);
    case "servo.angle": return make(`turn SG90 servo${n} to %1 degrees`, [numberInput("N")]);
    case "lcd.text": return make(`show on LCD${n} line %1 text %2`, [lineField(), { type: "field_input", name: "TEXT", text: "BuxinBlox" }]);
    case "lcd.number": return make(`show on LCD${n} line %1 number %2`, [lineField(), numberInput("N")]);
    case "lcd.clear": return make(`clear LCD${n}`);
    default: return make(`${b.label}${n} %1`, [onOff()]);
  }
}

function toolboxEntry(c, b) {
  const entry = { kind: "block", type: c.types[b.id] };
  if (b.id === "tone") entry.inputs = { N: numberShadow(440) };
  if (b.id === "angle") entry.inputs = { N: numberShadow(90) };
  if (b.id === "number") entry.inputs = { N: numberShadow(0) };
  return entry;
}

// Makes one component and its blocks.
function makeElectronic(project, saved, item, index) {
  const d = ELECTRONICS[item.part];
  const id = "robot_" + safe(item.mount);
  const c = {
    id, part: item.part, mount: item.mount, index,
    settings: Object.fromEntries(d.signals.map((s) => [s.pin, settingName(`${item.mount}.${s.pin}`)])),
    colour: item.colour || "red",
    options: { ...(saved[id] || {}) },
  };
  c.types = Object.fromEntries(d.blocks.map((b) => [b.id, `bb_elec_${item.part}_${b.id}_${id}`]));
  const definitions = d.blocks.map((b) => {
    project.pinActions[c.types[b.id]] = Object.values(c.settings);
    return definition(c, b);
  });
  return { c, definitions };
}

export function prepareElectronics(project, data) {
  const list = [];
  const definitions = [];
  const saved = data.draft?.bbElectronics || {};
  for (const item of project.built?.parts || []) {
    if (!isElectronics(item)) continue;
    const made = makeElectronic(project, saved, item, list.filter((x) => x.part === item.part).length);
    definitions.push(...made.definitions);
    list.push(made.c);
  }
  project.electronics = list;
  return definitions;
}

export function createElectronicsUI({ project, scene }) {
  const list = project.electronics || [];
  const boardSelect = document.getElementById("board");
  const host = project.circuit ? null : document.querySelector(".sensor-components"); // The breadboard has its own controls.
  let ws = null, pinSystem = null;
  const ui = new Map();

  function pins(c) {
    const result = {};
    for (const [name, setting] of Object.entries(c.settings)) {
      const current = pinSystem?.pin(setting);
      if (current !== null && current !== undefined) {
        result[name] = Number(current);
        continue;
      }
      const p = project.config.pins.find((x) => x.name === setting);
      const v = boardSelect.value === "esp32" ? p?.esp32 : p?.default;
      result[name] = v === null || v === undefined ? -1 : Number(v);
    }
    return result;
  }
  const pin = (c) => Object.values(pins(c))[0];
  const address = (c) => c.options.address || (c.index === 1 ? "0x3F" : "0x27");

  function model(c) {
    let found = null;
    scene.scene?.traverse((o) => {
      if (found || o.userData.mount !== c.mount) return;
      o.traverse((child) => {
        if (!found && electronicsModels.has(child)) found = electronicsModels.get(child);
      });
    });
    return found;
  }

  function initial(c) {
    c.state = {
      on: false, input: 0, pot: 50, angle: 90, frequency: 440,
      lines: ["", ""], backlight: true, hole: "",
    };
  }

  function apply(c) {
    const m = model(c);
    if (m) {
      const s = c.state;
      const k = m.main.controls;
      switch (c.part) {
        case "breadboard":
          m.led.controls.setOn(s.on);
          k.highlight(s.hole);
          break;
        case "led":
          if (m.lastColour !== c.colour) {
            m.led.controls.setColor(c.colour);
            m.lastColour = c.colour;
          }
          m.led.controls.setOn(s.on);
          break;
        case "resistor": {
          const ohms = Number(c.options.ohms || 220);
          if (m.lastOhms !== ohms) {
            m.resistor.controls.setValue(ohms);
            m.lastOhms = ohms;
          }
          m.led.controls.setOn(s.on);
          break;
        }
        case "button": k.press(!!s.input); break;
        case "switch": k.setOn(!!s.input); break;
        case "pot": k.setValue(s.pot / 100); break;
        case "relay": k.setOn(s.on); break;
        case "servo": k.setAngle(s.angle); break;
        case "lcd":
          k.print(s.lines[0], s.lines[1]);
          k.setBacklight(s.backlight);
          break;
        case "buzzer": {
          const type = c.options.type || "active";
          const key = `${type}|${s.on}|${s.frequency}`;
          if (m.sound !== key) {
            const typeChanged = m.buzzerType !== type;
            m.sound = key;
            m.buzzerType = type;
            if (typeChanged) k.setType(type);
            k.setFrequency(s.frequency);
            k.setOn(s.on);
          }
          break;
        }
      }
    }
    show(c);
  }

  function status(c) {
    const s = c.state;
    switch (c.part) {
      case "button": return s.input ? "Pressed (LOW)" : "Released (HIGH)";
      case "switch": return s.input ? "Switch on (LOW)" : "Switch off (HIGH)";
      case "pot": {
        const max = boardSelect.value === "esp32" ? 4095 : 1023;
        return `Reading: ${Math.round(s.pot / 100 * max)} (${s.pot}%)`;
      }
      case "servo": return `Angle: ${Math.round(s.angle)}°`;
      case "lcd": return `Line 1: ${s.lines[0] || "—"} | Line 2: ${s.lines[1] || "—"}`;
      case "relay": return s.on ? "Relay on: COM joined to NO" : "Relay off: COM joined to NC";
      case "buzzer": return s.on ? `Sounding (${(c.options.type || "active") === "active" ? "active" : s.frequency + " Hz"})` : "Silent";
      case "resistor": {
        const ohms = Number(c.options.ohms || 220);
        return `${ohms} Ω · LED ${s.on ? "on" : "off"}${ohms < 220 ? " · Use at least 220 Ω to protect the LED." : ""}`;
      }
      case "breadboard": {
        const m = model(c);
        const joined = s.hole && m ? m.main.controls.highlight(s.hole) : [];
        return `LED ${s.on ? "on" : "off"}${s.hole ? " · Joined holes: " + (joined.join(", ") || "none") : ""}`;
      }
      default: return s.on ? "On" : "Off";
    }
  }

  function show(c) {
    const el = ui.get(c.id);
    if (!el) return;
    const out = el.querySelector(".sensor-reading");
    const text = status(c);
    if (out.textContent !== text) out.textContent = text;
  }

  function code(c, esp32) {
    const p = pin(c);
    const name = `bb_elec_${c.part}_${c.id}`;
    const d = ELECTRONICS[c.part];
    const result = { header: "", setup: [], name };
    if (Object.values(pins(c)).some((v) => v < 0)) result.header += `#error "${d.short} needs a free pin."\n`;
    if (c.part === "button" || c.part === "switch") result.setup.push(`  pinMode(${p}, INPUT_PULLUP);`);
    else if (c.part === "relay") result.setup.push(`  digitalWrite(${p}, HIGH);`, `  pinMode(${p}, OUTPUT);`);
    else if (c.part === "pot") {
      if (esp32) result.setup.push("  analogReadResolution(12);", `  analogSetPinAttenuation(${p}, ADC_11db);`);
      else result.setup.push(`  pinMode(${p}, INPUT);`);
    } else if (c.part === "servo") {
      result.header += `#include <${esp32 ? "ESP32Servo" : "Servo"}.h>\nServo ${name};\n`;
      result.setup.push(`  ${name}.write(90);`, `  ${name}.attach(${p});`);
    } else if (c.part === "lcd") {
      const q = pins(c);
      result.header += `// Install the "LiquidCrystal I2C" library to upload this program.\n#include <Wire.h>\n#include <LiquidCrystal_I2C.h>\nLiquidCrystal_I2C ${name}(${address(c)}, 16, 2);\n`;
      result.setup.push(esp32 ? `  Wire.begin(${q.SDA}, ${q.SCL});` : "  Wire.begin();", `  ${name}.init();`, `  ${name}.backlight();`);
    } else {
      result.setup.push(`  pinMode(${p}, OUTPUT);`);
    }
    return result;
  }

  function expressionCode(c, kind, esp32) {
    const p = pin(c);
    if (c.part === "button" || c.part === "switch") return `(digitalRead(${p}) == LOW)`;
    if (c.part === "pot") return kind === "percent"
      ? `(analogRead(${p}) * 100.0 / ${esp32 ? "4095.0" : "1023.0"})`
      : `analogRead(${p})`;
    return undefined;
  }

  function statementCode(c, kind, b, api) {
    const p = pin(c);
    const name = `bb_elec_${c.part}_${c.id}`;
    const on = F(b, "V") !== "LOW";
    const line = F(b, "LINE") === "1" ? 1 : 0;
    if (kind === "switch") {
      if (c.part === "relay") return `digitalWrite(${p}, ${on ? "LOW" : "HIGH"}); // active-low relay`;
      if (c.part === "buzzer") return `digitalWrite(${p}, ${on ? "HIGH" : "LOW"}); // active buzzer`;
      return `digitalWrite(${p}, ${on ? "HIGH" : "LOW"});`;
    }
    switch (kind) {
      case "highlight": return `// Breadboard hole ${String(F(b, "TEXT") || "").replace(/[^a-zA-Z0-9+\- ]/g, "")}: highlighting is shown in the simulation.`;
      case "tone": return `tone(${p}, (int)constrain((float)(${api.ex(V(b, "N"))}), 31, 20000));`;
      case "stop": return `noTone(${p});\n  digitalWrite(${p}, LOW);`;
      case "angle": return `${name}.write((int)constrain((float)(${api.ex(V(b, "N"))}), 0, 180));`;
      case "text": return `${name}.setCursor(0, ${line}); ${name}.print("${" ".repeat(16)}"); ${name}.setCursor(0, ${line}); ${name}.print(${cpp(F(b, "TEXT"))});`;
      case "number": return `${name}.setCursor(0, ${line}); ${name}.print("${" ".repeat(16)}"); ${name}.setCursor(0, ${line}); ${name}.print(${api.ex(V(b, "N"))});`;
      case "clear": return `${name}.clear();`;
      case "backlight": return `${name}.${on ? "backlight" : "noBacklight"}();`;
    }
    return undefined;
  }

  function standalone(c) {
    const b = boardSelect.value;
    const esp = b === "esp32";
    const g = code(c, esp);
    const p = pin(c);
    const n = g.name;
    let body;
    switch (c.part) {
      case "button":
      case "switch":
        body = [`  Serial.println(${expressionCode(c, "on", esp)} ? "ON" : "OFF");`, "  delay(100);"];
        break;
      case "pot":
        body = [`  Serial.println(analogRead(${p}));`, "  delay(100);"];
        break;
      case "relay":
        body = [`  digitalWrite(${p}, LOW);`, "  delay(1000);", `  digitalWrite(${p}, HIGH);`, "  delay(1000);"];
        break;
      case "buzzer":
        body = (c.options.type || "active") === "passive"
          ? [`  tone(${p}, 440);`, "  delay(500);", `  noTone(${p});`, "  delay(500);"]
          : [`  digitalWrite(${p}, HIGH);`, "  delay(500);", `  digitalWrite(${p}, LOW);`, "  delay(500);"];
        break;
      case "servo":
        body = [0, 90, 180].flatMap((a) => [`  ${n}.write(${a});`, "  delay(1000);"]);
        break;
      case "lcd":
        g.setup.push(`  ${n}.setCursor(0, 0);`, `  ${n}.print("BuxinBlox");`, `  ${n}.setCursor(0, 1);`, `  ${n}.print("Hello!");`);
        body = ["  delay(1000);"];
        break;
      default:
        body = [`  digitalWrite(${p}, HIGH);`, "  delay(500);", `  digitalWrite(${p}, LOW);`, "  delay(500);"];
    }
    const d = ELECTRONICS[c.part];
    return `// ${d.name}: ${BOARD_NAMES[b] || b}.\n${g.header}\nvoid setup() {\n  Serial.begin(9600);\n${g.setup.join("\n")}\n}\n\nvoid loop() {\n${body.join("\n")}\n}\n`;
  }

  function changed() {
    document.dispatchEvent(new Event("bb-electronics-change"));
  }

  for (const c of list) {
    initial(c);
    if (!host) continue;
    const d = ELECTRONICS[c.part];
    const el = document.createElement("details");
    el.className = "ultrasonic-settings extra-sensor-settings electronics-settings";
    el.dataset.electronics = c.part;
    el.dataset.mount = c.mount;
    let controls = "";
    if (c.part === "button" || c.part === "switch") {
      const words = c.part === "button" ? ["Released", "Pressed"] : ["Off", "On"];
      controls = `<label class="component-test">Simulation <select data-control="input"><option value="0">${words[0]}</option><option value="1">${words[1]}</option></select></label>`;
    } else if (c.part === "pot") {
      controls = `<label class="component-test">Turn knob (%) <input type="range" min="0" max="100" step="1" value="50" data-control="pot" aria-label="Turn knob"></label>`;
    } else if (c.part === "buzzer") {
      controls = `<label class="component-test">Buzzer type <select data-control="type"><option value="active">Active</option><option value="passive" ${c.options.type === "passive" ? "selected" : ""}>Passive</option></select></label>`;
    } else if (c.part === "lcd") {
      controls = `<label class="component-test">I2C address <select data-control="address">${["0x27", "0x3F"].map((a) => `<option ${a === address(c) ? "selected" : ""}>${a}</option>`).join("")}</select></label>`;
    } else if (c.part === "led") {
      controls = `<label class="component-test">LED colour <select data-control="colour">${["red", "yellow", "green", "blue"].map((a) => `<option ${a === (c.options.colour || c.colour) ? "selected" : ""}>${a}</option>`).join("")}</select></label>`;
    } else if (c.part === "resistor") {
      controls = `<label class="component-test">Resistance <select data-control="ohms">${RESISTORS.map((a) => `<option value="${a}" ${a === Number(c.options.ohms || 220) ? "selected" : ""}>${a} Ω</option>`).join("")}</select></label>`;
    } else if (c.part === "breadboard") {
      controls = `<label class="component-test">Show joined holes <select data-control="hole"><option value="">None</option>${breadboardHoles().map((h) => `<option>${h}</option>`).join("")}</select></label>`;
    }
    if (c.part === "led" && c.options.colour) c.colour = c.options.colour;
    el.innerHTML = `
      <summary>${esc(d.name)}</summary>
      <div class="sensor-wiring"></div>
      <p class="sensor-safety">${esc(d.safety)}</p>
      ${controls}
      <p class="sensor-reading" aria-live="polite"></p>
      <details><summary>Arduino example</summary><pre class="sensor-code"></pre></details>`;
    host.append(el);
    ui.set(c.id, el);
    for (const control of el.querySelectorAll("[data-control]")) {
      const key = control.dataset.control;
      control.oninput = control.onchange = () => {
        const v = control.value;
        if (key === "input") c.state.input = Number(v) ? 1 : 0;
        else if (key === "pot") c.state.pot = clamp(v, 0, 100);
        else if (key === "hole") c.state.hole = v;
        else {
          c.options[key] = v;
          if (key === "colour") c.colour = v;
          if (key === "type") c.state.on = false;
          changed();
        }
        apply(c);
        render();
      };
    }
  }

  function render() {
    for (const c of list) {
      const el = ui.get(c.id);
      if (!el) continue;
      const b = boardSelect.value;
      let rows = electronicsRows(c.part, b, pins(c), c.index);
      if (c.part === "breadboard" || c.part === "resistor") {
        const ohms = Number(c.options.ohms || 220);
        rows = rows.map(([a, v]) => [a.replace("220 Ω", `${ohms} Ω`), v.replace("220 Ω", `${ohms} Ω`)]);
      }
      if (c.part === "lcd") rows = rows.map(([a, v]) => [a.replace(/address 0x[0-9A-F]+/i, `address ${address(c)}`), v]);
      const shared = connectionTableHtml(project.connections, c.mount);
      const html = shared || `<table class="arm-table"><thead><tr><th>${esc(ELECTRONICS[c.part].short)}</th><th>${esc(BOARD_NAMES[b] || b)}</th></tr></thead><tbody>${
        rows.map(([a, v]) => `<tr><td>${esc(a)}</td><td>${esc(v)}</td></tr>`).join("")
      }</tbody></table>`;
      const w = el.querySelector(".sensor-wiring");
      if (w.innerHTML !== html) w.innerHTML = html;
      el.querySelector(".sensor-code").textContent = standalone(c);
      show(c);
    }
  }

  function find(type) {
    for (const c of list) for (const [kind, t] of Object.entries(c.types)) if (t === type) return { c, kind };
    return null;
  }

  function reset() {
    for (const c of list) {
      const { input, pot, hole } = c.state;
      initial(c);
      Object.assign(c.state, { input, pot, hole });
      apply(c);
    }
  }

  const byPin = (p, filter = () => true) => list.find((c) =>
    filter(c) && ELECTRONICS[c.part].signals.some((s) => s.kind !== "i2c" && pins(c)[s.pin] === Number(p)));

  project.electronicsControl = {
    reset,
    digital(p) {
      const c = byPin(p, (x) => ["button", "switch", "pot"].includes(x.part));
      if (!c) return undefined;
      if (c.part === "pot") return c.state.pot >= 50 ? 1 : 0;
      return c.state.input ? 0 : 1;
    },
    analog(p) {
      const c = byPin(p, (x) => x.part === "pot");
      if (!c) return undefined;
      return Math.round(c.state.pot / 100 * (boardSelect.value === "esp32" ? 4095 : 1023));
    },
    tone(p, frequency) {
      const c = byPin(p, (x) => x.part === "buzzer");
      if (!c) return;
      c.state.on = frequency > 0;
      if (frequency > 0) {
        c.state.frequency = frequency;
        setBuzzerType(c, "passive");
      }
      apply(c);
    },
    hasServo(p) { return !!byPin(p, (x) => x.part === "servo"); },
    servo(p, angle) {
      const c = byPin(p, (x) => x.part === "servo");
      if (!c) return false;
      if (angle !== undefined) {
        c.state.angle = clamp(angle, 0, 180);
        apply(c);
      }
      return true;
    },
    lcd(addr, action, a, b) {
      const c = list.find((x) => x.part === "lcd" && parseInt(address(x), 16) === Number(addr));
      if (!c) return;
      if (action === "clear" || action === "init") {
        c.state.lines = ["", ""];
        c.cursor = [0, 0];
      } else if (action === "cursor") c.cursor = [clamp(a, 0, 15), clamp(b, 0, 1)];
      else if (action === "print") {
        const [col, row] = c.cursor || [0, 0];
        const text = String(a);
        const current = c.state.lines[row].padEnd(16, " ");
        c.state.lines[row] = (current.slice(0, col) + text + current.slice(col + text.length)).slice(0, 16).trimEnd();
        c.cursor = [Math.min(16, col + text.length), row];
      } else if (action === "backlight") c.state.backlight = !!a;
      apply(c);
    },
  };

  function setBuzzerType(c, type) {
    c.options.type = type;
    const select = ui.get(c.id)?.querySelector('[data-control="type"]');
    if (select) select.value = type;
  }

  if (list.length) {
    const write = scene.model.writePin;
    scene.model.writePin = (p, on, ...rest) => {
      const result = write?.call(scene.model, p, on, ...rest);
      const c = byPin(p, (x) => ["breadboard", "led", "resistor", "relay", "buzzer"].includes(x.part));
      if (c) {
        c.state.on = c.part === "relay" ? !on : !!on;
        if (c.part === "buzzer" && on) setBuzzerType(c, "active");
        apply(c);
      }
      return result;
    };
    const originalReset = scene.model.reset;
    scene.model.reset = (...args) => {
      const result = originalReset?.apply(scene.model, args);
      reset();
      return result;
    };
    window.addEventListener("pagehide", () => {
      for (const c of list) if (c.part === "buzzer") model(c)?.main.controls.setOn(false);
    });
    for (const c of list) apply(c);
  }

  function conflicts() {
    if (!ws) return [];
    const issues = [];
    for (const b of ws.getAllBlocks(false)) {
      if (!b.isEnabled() || b.getRootBlock().type !== "start" || !b.type.startsWith("bb_elec_")) continue;
      const f = find(b.type);
      if (!f) issues.push({ block: b, level: "error", message: "This component was removed. Add it back or delete this block." });
      else if (!project.circuit && Object.values(pins(f.c)).some((p) => p < 0))
        issues.push({ block: b, level: "error", message: `${ELECTRONICS[f.c.part].name} needs a free pin. Remove another part or choose a free pin.` });
    }
    const lcds = list.filter((c) => c.part === "lcd");
    if (lcds.length > 1 && new Set(lcds.map(address)).size < lcds.length) {
      const block = ws.getAllBlocks(false).find((b) => find(b.type)?.c.part === "lcd");
      if (block) issues.push({ block, level: "error", message: "Two LCD displays use the same I2C address. Choose a different address." });
    }
    return issues;
  }

  return {
    list, render, conflicts, address,
    // Keeps the components equal to the parts on the breadboard. Returns the definitions of new blocks.
    setParts(items, saved = {}) {
      const definitions = [];
      for (let i = list.length - 1; i >= 0; i--) if (!items.some((x) => x.mount === list[i].mount)) list.splice(i, 1);
      for (const item of items) {
        if (list.some((c) => c.mount === item.mount)) continue;
        const made = makeElectronic(project, saved, item, item.no - 1);
        initial(made.c);
        list.push(made.c);
        definitions.push(...made.definitions);
      }
      list.sort((a, b) => items.findIndex((x) => x.mount === a.mount) - items.findIndex((x) => x.mount === b.mount));
      return definitions;
    },
    attach(workspace, system) { ws = workspace; pinSystem = system; render(); },
    blocks: () => list.flatMap((c) => ELECTRONICS[c.part].blocks.map((b) => toolboxEntry(c, b))),
    expression(b) {
      const f = find(b.type);
      if (!f) return b.type.startsWith("bb_elec_") ? false : undefined;
      const { c, kind } = f;
      if (c.part === "button" || c.part === "switch") return !!c.state.input;
      if (c.part === "pot") {
        if (kind === "percent") return c.state.pot;
        return Math.round(c.state.pot / 100 * (boardSelect.value === "esp32" ? 4095 : 1023));
      }
      return undefined;
    },
    statement(b, ev) {
      const f = find(b.type);
      if (!f) return;
      const { c, kind } = f;
      const s = c.state;
      const on = F(b, "V") !== "LOW";
      const value = () => ev ? Number(ev(V(b, "N"))) : 0;
      if (kind === "switch") {
        s.on = on;
        if (c.part === "buzzer") setBuzzerType(c, "active");
      } else if (kind === "tone") {
        setBuzzerType(c, "passive");
        s.frequency = clamp(value(), 31, 20000);
        s.on = true;
      } else if (kind === "stop") s.on = false;
      else if (kind === "angle") s.angle = clamp(value(), 0, 180);
      else if (kind === "text" || kind === "number") {
        const line = F(b, "LINE") === "1" ? 1 : 0;
        const text = kind === "text" ? String(F(b, "TEXT") ?? "") : String(value());
        s.lines[line] = text.slice(0, 16);
      } else if (kind === "clear") s.lines = ["", ""];
      else if (kind === "backlight") s.backlight = on;
      else if (kind === "highlight") {
        s.hole = String(F(b, "TEXT") || "").trim().toLowerCase();
        const select = ui.get(c.id)?.querySelector('[data-control="hole"]');
        if (select) select.value = s.hole;
      }
      apply(c);
    },
    reset,
    arduino(api) {
      const used = new Map();
      const mark = (c) => {
        if (!used.has(c.id)) used.set(c.id, code(c, api.esp32));
        return used.get(c.id);
      };
      return {
        expression(b) {
          const f = find(b.type);
          if (!f) return b.type.startsWith("bb_elec_") ? "0" : undefined;
          mark(f.c);
          return expressionCode(f.c, f.kind, api.esp32);
        },
        statement(b) {
          const f = find(b.type);
          if (!f) return b.type.startsWith("bb_elec_") ? "// Removed component: this block does nothing." : undefined;
          mark(f.c);
          return statementCode(f.c, f.kind, b, api);
        },
        header() {
          const seen = new Set();
          return [...used.values()].map((g) => g.header.split("\n").filter((line) => {
            if (!line.startsWith("#include")) return true;
            if (seen.has(line)) return false;
            seen.add(line);
            return true;
          }).join("\n")).join("") + (used.size ? "\n" : "");
        },
        setup() {
          const seen = new Set();
          return [...used.values()].flatMap((g) => g.setup).filter((line) => {
            if (!/Wire\.begin|analogReadResolution/.test(line)) return true;
            if (seen.has(line)) return false;
            seen.add(line);
            return true;
          });
        },
      };
    },
    save(result) {
      const saved = Object.fromEntries(list.filter((c) => Object.keys(c.options).length).map((c) => [c.id, c.options]));
      if (Object.keys(saved).length) return { ...result, bbElectronics: saved };
      return result;
    },
  };
}
