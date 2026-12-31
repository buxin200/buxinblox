import { $ } from "./dom.js";
import { say } from "./toast.js";
import { createArduinoRuntime } from "../core/arduino-runtime.js";
import { checkArduino } from "../core/arduino-check.js";
import { pinProblem, safeId } from "../core/pin-blocks.js";
import { speed } from "./controls.js";
import { codePinMapping, mapCodePin } from "../core/code-pins.js";
import { JOINTS, toServo } from "../../projects/robot-arm/config.js";

const identifier = (s) => safeId(s).toUpperCase().replace(/^_+|_+$/g, "");

export function setupCodeMode({ project, settings, pinSystem, scene, ws, board }) {
  const circuit = project.circuit || null; // On the breadboard, the program drives the circuit through its wires.
  const codeName = project.codeName || "Arduino code";
  const checkCode = (text) => checkArduino(text, project.commandNames);
  const available = !!circuit || !!project.drone || !!project.built || ["traffic-light", "line-follower", "robot-arm"].includes(project.id);
  let mapping = { forward: new Map(), reverse: new Map(), changes: [] };
  const unconnected = new Set();
  let mode = "blocks";
  let text = "";
  let edited = false; // Until the student edits it, the code follows the blocks.
  let undecided = false; // Saved by an older version, which did not remember if the code was edited.
  let previous = ""; // Code that was replaced, so the student can bring it back.
  let blockRun = null; // The generated code of a block program that runs here.
  let onSave = () => {};
  let onSwitch = () => {};
  let serialPartial = "";
  const outputs = new Map();
  const initialServo = (key) => project.arm.initialServo
    ? project.arm.initialServo(key)
    : toServo(key, JOINTS[key].initial, project.arm.settings);

  const editor = document.querySelector(".editor");
  const panel = document.createElement("section");
  panel.id = "arduino-editor";
  panel.className = "arduino-editor";
  panel.hidden = true;
  panel.innerHTML = `
    <div class="arduino-editor-head">
      <b>Write ${codeName}</b>
      <button id="arduino-previous" class="sm" hidden>Bring back my code</button>
      <button id="arduino-from-blocks" class="sm">Use code from blocks</button>
      <button id="arduino-template" class="sm">Starter code</button>
      <button id="arduino-copy" class="sm">Copy</button>
      <button id="arduino-download" class="sm">Download</button>
    </div>
    <p id="arduino-note" class="arduino-note"></p>
    <div class="arduino-writing">
      <pre id="arduino-lines" aria-hidden="true"></pre>
      <textarea id="arduino-source" aria-label="Arduino code editor" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off"></textarea>
    </div>
    <div id="arduino-error" class="arduino-error" role="alert" hidden></div>
    <div id="arduino-mapping" class="arduino-mapping" role="status" hidden></div>
    <details class="arduino-help">
      <summary>Pins and code help</summary>
      <div id="arduino-pin-help"></div>
      <p>Use <code>digitalWrite(pin, HIGH)</code> or <code>LOW</code>, <code>analogWrite(pin, 0–255)</code>, and <code>delay(1000)</code> to wait one second.</p>
    </details>
    <div class="arduino-serial-head"><b>Serial monitor</b><button id="arduino-clear" class="sm">Clear</button></div>
    <pre id="arduino-serial" aria-live="polite"></pre>
  `;
  editor.append(panel);

  const chooser = document.createElement("div");
  chooser.id = "programming-choice";
  chooser.className = "programming-choice";
  chooser.hidden = true;
  chooser.innerHTML = `
    <div class="programming-choice-inner">
      <h1>How do you want to program your ${circuit ? "circuit" : project.drone ? "drone" : "robot"}?</h1>
      <div class="flow-cards">
        <button class="flow-card" id="choose-blocks" data-program-mode="blocks">
          <span class="choice-symbol" aria-hidden="true">🧩</span>
          <span>Blocks</span>
          <small>Drag and drop blocks to build your program.</small>
        </button>
        <button class="flow-card" id="choose-code" data-program-mode="code">
          <span class="choice-symbol" aria-hidden="true">&lt;/&gt;</span>
          <span>Arduino code</span>
          <small>Write your own Arduino code.</small>
        </button>
      </div>
    </div>`;
  editor.append(chooser);

  const switcher = document.createElement("div");
  switcher.className = "flow-switch programming-switch";
  switcher.id = "programming-switch";
  switcher.setAttribute("role", "tablist");
  switcher.setAttribute("aria-label", "Programming mode");
  switcher.innerHTML = `
    <button role="tab" data-switch-mode="blocks">Blocks</button>
    <button role="tab" data-switch-mode="code">Code</button>`;
  editor.insertBefore(switcher, editor.firstChild);
  switcher.hidden = !available;

  const liveStatus = document.createElement("div");
  liveStatus.id = "arduino-live";
  liveStatus.className = "arduino-live";
  liveStatus.hidden = true;
  document.querySelector("#proj")?.append(liveStatus);

  const source = $("arduino-source");
  const lines = $("arduino-lines");
  let activeLine = null, lastLineShown = 0;

  function pinEntries() {
    const result = [];
    for (const g of pinSystem.groups) {
      for (const p of g.pins) {
        const base = g.pins.length === 1 ? identifier(g.label) : `${identifier(g.label)}_${identifier(p.signal)}`;
        let name = base || "PIN";
        let i = 2;
        while (result.some((r) => r.name === name)) name = `${base}_${i++}`;
        const current = pinSystem.pin(p.name);
        const fallback = board.value === "esp32" ? p.esp32 : p.default;
        if (circuit && current === null && p.wired === null) continue; // This part has no wire to the board yet.
        result.push({ name, group: g, pin: p, value: current ?? fallback ?? -1 });
      }
    }
    return result;
  }

  function template() {
    if (project.starterCode) return project.starterCode;
    const entries = pinEntries().filter((e) => e.pin.kind !== "i2c" || project.arm);
    if (project.arm) {
      const joints = project.hardware.arm.joints.map((j) => ({
        ...j, entry: entries.find((e) => e.pin.name === j.setting),
      })).filter((j) => j.entry);
      const lights = entries.filter((e) => !joints.some((j) => j.entry === e));
      const declarations = [
        `#include <${board.value === "esp32" ? "ESP32Servo" : "Servo"}.h>`,
        "",
        `// ${project.powerWarning}`,
        ...(board.value === "esp32" ? [`// ${project.boardNote}`] : []),
        "",
        ...entries.map((e) => `const int ${e.name} = ${e.value};`),
        ...joints.map((j) => `Servo ${j.key}Servo;`),
      ];
      const setup = [
        ...joints.map((j) => {
          const start = Math.round(project.arm.settings ? initialServo(j.key) : 90);
          return `  ${j.key}Servo.write(${start});\n  ${j.key}Servo.attach(${j.entry.name});`;
        }),
        ...lights.map((e) => e.pin.direction === "input" || e.pin.part === "ultrasonic"
          ? `  pinMode(${e.name}, ${e.pin.direction === "input" ? "INPUT" : "OUTPUT"});`
          : `  pinMode(${e.name}, OUTPUT);\n  digitalWrite(${e.name}, ${e.pin.name === project.hardware.arm.light ? "HIGH" : "LOW"});`),
      ];
      const body = [];
      for (const j of joints) {
        const c = project.arm.settings.calibration[j.key];
        const initial = initialServo(j.key);
        const target = Math.round(initial + 30 <= c.max ? initial + 30 : Math.max(c.min, initial - 30));
        body.push(`  ${j.key}Servo.write(${target});`, "  delay(1000);", `  ${j.key}Servo.write(${Math.round(initial)});`, "  delay(1000);");
      }
      if (!body.length) body.push("  delay(1000);");
      return `${declarations.join("\n")}

void setup() {
  Serial.begin(9600);
${setup.join("\n")}
}

void loop() {
${body.join("\n")}
}
`;
    }
    const declarations = entries.map((e) => `const int ${e.name} = ${e.value}; // ${e.group.label}${e.pin.signal && e.group.pins.length > 1 ? " " + e.pin.signal : ""}`);
    const pullUp = (e) => e.pin.electronics && ["button", "switch"].includes(e.pin.part);
    const setup = entries.map((e) => `${e.pin.part === "relay" ? `  digitalWrite(${e.name}, HIGH); // The relay is off when its pin is HIGH.\n` : ""}  pinMode(${e.name}, ${pullUp(e) ? "INPUT_PULLUP" : e.pin.direction === "input" ? "INPUT" : "OUTPUT"});`);
    const light = entries.find((e) => e.group.light);
    const motors = hardware.motors || [];
    let body = ["  // Write your code here."];
    if (light) {
      body = [
        `  digitalWrite(${light.name}, HIGH);`,
        "  delay(1000);",
        `  digitalWrite(${light.name}, LOW);`,
        "  delay(1000);",
      ];
    } else if (motors.length) {
      body = [];
      for (const m of motors) {
        const find = (setting) => entries.find((e) => e.pin.name === setting)?.name;
        body.push(`  digitalWrite(${find(m.a)}, HIGH);`, `  digitalWrite(${find(m.b)}, LOW);`, `  analogWrite(${find(m.enable)}, 140);`);
      }
      body.push("  delay(1000);");
      for (const m of motors) {
        const enable = entries.find((e) => e.pin.name === m.enable)?.name;
        body.push(`  analogWrite(${enable}, 0);`);
      }
      body.push("  delay(1000);");
    }
    return `${declarations.join("\n")}${declarations.length ? "\n\n" : ""}void setup() {
  Serial.begin(9600);
${setup.join("\n")}${setup.length ? "\n" : ""}}

void loop() {
${body.join("\n")}
}
`;
  }

  function renderLines() {
    const count = source.value.split("\n").length;
    let html = "";
    for (let i = 1; i <= count; i++) {
      html += `<span${i === activeLine ? ' class="active"' : ""}>${i}</span>\n`;
    }
    lines.innerHTML = html;
    lines.scrollTop = source.scrollTop;
  }

  // Shows mistakes and code that only a real board can run. Click one to go to its line.
  function showErrors(list) {
    const box = $("arduino-error");
    const mistakes = list.filter((e) => !e.unsupported), unsupported = list.filter((e) => e.unsupported);
    box.hidden = !list.length;
    box.replaceChildren();
    const add = (title, items) => {
      if (!items.length) return;
      const b = document.createElement("b");
      b.textContent = title;
      box.append(b, ...items.slice(0, 5).map((e) => {
        const row = document.createElement("button");
        row.type = "button";
        row.textContent = e.message;
        if (e.line) row.onclick = () => goTo(e.line);
        return row;
      }));
      if (items.length > 5) box.append(`and ${items.length - 5} more`);
    };
    add(mistakes.length === 1 ? "Fix this mistake:" : "Fix these mistakes:", mistakes);
    add(ONLY_BOARD, unsupported);
  }
  const ONLY_BOARD = "This can be valid Arduino code, but the simulator cannot run it. You can still upload it to a real board:";
  function goTo(line) {
    const rows = source.value.split("\n"), from = rows.slice(0, line - 1).join("\n").length + (line > 1 ? 1 : 0);
    source.focus();
    source.setSelectionRange(from, from + (rows[line - 1] || "").length);
    source.scrollTop = Math.max(0, (line - 1) * 21 - source.clientHeight / 3);
    lines.scrollTop = source.scrollTop;
  }
  const explain = (list) => {
    const first = list.find((e) => !e.unsupported) || list[0];
    return first.unsupported ? `${ONLY_BOARD}\n${first.message}` : first.message;
  };

  let checkTimer = null;
  function check() {
    showErrors(checkCode(source.value).problems);
  }

  function renderHelp() {
    const entries = pinEntries();
    $("arduino-pin-help").replaceChildren(...entries.map((e) => {
      const row = document.createElement("div");
      row.textContent = `${e.group.label}${e.group.pins.length > 1 ? " " + e.pin.signal : ""}: pin ${e.value}`;
      return row;
    }));
  }

  const hardware = project.hardware || (project.id === "line-follower" ? {
    motors: [
      { side: "left", enable: "ena", a: "in1", b: "in2", powered: true },
      { side: "right", enable: "enb", a: "in3", b: "in4", powered: true },
    ],
    sensors: [
      { kind: "line", side: "left", setting: "left" },
      { kind: "line", side: "right", setting: "right" },
    ],
  } : { motors: [], sensors: [] });
  const pinOf = (name) => {
    const v = settings.pin(name);
    return v;
  };

  function partName(entry) {
    return `${entry.group.label}${entry.group.pins.length > 1 ? " " + entry.pin.signal : ""}`;
  }

  function prepareMapping(code) {
    // On the breadboard the pins in the code are the real pins, so they are never exchanged.
    if (!circuit) mapping = codePinMapping(code, pinEntries(), board.value);
    unconnected.clear();
    renderMapping();
  }

  function renderMapping() {
    const box = $("arduino-mapping");
    const messages = circuit ? circuitIssues().slice(0, 6) : [];
    if (mapping.changes.length) {
      messages.push("3D connects your named parts: " + mapping.changes.map((c) =>
        `${partName(c.entry)} uses pin ${c.from} in your code and pin ${c.to} on this robot`).join("; ") + ".");
      const unsafe = mapping.changes.filter((c) => pinProblem(board.value, c.from, c.entry.pin.direction || "output"));
      if (unsafe.length) {
        messages.push(`Before uploading, change ${unsafe.map((c) => `${c.name} to pin ${c.to}`).join(", ")}. These pins cannot be used on this board.`);
      }
    }
    if (unconnected.size) {
      messages.push(`No 3D part is connected to pin ${[...unconnected].join(", ")}. Open “Pins and code help” to see your robot's pins.`);
    }
    box.hidden = !messages.length;
    box.replaceChildren();
    for (const message of messages) {
      const p = document.createElement("div");
      p.textContent = message;
      box.append(p);
    }
    if (mapping.changes.length) {
      const button = document.createElement("button");
      button.className = "sm";
      button.id = "arduino-match-pins";
      button.textContent = "Use this robot's pins";
      button.onclick = () => {
        const changes = mapping.changes;
        let next = source.value;
        for (const c of changes) {
          const name = c.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          // Change only the declaration, preserving other uses of the same number.
          const declaration = new RegExp(`(\\b(?:int|byte|long|short|word|uint8_t|uint16_t|uint32_t|auto)\\s+(?:[A-Za-z_]\\w*\\s*=\\s*[^;,\\n]+,\\s*)*${name}\\s*=\\s*)(0[xX][\\da-fA-F]+|\\d+|A\\d+)(?=\\s*[;,])`);
          const define = new RegExp(`(^\\s*#\\s*define\\s+${name}\\s+)(0[xX][\\da-fA-F]+|\\d+|A\\d+)(?=\\s*(?:$|//|/\\*))`, "m");
          if (declaration.test(next)) next = next.replace(declaration, (_, prefix) => prefix + c.to);
          else next = next.replace(define, (_, prefix) => prefix + c.to);
        }
        source.value = next;
        source.dispatchEvent(new Event("input"));
      };
      box.append(button);
    }
  }

  // Pins in the written code that do not agree with the wires.
  function circuitIssues() {
    if (!circuit || mode !== "code") return [];
    const { program } = checkArduino(source.value);
    return program ? circuit.codeIssues(program) : [];
  }

  function renderLive(running = true) {
    if (!running || mode !== "code") {
      liveStatus.hidden = true;
      return;
    }
    const entries = pinEntries().filter((e) => e.pin.direction !== "input");
    const lights = entries.filter((e) => e.group.light);
    let content = `Running ${codeName}`;
    if (lights.length) {
      content += " · " + lights.map((e) => `${e.group.label}: ${(outputs.get(pinOf(e.pin.name)) || 0) > 0 ? "on" : "off"}`).join(" · ");
    }
    liveStatus.textContent = content;
    liveStatus.hidden = false;
  }

  function updateMotors() {
    const robot = scene.model.robot;
    if (!robot) return;
    for (const m of hardware.motors) {
      const enable = outputs.get(pinOf(m.enable)) || 0;
      const a = outputs.get(pinOf(m.a)) || 0;
      const b = outputs.get(pinOf(m.b)) || 0;
      const direction = a && !b ? 1 : b && !a ? -1 : 0;
      let value = m.powered ? direction * enable : 0;
      const calibration = settings.carCalibration?.[m.side];
      if (calibration && value) {
        // The virtual car represents the real car that these settings correct.
        if (calibration.reverse) value = -value;
        value = calibration.trim > 0
          ? Math.max(-255, Math.min(255, value * 100 / calibration.trim))
          : 0;
      }
      robot[m.side] = value;
    }
  }

  function sensorFor(pin) {
    return hardware.sensors.find((s) => {
      if (s.kind === "distance") return pinOf(s.echo) === pin;
      return pinOf(s.setting) === pin;
    });
  }

  // Finds the block that made a line of the running code.
  function blockAt(line) {
    let best = null, size = Infinity;
    for (const [id, ranges] of blockRun.map) for (const r of ranges) {
      if (line - 1 < r.start || line - 1 > r.end || r.end - r.start >= size) continue;
      const block = ws.getBlockById(id);
      if (!block?.previousConnection || block.type === "bb_set_pins") continue;
      best = { block, first: r.start + 1, last: r.end + 1 };
      size = r.end - r.start;
    }
    return best;
  }
  function highlightBlock(line) {
    const found = line && blockAt(line);
    blockRun.visits = line === blockRun.line ? blockRun.visits + 1 : 1; // One line can hold several commands.
    blockRun.line = line;
    if (line && !found) return;
    ws.highlightBlock(found ? found.block.id : null);
    onHighlight(found?.block || null);
  }
  let onHighlight = () => {};
  const commandsIn = (line) => (blockRun.lines[line - 1] || "").replace(/"(\\.|[^"\\])*"/g, "").split(";").length - 1;

  const io = {
    speed,
    generated: (name, args) => project.sensorFunction?.(name, args),
    once: () => !!blockRun,
    commandNames: project.commandNames,
    commands: () => project.commands,
    finished: () => !!project.drone?.finished(),
    // One step is one block in Blocks mode and one line in Code mode.
    stepAt(line) {
      if (!blockRun) return true;
      const found = blockAt(line);
      if (!found) return false;
      const holds = found.block.inputList.some((i) => i.connection?.type === Blockly.ConnectionType.NEXT_STATEMENT);
      return holds ? line === found.first : line === found.last && blockRun.visits >= commandsIn(line);
    },
    builtinLed: () => board.value === "esp32" ? 2 : 13,
    ...(project.arm || project.electronics?.some((c) => c.part === "servo") ? {
      servo(action, pin, angle) {
        const target = mapCodePin(mapping, pin);
        if (target !== -1 && project.electronicsControl?.hasServo(target)) {
          const problem = pinProblem(board.value, target, "output");
          if (problem) throw new Error(problem);
          project.electronicsControl.servo(target, angle);
          return;
        }
        if (!project.arm) {
          if (!unconnected.has(pin)) {
            unconnected.add(pin);
            renderMapping();
          }
          return;
        }
        const problem = pinProblem(board.value, target === -1 ? pin : target, "output");
        if (problem) throw new Error(problem);
        if (target === -1) return;
        const joint = project.hardware.arm.joints.find((j) => Number(pinOf(j.setting)) === Number(target));
        if (!joint) {
          if (!unconnected.has(pin)) {
            unconnected.add(pin);
            renderMapping();
          }
          return;
        }
        if (angle !== undefined) {
          const c = project.arm.settings.calibration[joint.key];
          if (angle < c.min || angle > c.max) {
            say(`${(project.arm.joints || JOINTS)[joint.key].label} servo is limited to ${c.min}–${c.max}°.`);
          }
          project.arm.writeServo(joint.key, angle);
        }
      },
    } : {}),
    analogPin: (i) => board.value === "esp32" ? [36, 39, 34, 35, 32, 33][i] ?? -1 : 14 + i,
    write(pin, value) {
      const target = mapCodePin(mapping, pin);
      const problem = pinProblem(board.value, target === -1 ? pin : target, "output");
      if (problem) throw new Error(problem);
      if (target === -1) return;
      outputs.set(target, value);
      scene.model.writePin(target, value > 0, value / 255);
      updateMotors();
      const builtin = board.value === "esp32" ? 2 : 13;
      const connected = Number(target) === builtin || pinEntries().some((e) => Number(pinOf(e.pin.name)) === Number(target));
      if (!connected && !unconnected.has(pin)) {
        unconnected.add(pin);
        renderMapping();
      }
      renderLive();
    },
    tone(original, frequency) {
      const pin = mapCodePin(mapping, original);
      project.electronicsControl?.tone(pin, frequency);
    },
    lcd(address, action, a, b) { project.electronicsControl?.lcd(address, action, a, b); },
    read(original) {
      const pin = mapCodePin(mapping, original);
      const component = project.electronicsControl?.digital(pin);
      if (component !== undefined) return component;
      const extra = project.sensorDigital?.(pin);
      if (extra !== undefined) return extra;
      const s = sensorFor(pin);
      if (s?.kind === "line") {
        const on = !!scene.model.robot?.seesBlack(s.side);
        return settings.option("invert") ? !on : on;
      }
      if (s?.kind === "input") return settings.testInput();
      return (outputs.get(pin) || 0) > 0;
    },
    analogRead(original) {
      const pin = mapCodePin(mapping, original);
      const component = project.electronicsControl?.analog(pin);
      if (component !== undefined) return component;
      const analog = project.sensorAnalog?.(pin);
      if (analog !== undefined) return analog;
      const extra = project.sensorDigital?.(pin);
      if (extra !== undefined) return extra ? (board.value === "esp32" ? 4095 : 1023) : 0;
      const s = sensorFor(pin);
      if (s) return (s.kind === "line" ? !!scene.model.robot?.seesBlack(s.side) : settings.testInput()) ? (board.value === "esp32" ? 4095 : 1023) : 0;
      return 0;
    },
    pulseIn(original) {
      const pin = mapCodePin(mapping, original);
      const reading = project.sensorPulse?.(pin);
      if (reading) {
        const cm = reading.cm;
        return cm < 0 ? 0 : cm * 2 / 0.0343;
      }
      const s = sensorFor(pin);
      if (!s || s.kind !== "distance") return 0;
      return hardware.distance() * 2 / 0.0343;
    },
    reset() {
      outputs.clear();
      pinSystem.resetLights();
      scene.model.reset();
    },
    start() {
      $("arduino-serial").textContent = "";
      serialPartial = "";
      scene.model.start?.();
    },
    advance: scene.model.clock?.advance,
    highlight(line, stepping = false) {
      if (blockRun) return highlightBlock(line);
      if (activeLine === line) return;
      // A program runs many lines in one second. Showing each one would slow the simulation down.
      const now = performance.now();
      if (line && !stepping && now - lastLineShown < 100) return;
      lastLineShown = now;
      lines.children[activeLine - 1]?.classList.remove("active");
      activeLine = line;
      lines.children[activeLine - 1]?.classList.add("active");
      if (line && mode === "code") {
        const top = (line - 1) * 21;
        if (top < source.scrollTop || top > source.scrollTop + source.clientHeight - 42) {
          source.scrollTop = Math.max(0, top - source.clientHeight / 3);
          lines.scrollTop = source.scrollTop;
        }
      }
    },
    print(value, newline) {
      const out = $("arduino-serial");
      serialPartial += value;
      out.textContent += value + (newline ? "\n" : "");
      if (newline) {
        if (blockRun) say("Serial: " + serialPartial);
        serialPartial = "";
      }
      if (out.textContent.length > 12000) out.textContent = out.textContent.slice(-8000);
      out.scrollTop = out.scrollHeight;
    },
    error(e) {
      if (!blockRun) showErrors([e]);
      say(blockRun ? `The simulator could not run these blocks. ${e.message}` : explain([e]));
    },
    onChange: (state) => {
      renderLive(state.running);
      ioState(state);
    },
  };
  if (circuit) {
    Object.assign(io, circuit.io, {
      reset() {
        pinSystem.resetLights();
        circuit.io.reset();
      },
    });
  }
  const runtime = createArduinoRuntime(io);
  let ioState = () => {};
  const startRuntime = runtime.start;
  const stepRuntime = runtime.step;
  // Returns true when the click was handled, also when the code has a mistake.
  runtime.start = (code, stepMode = false) => {
    const { problems } = checkCode(code);
    if (problems.length) {
      showErrors(problems);
      say(explain(problems));
      return true;
    }
    if (runtime.isRunning()) runtime.stop();
    blockRun = null;
    showErrors([]);
    prepareMapping(code);
    startRuntime(code, stepMode);
    return true;
  };
  runtime.step = (code) => (runtime.isRunning() ? stepRuntime(code) : runtime.start(code, true));
  // Runs a block program from its generated code, so blocks and written code act on the same circuit.
  function runBlocks(code, stepMode = false) {
    if (runtime.isRunning()) return stepMode ? stepRuntime(code.text) : true;
    blockRun = { map: code.map, lines: code.text.split("\n"), line: 0, visits: 0 };
    startRuntime(code.text, stepMode);
    return true;
  }

  function apply() {
    const coding = mode === "code";
    editor.classList.toggle("coding", coding);
    editor.classList.toggle("choosing", mode === "choose");
    panel.hidden = !coding;
    chooser.hidden = mode !== "choose";
    switcher.hidden = !available || mode === "choose";
    $("see").hidden = coding || mode === "choose";
    for (const b of switcher.querySelectorAll("button")) {
      const on = b.dataset.switchMode === mode;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", String(on));
    }
    const mobile = document.querySelector('[data-mobile-tab="blocks"]');
    if (mobile) mobile.textContent = coding ? "Code" : "Blocks";
    if (coding) {
      decide();
      if (!edited) text = fresh();
      source.value = text;
      showSource();
    }
    requestAnimationFrame(() => { if (window.Blockly && mode === "blocks") Blockly.svgResize(ws); });
  }

  function showSource() {
    renderLines();
    renderHelp();
    renderNote();
    check();
    prepareMapping(source.value);
  }
  function renderNote() {
    $("arduino-note").textContent = edited
      ? "You edited this code, so changes to your blocks no longer change it. Click “Use code from blocks” to follow the blocks again."
      : "This code comes from your blocks. Edit it to write your own program.";
    $("arduino-previous").hidden = !previous || previous === text;
  }

  const hasBlocks = () => ws.getBlocksByType("start", false).some((s) =>
    s.getDescendants(false).some((b) => b !== s && !b.isShadow() && b.type !== "bb_set_pins"));
  // Unedited code: the code of the blocks, or a short starter when there are no blocks yet.
  const fresh = () => (hasBlocks() && blockCode()) || template();
  function decide() {
    if (!undecided) return;
    undecided = false;
    edited = !!text.trim() && text !== template() && text !== blockCode();
  }
  // Keeps unedited code equal to the blocks, and checks the pins again after a change in the circuit.
  function refresh() {
    if (mode !== "code") return;
    if (!edited && !undecided && !runtime.isRunning()) {
      const next = fresh();
      if (next !== text) {
        text = source.value = next;
        showSource();
        return;
      }
    }
    if (circuit) { renderHelp(); renderMapping(); }
  }

  function choose(next) {
    if (next === mode) return;
    if (mode === "code" && edited && !confirm(`Your ${codeName} cannot be changed back into blocks.\n\nYour blocks are still as you left them, and your code stays saved in the Code tab. Switch to the blocks?`)) return;
    onSwitch();
    mode = next;
    apply();
    onSave();
  }

  chooser.querySelectorAll("[data-program-mode]").forEach((b) => {
    b.onclick = () => choose(b.dataset.programMode);
  });
  switcher.querySelectorAll("[data-switch-mode]").forEach((b) => {
    b.onclick = () => choose(b.dataset.switchMode);
  });

  source.addEventListener("input", () => {
    text = source.value;
    if (!edited) { edited = true; renderNote(); }
    if (runtime.isRunning()) runtime.stop();
    renderLines();
    onSave();
    clearTimeout(checkTimer);
    checkTimer = setTimeout(() => {
      check();
      if (!runtime.isRunning()) prepareMapping(source.value);
    }, 400);
  });
  source.addEventListener("scroll", () => { lines.scrollTop = source.scrollTop; });
  source.addEventListener("keydown", (e) => {
    if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      source.setRangeText("  ", source.selectionStart, source.selectionEnd, "end");
      source.dispatchEvent(new Event("input"));
    } else if (e.key === "Enter") {
      const before = source.value.slice(0, source.selectionStart);
      const current = before.slice(before.lastIndexOf("\n") + 1);
      const indent = (/^\s*/.exec(current) || [""])[0] + (/\{\s*$/.test(current) ? "  " : "");
      e.preventDefault();
      source.setRangeText("\n" + indent, source.selectionStart, source.selectionEnd, "end");
      source.dispatchEvent(new Event("input"));
    }
  });

  // own: the new text is the student's own code, so it does not follow the blocks.
  function replace(next, question, own) {
    if (edited && source.value.trim() && source.value !== next) {
      if (question && !confirm(question + "\n\nYou can get your code back with “Bring back my code”.")) return;
      previous = source.value;
    }
    if (runtime.isRunning()) runtime.stop();
    text = source.value = next;
    edited = own;
    showSource();
    onSave();
  }
  let blockCode = () => "";
  $("arduino-from-blocks").onclick = () => replace(blockCode(), `Replace your ${codeName} with the code from your blocks?`, false);
  $("arduino-template").onclick = () => replace(template(), `Replace your ${codeName} with the starter code?`, true);
  $("arduino-previous").onclick = () => replace(previous, "", true);
  $("arduino-copy").onclick = () => navigator.clipboard.writeText(source.value).then(
    () => say("Code copied."), () => say("Could not copy the code."));
  $("arduino-download").onclick = () => {
    const url = URL.createObjectURL(new Blob([source.value], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "buxinblox.ino";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  $("arduino-clear").onclick = () => { $("arduino-serial").textContent = ""; };

  return {
    runtime,
    get mode() { return mode; },
    isCode: () => mode === "code",
    load(data) {
      if (!data) return;
      mode = ["blocks", "code", "choose"].includes(data.mode) ? data.mode : "blocks";
      if (!available) mode = "blocks";
      previous = typeof data.previous === "string" ? data.previous : "";
      text = typeof data.text === "string" ? data.text : "";
      edited = data.edited === true && !!text;
      undecided = data.edited === undefined && !!text.trim();
    },
    save: () => mode !== "blocks" || edited || undecided || previous
      ? { mode, ...(text ? { text } : {}), ...(undecided ? {} : { edited }), ...(previous ? { previous } : {}) }
      : undefined,
    refresh, runBlocks, circuitIssues,
    hasOwnCode: () => edited || undecided || !!previous,
    apply,
    choose,
    connect(callbacks) {
      onSave = callbacks.save || onSave;
      onSwitch = callbacks.switch || onSwitch;
      blockCode = callbacks.blockCode || blockCode;
      ioState = callbacks.onChange || ioState;
      onHighlight = callbacks.highlight || onHighlight;
    },
    code() {
      if (mode === "code" && source.value !== text) {
        text = source.value;
        edited = true;
        onSave();
      }
      return { start: true, used: [], text, map: new Map() };
    },
    editFromBlocks() {
      choose("code");
      if (edited) say(`Your saved ${codeName} is open. Click “Use code from blocks” to replace it with the code from your blocks.`);
    },
    hardwareProblems() {
      if (mode !== "code" || circuit) return [];
      const current = codePinMapping(source.value, pinEntries(), board.value);
      return current.changes
        .filter((c) => pinProblem(board.value, c.from, c.entry.pin.direction || "output"))
        .map((c) => `${c.name}: ${pinProblem(board.value, c.from, c.entry.pin.direction || "output")}`);
    },
  };
}
