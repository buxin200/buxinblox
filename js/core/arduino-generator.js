import { field as F, input as V, operator, startBlock, outputPin } from "./program-reader.js";
import { generateMath, variableName, listHelpers, insideLoop } from "../blocks/logic.js";

export function generateArduino(ws, project, { esp32 = false, inSetup = false } = {}) {
  const out = new Set(), inp = new Set(), vars = new Set(), servos = new Set();
  let dist = 0;

  const helpers = new Map();
  const lists = new Set();
  let stopped = false;
  let loopCount = 0;
  const name = (b) => {
    const v = variableName(ws, F(b, "VAR"));
    vars.add(v);
    return v;
  };
  const listName = (b) => {
    const v = variableName(ws, F(b, "LIST"));
    lists.add(v);
    return v;
  };

  const hooks = project.arduino ? project.arduino({ F, V, ex: (b) => ex(b), out, inp, esp32 }) : {};

  const ex = (b) => {
    if (!b) return "0";
    const t = b.type;
    const custom = hooks.expression?.(b);
    if (custom !== undefined) return custom;
    if (t == "math_number") return F(b, "NUM");
    if (t == "variables_get") return name(b);
    if (t == "read") {
      inp.add(F(b, "PIN"));
      return `(digitalRead(${F(b, "PIN")}) == ${F(b, "V")})`;
    }
    if (t == "analog") return `analogRead(${F(b, "PIN")})`;
    if (t == "distance") {
      dist = 1;
      out.add(F(b, "T"));
      inp.add(F(b, "E"));
      return `distanceCm(${F(b, "T")}, ${F(b, "E")})`;
    }
    if (t == "logic_negate") return `!(${ex(V(b, "BOOL"))})`;
    if (t == "logic_boolean") return F(b, "BOOL") === "TRUE" ? "true" : "false";
    const m = generateMath(b, ex, helpers);
    if (m !== undefined) return m;
    if (t == "bb_list_get") return `${listName(b)}.get(${ex(V(b, "INDEX"))})`;
    if (t == "bb_list_length") return `${listName(b)}.size`;
    const o = operator(b), x = ex(V(b, "A")), y = ex(V(b, "B"));
    if (o == "/") {
      helpers.set("bbDivide", "float bbDivide(float a, float b) {\n  return b == 0 ? 0 : a / b;\n}\n");
      return `bbDivide(${x}, ${y})`;
    }
    return o == "^" ? `pow(${x}, ${y})` : `(${x} ${o} ${y})`;
  };

  const ps = project.pinSystem;
  const lightVars = new Map();
  const lightVar = (g) => {
    if (!lightVars.has(g.id)) lightVars.set(g.id, `light_${g.id}`);
    return lightVars.get(g.id);
  };

  const generateBlock = (b, p) => {
    let s = "";
    {
      const t = b.type, inner = (i) => gen(V(b, i), p + "  ");
      const q = outputPin(b, project);
      let custom;
      if (ps && t === "bb_set_pins") return "";
      if (ps && ["bb_light", "bb_light_toggle", "bb_light_brightness"].includes(t)) {
        const g = ps.lights.find((x) => x.id === F(b, "L"));
        if (!g) return `${p}// Removed light: this block does nothing.\n`;
        const pin = ps.pin(g.pins[0].name);
        if (pin === null) return `${p}// ${g.label} has no pin.\n`;
        out.add(pin);
        const v = lightVar(g);
        if (t === "bb_light") {
          const on = F(b, "V") !== "LOW";
          custom = `${v} = ${on};\n${p}digitalWrite(${pin}, ${on ? "HIGH" : "LOW"});`;
        } else if (t === "bb_light_toggle") {
          custom = `${v} = !${v};\n${p}digitalWrite(${pin}, ${v} ? HIGH : LOW);`;
        } else {
          const value = ex(V(b, "B"));
          custom = `${v} = (${value}) > 0;\n${p}analogWrite(${pin}, (int)(constrain((float)(${value}), 0, 100) * 255 / 100 + 0.5));`;
        }
      } else {
        custom = hooks.statement?.(b);
      }
      if (custom !== undefined) s += `${p}${custom}\n`;
      else if (q !== null) {
        out.add(q);
        s += `${p}digitalWrite(${q}, ${F(b, "V")});\n`;
      } else if (t == "wait") s += `${p}delay((${ex(V(b, "S"))}) * 1000);\n`;
      else if (t == "forever") s += `${p}while (true) {\n${inner("DO")}${p}  delay(1);\n${p}}\n`;
      else if (t == "controls_repeat_ext") {
        const i = `i${++loopCount}`;
        s += `${p}for (int ${i} = 0; ${i} < ${ex(V(b, "TIMES"))}; ${i}++) {\n${inner("DO")}${p}  delay(1);\n${p}}\n`;
      }
      else if (t == "bb_repeat_until" || t == "controls_whileUntil") {
        const cond = ex(V(b, "BOOL"));
        const test = t == "controls_whileUntil" && F(b, "MODE") === "WHILE" ? cond : `!(${cond})`;
        s += `${p}while (${test}) {\n${inner("DO")}${p}  delay(1);\n${p}}\n`;
      }
      else if (t == "bb_wait_until") s += `${p}while (!(${ex(V(b, "BOOL"))})) {\n${p}  delay(1);\n${p}}\n`;
      else if (t == "bb_break") s += insideLoop(b) ? `${p}break;\n` : `${p}// Break loop must be inside a loop.\n`;
      else if (t == "bb_stop") {
        stopped = true;
        s += `${p}bbStopProgram();\n`;
      }
      else if (t == "bb_list_clear") s += `${p}${listName(b)}.size = 0;\n`;
      else if (t == "bb_list_add") s += `${p}${listName(b)}.add(${ex(V(b, "VALUE"))});\n`;
      else if (t == "bb_list_set") s += `${p}${listName(b)}.set(${ex(V(b, "INDEX"))}, ${ex(V(b, "VALUE"))});\n`;
      else if (t == "bb_list_remove") s += `${p}${listName(b)}.remove(${ex(V(b, "INDEX"))});\n`;
      else if (t == "controls_if") {
        s += `${p}if (${ex(V(b, "IF0"))}) {\n${inner("DO0")}${p}}`;
        for (let i = 1; b.getInput("IF" + i); i++) s += ` else if (${ex(V(b, "IF" + i))}) {\n${inner("DO" + i)}${p}}`;
        s += `${b.getInput("ELSE") ? ` else {\n${inner("ELSE")}${p}}` : ""}\n`;
      }
      else if (t == "motor") {
        const d = F(b, "D");
        for (const [f, m] of [["A", "1"], ["B", "2"]]) {
          out.add(F(b, f));
          s += `${p}digitalWrite(${F(b, f)}, ${d == m ? "HIGH" : "LOW"});\n`;
        }
      } else if (t == "servo") {
        const pin = F(b, "PIN");
        servos.add(pin);
        s += `${p}servo${pin}.write(${ex(V(b, "A"))});\n`;
      } else if (t == "print") s += `${p}Serial.println(${ex(V(b, "N"))});\n`;
      else if (t == "variables_set") s += `${p}${name(b)} = ${ex(V(b, "VALUE"))};\n`;
      else if (t == "math_change") s += `${p}${name(b)} += ${ex(V(b, "DELTA"))};\n`;
    }
    return s;
  };

  // Markers connect generated lines to blocks and are removed before returning the code.
  const gen = (b, p) => {
    let s = '';
    for (; b; b = b.getNextBlock()) {
      if (!b.isEnabled()) continue;
      const chunk = generateBlock(b, p);
      if (chunk) s += '\u0001+' + b.id + '\u0001\n' + chunk + '\u0001-' + b.id + '\u0001\n';
    }
    return s;
  };

  const start = startBlock(ws);
  const main = start ? gen(start.getNextBlock(), '  ') : '';
  const pinSetup = ps ? ps.setupLines() : [];
  const declaredOut = new Set(pinSetup.filter(x => x.mode === 'OUTPUT').map(x => x.pin));
  const declaredIn = new Set(pinSetup.filter(x => x.mode === 'INPUT' || x.mode === 'INPUT_PULLUP').map(x => x.pin));
  const activeLow = new Set(pinSetup.filter(x => x.mode === 'PRESET').map(x => Number(x.pin)));
  const setup = [
    '  Serial.begin(9600);',
    ...pinSetup.map(x => '\u0001+' + x.block.id + '\u0001\n' + x.line + '\n\u0001-' + x.block.id + '\u0001'),
    ...[...out].filter(q => !declaredOut.has(Number(q)) && Number(q) !== -1).map((q) => '  pinMode(' + q + ', OUTPUT);'),
    ...[...inp].filter(q => !declaredIn.has(Number(q)) && Number(q) !== -1).map((q) => '  pinMode(' + q + ', INPUT);'),
    ...[...servos].map((q) => '  servo' + q + '.attach(' + q + ');'),
    ...(hooks.setup?.() || []),
  ];
  const hookHeader = hooks.header?.() || "";
  let stopHeader = "";
  if (stopped) {
    const outputs = [...new Set([...declaredOut, ...[...out].map(Number)])].filter((q) => q >= 0);
    stopHeader = "void bbStopProgram() {\n" +
      (hookHeader.includes("void drive(") ? "  drive(0, 0);\n" : "") +
      outputs.map((q) => `  digitalWrite(${q}, ${activeLow.has(q) ? "HIGH" : "LOW"});\n`).join("") +
      "  while (true) {\n    delay(1);\n  }\n}\n\n";
  }
  const wireHead = (project.connectionComments?.() || []).join("\n");
  const head =
    (wireHead ? wireHead + "\n" : "") +
    hookHeader +
    [...helpers.values()].join("") +
    (lists.size ? listHelpers() + [...lists].map((v) => `BBList ${v} = {};\n`).join("") : "") +
    stopHeader +
    (servos.size ? `#include <${esp32 ? "ESP32Servo" : "Servo"}.h>\n` + [...servos].map((q) => `Servo servo${q};\n`).join("") : "") +
    [...vars].map((v) => `float ${v} = 0;\n`).join("") +
    [...lightVars.values()].map((v) => `bool ${v} = false;\n`).join("") +
    (dist ? "float distanceCm(int t, int e) {\n  digitalWrite(t, LOW); delayMicroseconds(2);\n  digitalWrite(t, HIGH); delayMicroseconds(10);\n  digitalWrite(t, LOW);\n  return pulseIn(e, HIGH, 30000) / 58.0;\n}\n" : "");

  const cleanedSetup = setup.filter((line) => {
    const m = /^  pinMode\((-?\d+), (OUTPUT|INPUT)\);$/.exec(line);
    if (!m) return true;
    const pin = Number(m[1]);
    return !(m[2] === "OUTPUT" ? declaredOut : declaredIn).has(pin);
  });
  // A flight happens once, so its commands go in setup().
  const raw = inSetup
    ? `${head}void setup() {\n${cleanedSetup.join("\n")}\n${main}}\n\nvoid loop() {\n}\n`
    : `${head}void setup() {\n${cleanedSetup.join("\n")}\n}\n\nvoid loop() {\n${main}}\n`;
  const lines = [];
  const map = new Map();
  for (const line of raw.split("\n")) {
    const marker = /^\u0001([+-])(.*)\u0001$/.exec(line);
    if (!marker) {
      lines.push(line);
      continue;
    }
    const id = marker[2];
    if (!map.has(id)) map.set(id, []);
    if (marker[1] === "+") map.get(id).push({ start: lines.length, end: lines.length });
    else {
      const list = map.get(id);
      list[list.length - 1].end = lines.length - 1;
    }
  }

  // Expressions highlight the statement that contains them.
  const attachExpressions = (b) => {
    if (!b) return;
    const ranges = map.get(b.id);
    for (const input of b.inputList || []) {
      const target = input.connection?.targetBlock();
      if (!target) continue;
      if (input.type === Blockly.INPUT_VALUE && ranges) {
        const mark = (x) => {
          if (!map.has(x.id)) map.set(x.id, [{ start: ranges[0].start, end: ranges[0].start }]);
          for (const child of x.inputList || []) {
            const next = child.connection?.targetBlock();
            if (next) mark(next);
          }
        };
        mark(target);
      }
      attachExpressions(target);
    }
    attachExpressions(b.getNextBlock());
  };
  if (start) {
    map.set(start.id, [{ start: lines.indexOf("void loop() {"), end: lines.indexOf("void loop() {") }]);
    attachExpressions(start.getNextBlock());
  }

  return {
    start,
    used: [...out, ...inp, ...servos].map(Number),
    text: lines.join("\n"),
    map,
  };
}
