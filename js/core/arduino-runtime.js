import { CodeError } from "./arduino-parser.js";
import { checkArduino } from "./arduino-check.js";
import { LIST_CAPACITY } from "../blocks/logic.js";

class Signal {
  constructor(kind, value) { this.kind = kind; this.value = value; }
}
const BREAK = new Signal("break");
const CONTINUE = new Signal("continue");
const CANCEL = new Signal("cancel");

class Scope {
  constructor(parent = null) { this.parent = parent; this.vars = new Map(); }
  find(name) {
    for (let s = this; s; s = s.parent) if (s.vars.has(name)) return s.vars.get(name);
    return null;
  }
}

function convert(value, type) {
  if (Array.isArray(value)) return value;
  switch (type) {
    case "int": return Math.trunc(Number(value)) || 0;
    case "float": return Number(value);
    case "bool": return Boolean(value);
    case "String": return String(value);
    default: return value;
  }
}

// The second value of Serial.print is a number base for whole numbers and a number of digits for decimals.
function format(value, digits, decimal = !Number.isInteger(value)) {
  if (typeof value === "boolean") return value ? "1" : "0";
  if (typeof value === "number" && !decimal && [2, 8, 10, 16].includes(Number(digits))) return Math.trunc(value).toString(Number(digits)).toUpperCase();
  if (typeof value === "number" && digits !== undefined) return value.toFixed(Number(digits));
  return String(value);
}

export function createArduinoRuntime(io) {
  let run = 0, running = false, paused = false, stepping = false;
  let release = null;

  const constants = {
    HIGH: 1, LOW: 0, INPUT: 0, OUTPUT: 1, INPUT_PULLUP: 2,
    LED_BUILTIN: 13, PI: Math.PI, DEC: 10, HEX: 16, OCT: 8, BIN: 2, ADC_11db: 3, SERIAL_8N1: 0x800001c,
    HALF_PI: Math.PI / 2, TWO_PI: Math.PI * 2, DEG_TO_RAD: Math.PI / 180, RAD_TO_DEG: 180 / Math.PI,
  };
  for (let i = 0; i < 20; i++) constants["A" + i] = io.analogPin ? io.analogPin(i) : 14 + i;
  function updateBoardConstants() {
    if (io.builtinLed) constants.LED_BUILTIN = io.builtinLed();
  }

  function stop() {
    run++;
    running = false;
    paused = false;
    stepping = false;
    if (release) { const r = release; release = null; r(); }
    io.highlight?.(null);
    io.reset();
    io.onChange({ running, paused });
  }

  function start(source, stepMode = false) {
    const { program, problems } = checkArduino(source, io.commandNames);
    if (problems.length) {
      io.error?.(problems[0]);
      return false;
    }
    stop();
    updateBoardConstants();
    running = true;
    stepping = stepMode;
    io.reset();
    io.start?.();
    io.onChange({ running, paused: false, stepping });
    const me = run;
    execute(program, me).catch((e) => {
      if (me !== run || e === CANCEL) return;
      stop();
      io.error?.(e);
    });
    return true;
  }

  async function execute(program, me) {
    let virtualTime = 0;
    let lastYield = performance.now();
    let depth = 0;
    const alive = () => { if (me !== run) throw CANCEL; };

    async function checkpoint(force = false) {
      alive();
      while (paused && !stepping && me === run) {
        await new Promise((r) => setTimeout(r, 20));
      }
      alive();
      if (force || performance.now() - lastYield > 16) {
        await new Promise((r) => setTimeout(r, 0));
        lastYield = performance.now();
      }
      alive();
    }

    async function wait(ms) {
      alive();
      ms = Math.max(0, Number(ms) || 0);
      virtualTime += ms;
      if (stepping) {
        if (io.advance && ms > 0) {
          await io.advance(Math.min(ms, 1000), { paused: () => false, speed: () => 1, alive: () => me === run });
        }
        alive();
        return;
      }
      if (ms === 0) return checkpoint();
      if (io.advance) {
        await io.advance(ms, { paused: () => paused, speed: io.speed, alive: () => me === run });
      } else {
        let remaining = ms;
        while (remaining > 0 && me === run) {
          const chunk = Math.min(20, remaining);
          await new Promise((r) => setTimeout(r, chunk));
          if (!paused) remaining -= chunk * Number(io.speed());
        }
      }
      alive();
      lastYield = performance.now();
    }

    const global = new Scope();

    function lookup(name, scope, line) {
      const cell = scope.find(name);
      if (cell) return cell;
      if (Object.hasOwn(constants, name)) return { value: constants[name], type: "int", constant: true };
      throw new CodeError(`“${name}” is not defined. Check the spelling or declare it, for example int ${name} = 0;`, line);
    }

    function floatExpr(node, scope) {
      if (!node) return false;
      switch (node.kind) {
        case "literal": return !!node.float;
        case "id": return scope.find(node.name)?.type === "float";
        case "index": return scope.find(node.object?.name)?.type === "float";
        case "cast": return node.type === "float";
        case "unary": return ["-", "+"].includes(node.op) && floatExpr(node.arg, scope);
        case "binary":
          if (["+", "-", "*", "/", "%"].includes(node.op)) return floatExpr(node.left, scope) || floatExpr(node.right, scope);
          return false;
        case "conditional": return floatExpr(node.yes, scope) || floatExpr(node.no, scope);
        case "assign": return floatExpr(node.target, scope);
        case "call": {
          const f = program.functions.get(node.name);
          if (f) return f.type === "float";
          if (io.commandNames?.has(node.name)) return true;
          return ["sqrt", "pow", "sin", "cos", "tan", "atan2", "acos", "fmod", "fabs", "bbDivide", "bbRemainder", "bbMap", "bbMin", "bbMax", "bbLimit", "bbRandom"].includes(node.name);
        }
        default: return false;
      }
    }

    async function reference(node, scope) {
      if (node.kind === "id") {
        const cell = lookup(node.name, scope, node.line);
        return {
          get: () => cell.value,
          set: (v) => {
            if (cell.constant) throw new CodeError(`“${node.name}” is a constant and cannot be changed.`, node.line);
            cell.value = convert(v, cell.type);
            return cell.value;
          },
        };
      }
      if (node.kind === "index") {
        const array = await evaluate(node.object, scope);
        const index = Math.trunc(Number(await evaluate(node.index, scope)));
        if (!Array.isArray(array)) throw new CodeError("Only an array can use [ ].", node.line);
        if (index < 0 || index >= array.length) throw new CodeError(`Array position ${index} does not exist. The first position is 0.`, node.line);
        const type = node.object.kind === "id" ? scope.find(node.object.name)?.type : "auto";
        return {
          get: () => array[index],
          set: (v) => (array[index] = convert(v, type || "auto")),
        };
      }
      if (node.kind === "member") {
        const list = await evaluate(node.object, scope);
        if (!list?.bbList) throw new CodeError(`The simulator does not support “.${node.name}” here.`, node.line, true);
        return { get: () => list.items.length, set: (v) => (list.items.length = Math.max(0, Math.min(list.items.length, Math.trunc(Number(v))))) };
      }
      throw new CodeError("Cannot change this value.", node.line);
    }

    function binary(op, a, b, floating, line) {
      switch (op) {
        case "+":
          if (typeof a === "string" || typeof b === "string") return String(a) + String(b);
          return Number(a) + Number(b);
        case "-": return a - b;
        case "*": return a * b;
        case "/":
          if (Number(b) === 0) throw new CodeError("Cannot divide by 0.", line);
          return floating ? a / b : Math.trunc(a / b);
        case "%":
          if (Number(b) === 0) throw new CodeError("Cannot divide by 0.", line);
          return Math.trunc(a) % Math.trunc(b);
        case "==": return a == b;
        case "!=": return a != b;
        case "<": return a < b;
        case ">": return a > b;
        case "<=": return a <= b;
        case ">=": return a >= b;
        case "&": return a & b;
        case "|": return a | b;
        case "^": return a ^ b;
        case "<<": return a << b;
        case ">>": return a >> b;
        default: throw new CodeError(`Unsupported operator ${op}.`, line);
      }
    }

    const builtin = {
      pinMode: (pin, mode) => { io.pinMode?.(Number(pin), Number(mode)); },
      digitalWrite: (pin, value) => { io.write(Number(pin), value ? 255 : 0); },
      analogWrite: (pin, value) => { io.write(Number(pin), Math.max(0, Math.min(255, Number(value))), true); },
      digitalRead: (pin) => io.read(Number(pin)) ? 1 : 0,
      analogRead: (pin) => io.analogRead(Number(pin)),
      delay: (ms) => wait(ms),
      delayMicroseconds: (us) => { virtualTime += Number(us) / 1000; },
      millis: () => Math.floor(virtualTime),
      micros: () => Math.floor(virtualTime * 1000),
      pulseIn: (pin, state = 1, timeout = 1000000) => io.pulseIn(Number(pin), Number(timeout)),
      random: (a, b) => {
        let lo = 0, hi = Math.trunc(a);
        if (b !== undefined) { lo = Math.trunc(a); hi = Math.trunc(b); }
        return hi <= lo ? lo : lo + Math.floor(Math.random() * (hi - lo));
      },
      randomSeed: () => {},
      map: (x, a, b, c, d) => b === a ? c : Math.trunc((x - a) * (d - c) / (b - a) + c),
      constrain: (x, a, b) => Math.min(Math.max(x, a), b),
      min: Math.min, max: Math.max, abs: Math.abs,
      round: (x) => Math.sign(x) * Math.floor(Math.abs(x) + 0.5),
      floor: Math.floor, ceil: Math.ceil, sqrt: Math.sqrt, pow: Math.pow,
      sin: Math.sin, cos: Math.cos, tan: Math.tan, atan2: Math.atan2, acos: Math.acos, fmod: (a, b) => a % b, fabs: Math.abs,
      int: (x) => convert(x, "int"), float: (x) => Number(x), String: (x) => String(x),
      bool: (x) => Boolean(x),
      F: (x) => x,
      tone: (pin, frequency) => { io.tone?.(Number(pin), Number(frequency)); },
      noTone: (pin) => { io.tone?.(Number(pin), 0); },
      sq: (x) => x * x, log: Math.log, exp: Math.exp, isnan: (x) => Number.isNaN(Number(x)),
      bitRead: (x, n) => (x >> n) & 1, bit: (n) => 1 << n, highByte: (x) => (x >> 8) & 255, lowByte: (x) => x & 255,
      long: (x) => convert(x, "int"), byte: (x) => Math.trunc(Number(x)) & 255, char: (x) => String.fromCharCode(Number(x)),
      yield: () => {}, analogReference: () => {}, noInterrupts: () => {}, interrupts: () => {},
      // The simulated I2C bus answers through the LCD and sensor code.
      "Wire.begin": () => {}, "Wire.beginTransmission": () => {}, "Wire.write": () => 1, "Wire.endTransmission": () => 0,
      "Wire.requestFrom": () => 0, "Wire.available": () => 0, "Wire.read": () => 0,
      analogReadResolution: () => {},
      analogSetPinAttenuation: () => {},
      // Other serial ports have no device in the simulation.
      ...Object.fromEntries(["Serial1", "Serial2"].flatMap((port) => [
        [`${port}.setRxBufferSize`, () => 0], [`${port}.begin`, () => {}], [`${port}.available`, () => 0], [`${port}.read`, () => -1], [`${port}.write`, () => 1],
      ])),
      "Serial.begin": () => {},
      "Serial.available": () => 0, "Serial.read": () => -1, "Serial.flush": () => {}, "Serial.setTimeout": () => {},
      "Serial.write": (v) => io.print(typeof v === "number" ? String.fromCharCode(v) : String(v), false),
    };

    async function call(node, scope) {
      const values = [];
      for (const a of node.args) values.push(await evaluate(a, scope));
      if (node.object && !(node.object.kind === "id" && (node.object.name === "Serial" || node.object.name === "Wire"))) {
        const object = await evaluate(node.object, scope);
        if (object && object.lcdObject) {
          const method = node.name.split(".").pop();
          const send = (action, a, b) => io.lcd?.(object.address, action, a, b);
          if (method === "init" || method === "begin" || method === "clear") send(method === "clear" ? "clear" : "init");
          else if (method === "setCursor") send("cursor", values[0], values[1]);
          else if (method === "print" || method === "println") send("print", format(values[0], values[1]));
          else if (method === "backlight") send("backlight", true);
          else if (method === "noBacklight") send("backlight", false);
          else throw new CodeError(`The simulator does not support ${node.name}().`, node.line, true);
          return 0;
        }
        if (object?.bbList) {
          const method = node.name.split(".").pop(), items = object.items, k = Math.trunc(Number(values[0])) - 1;
          if (method === "add") { if (items.length < LIST_CAPACITY) items.push(Number(values[0])); }
          else if (method === "get") return items[k] ?? 0;
          else if (method === "set") { if (k >= 0 && k < items.length) items[k] = Number(values[1]); }
          else if (method === "remove") { if (k >= 0 && k < items.length) items.splice(k, 1); }
          else throw new CodeError(`A list does not have ${method}().`, node.line);
          return 0;
        }
        if (object && object.servoObject) {
          if (!io.servo) throw new CodeError("Add a robot arm to use servo motors in 3D.", node.line);
          const method = node.name.split(".").pop();
          if (method === "attach") {
            const pin = Math.trunc(Number(values[0]));
            object.pin = pin;
            object.attached = true;
            io.servo("attach", pin, object.angle);
            return 1;
          }
          if (method === "write" || method === "writeMicroseconds") {
            let angle = Math.trunc(Number(values[0]));
            if (method === "writeMicroseconds") angle = Math.round((angle - 544) * 180 / (2400 - 544));
            angle = Math.max(0, Math.min(180, angle));
            object.angle = angle;
            if (object.attached) io.servo("write", object.pin, angle);
            return 0;
          }
          if (method === "read") return object.angle ?? 90;
          if (method === "readMicroseconds") return Math.round(544 + (object.angle ?? 90) * (2400 - 544) / 180);
          if (method === "attached") return !!object.attached;
          if (method === "detach") {
            object.attached = false;
            return 0;
          }
          throw new CodeError(`The simulator does not support ${node.name}().`, node.line, true);
        }
      }
      const f = program.functions.get(node.name);
      if (f) {
        // Some generated sensor functions measure time too finely for the simulator, which answers for them.
        const answer = io.generated?.(node.name, values, f);
        if (answer !== undefined) return convert(answer, f.type);
        if (values.length !== f.params.length) {
          throw new CodeError(`${node.name}() needs ${f.params.length} value(s), but got ${values.length}.`, node.line);
        }
        if (depth > 100) throw new CodeError("Too many function calls inside each other.", node.line);
        const local = new Scope(global);
        f.params.forEach((p, i) => local.vars.set(p.name, { value: convert(values[i], p.array ? "auto" : p.type), type: p.type, constant: false }));
        depth++;
        try {
          return await invoke(f, local);
        } finally {
          depth--;
        }
      }
      if (node.name === "Serial.print" || node.name === "Serial.println") {
        const [value = "", digits] = values;
        io.print(format(value, digits, floatExpr(node.args[0], scope) || !Number.isInteger(value)), node.name === "Serial.println");
        return 0;
      }
      if (io.commandNames?.has(node.name)) {
        const command = io.commands?.()?.[node.name];
        if (!command) throw new CodeError("The 3D view did not open, so this command cannot run.", node.line);
        return await command(values, { wait });
      }
      if (Object.hasOwn(builtin, node.name)) {
        try {
          return await builtin[node.name](...values);
        } catch (e) {
          if (e instanceof CodeError || e instanceof Signal) throw e;
          throw new CodeError(e.message, node.line);
        }
      }
      throw new CodeError(`The simulator does not support ${node.name}(). Check the spelling.`, node.line, true);
    }

    async function invoke(f, local) {
      try {
        for (const s of f.body.body) await exec(s, local);
      } catch (e) {
        if (e instanceof Signal && e.kind === "return") return convert(e.value, f.type);
        throw e;
      }
      return 0;
    }

    async function evaluate(node, scope) {
      alive();
      switch (node.kind) {
        case "literal": return node.value;
        case "id": return lookup(node.name, scope, node.line).value;
        case "index":
        case "member": return (await reference(node, scope)).get();
        case "array": {
          const out = [];
          for (const item of node.items) out.push(await evaluate(item, scope));
          return out;
        }
        case "call": return call(node, scope);
        case "cast": return convert(await evaluate(node.arg, scope), node.type);
        case "conditional":
          return await evaluate(node.test, scope) ? evaluate(node.yes, scope) : evaluate(node.no, scope);
        case "assign": {
          const ref = await reference(node.target, scope);
          const value = await evaluate(node.value, scope);
          if (node.op === "=") return ref.set(value);
          const op = node.op.slice(0, -1);
          return ref.set(binary(op, ref.get(), value, floatExpr(node.target, scope) || floatExpr(node.value, scope), node.line));
        }
        case "unary": {
          if (node.op === "++" || node.op === "--") {
            const ref = await reference(node.arg, scope);
            const old = ref.get();
            const value = ref.set(Number(old) + (node.op === "++" ? 1 : -1));
            return node.prefix ? value : old;
          }
          const v = await evaluate(node.arg, scope);
          if (node.op === "!") return !v;
          if (node.op === "-") return -v;
          if (node.op === "+") return +v;
          if (node.op === "~") return ~v;
          break;
        }
        case "binary": {
          const a = await evaluate(node.left, scope);
          if (node.op === "&&") return a ? Boolean(await evaluate(node.right, scope)) : false;
          if (node.op === "||") return a ? true : Boolean(await evaluate(node.right, scope));
          const b = await evaluate(node.right, scope);
          return binary(node.op, a, b, floatExpr(node.left, scope) || floatExpr(node.right, scope), node.line);
        }
      }
      throw new CodeError("The simulator cannot run this expression.", node.line);
    }

    async function declare(node, scope) {
      for (const v of node.vars) {
        let value = v.init ? await evaluate(v.init, scope) : 0;
        if (node.type === "BBList") {
          scope.vars.set(v.name, { value: { bbList: true, items: [] }, type: "BBList", constant: true });
          continue;
        }
        if (v.array && typeof value === "string") {
          scope.vars.set(v.name, { value, type: "String", constant: node.constant });
          continue;
        }
        if (v.array) {
          const initial = Array.isArray(value) ? value : [];
          const size = v.array.kind === "autoSize" ? initial.length : Math.trunc(Number(await evaluate(v.array, scope)));
          if (size < 0 || size > 10000) throw new CodeError("Choose an array size between 0 and 10000.", node.line);
          value = Array.from({ length: size }, (_, i) => node.type === "Servo"
            ? { servoObject: true, pin: -1, attached: false }
            : convert(initial[i] ?? (node.type === "String" ? "" : 0), node.type));
        } else {
          if (node.type === "Servo") value = { servoObject: true, pin: -1, attached: false };
          if (node.type === "LiquidCrystal_I2C") value = { lcdObject: true, address: Array.isArray(value) ? Number(value[0]) : 0x27 };
          if (!v.init && node.type === "String") value = "";
          value = convert(value, node.type);
        }
        const type = node.type === "auto"
          ? (typeof value === "string" ? "String" : floatExpr(v.init, scope) ? "float" : typeof value === "boolean" ? "bool" : "int")
          : node.type;
        scope.vars.set(v.name, { value, type, constant: node.constant });
      }
    }

    async function stepAfter(node) {
      if (!stepping || (io.stepAt && !io.stepAt(node.line))) return;
      alive();
      io.onChange({ running, paused: true, stepping: true });
      await new Promise((r) => { release = r; });
      alive();
    }

    async function loopStep() {
      await checkpoint();
      if (!stepping) {
        // Let simulated time pass in loops that do not contain a delay.
        virtualTime += 1;
      }
    }

    async function exec(node, scope) {
      if (!node) return;
      await checkpoint();
      if (node.kind === "block") {
        const local = new Scope(scope);
        for (const s of node.body) await exec(s, local);
        return;
      }
      if (node.kind === "empty") return;
      io.highlight?.(node.line, stepping);
      switch (node.kind) {
        case "decl":
          await declare(node, scope);
          await stepAfter(node);
          return;
        case "expr":
          await evaluate(node.expr, scope);
          await stepAfter(node);
          return;
        case "if": {
          const yes = await evaluate(node.test, scope);
          await stepAfter(node);
          await exec(yes ? node.yes : node.no, scope);
          return;
        }
        case "while":
          await stepAfter(node);
          while (await evaluate(node.test, scope)) {
            try { await exec(node.body, scope); }
            catch (e) {
              if (e === BREAK) break;
              if (e !== CONTINUE) throw e;
            }
            await loopStep();
          }
          return;
        case "do":
          do {
            try { await exec(node.body, scope); }
            catch (e) {
              if (e === BREAK) break;
              if (e !== CONTINUE) throw e;
            }
            await loopStep();
          } while (await evaluate(node.test, scope));
          return;
        case "for": {
          const local = new Scope(scope);
          if (node.init?.kind === "decl") await declare(node.init, local);
          else if (node.init) await evaluate(node.init.expr, local);
          await stepAfter(node);
          while (!node.test || await evaluate(node.test, local)) {
            try { await exec(node.body, local); }
            catch (e) {
              if (e === BREAK) break;
              if (e !== CONTINUE) throw e;
            }
            if (node.update) await evaluate(node.update, local);
            await loopStep();
          }
          return;
        }
        case "switch": {
          const value = await evaluate(node.value, scope);
          let index = -1;
          for (let i = 0; i < node.cases.length; i++) {
            const c = node.cases[i];
            if (c.test && (await evaluate(c.test, scope)) == value) { index = i; break; }
          }
          if (index < 0) index = node.cases.findIndex((c) => !c.test);
          if (index < 0) return;
          const local = new Scope(scope);
          try {
            for (let i = index; i < node.cases.length; i++) {
              for (const s of node.cases[i].body) await exec(s, local);
            }
          } catch (e) {
            if (e !== BREAK) throw e;
          }
          return;
        }
        case "break": throw BREAK;
        case "continue": throw CONTINUE;
        case "return": throw new Signal("return", node.value ? await evaluate(node.value, scope) : 0);
      }
      throw new CodeError("The simulator cannot run this statement.", node.line);
    }

    for (const g of program.globals) await declare(g, global);
    await invoke(program.functions.get("setup"), new Scope(global));
    while (me === run) {
      await invoke(program.functions.get("loop"), new Scope(global));
      if (io.once?.()) {
        // A block program runs once from “when Arduino starts”, as on the other pages.
        if (stepping || io.finished?.()) { stop(); return; }
        while (me === run) await new Promise((r) => setTimeout(r, 50));
        return;
      }
      await wait(20);
    }
  }

  return {
    start,
    stop,
    isRunning: () => running,
    togglePause() {
      if (!running) return;
      if (stepping) {
        stepping = false;
        paused = false;
        if (release) { const r = release; release = null; r(); }
      } else paused = !paused;
      io.onChange({ running, paused });
    },
    step(source) {
      if (!running) return start(source, true);
      if (release) {
        const r = release;
        release = null;
        r();
      } else {
        stepping = true;
        paused = false;
      }
      return true;
    },
  };
}
