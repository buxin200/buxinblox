// Checks written Arduino code before it runs: mistakes, code the simulator cannot run, and the pins it uses.
import { parseArduino, CodeError } from "./arduino-parser.js";

const words = (text) => new Set(text.trim().split(/\s+/));

// Commands that arduino-runtime.js can run.
const COMMANDS = words(`pinMode digitalWrite analogWrite digitalRead analogRead delay delayMicroseconds millis micros pulseIn random
  randomSeed map constrain min max abs round floor ceil sqrt pow sin cos tan atan2 acos fmod fabs int float String bool F tone noTone
  sq log exp isnan bitRead bit highByte lowByte long byte char yield analogReference noInterrupts interrupts analogReadResolution
  analogSetPinAttenuation Wire.begin Wire.beginTransmission Wire.write Wire.endTransmission Wire.requestFrom Wire.available Wire.read
  Serial2.setRxBufferSize Serial2.begin Serial2.available Serial2.read Serial2.write Serial1.setRxBufferSize Serial1.begin Serial1.available Serial1.read Serial1.write
  Serial.begin Serial.print Serial.println Serial.available Serial.read Serial.flush Serial.setTimeout Serial.write`);
// Real Arduino commands that need the real board.
const BOARD_ONLY = words(`attachInterrupt detachInterrupt digitalPinToInterrupt shiftOut shiftIn pulseInLong bitWrite bitSet bitClear
  ledcSetup ledcAttach ledcAttachPin ledcWrite ledcWriteTone dacWrite touchRead hallRead analogReadMilliVolts esp_restart
  Serial.parseInt Serial.parseFloat Serial.readString Serial.readStringUntil Serial.readBytes Serial.peek Serial.end Serial.printf
  asin atan isinf lround trunc strlen strcmp strcpy sprintf snprintf dtostrf itoa atoi atof memset memcpy`);
const CONSTANTS = words(`HIGH LOW INPUT OUTPUT INPUT_PULLUP LED_BUILTIN PI HALF_PI TWO_PI DEG_TO_RAD RAD_TO_DEG DEC HEX OCT BIN ADC_11db
  Serial Serial1 Serial2 SERIAL_8N1 Wire`);
const BOARD_CONSTANTS = words("RISING FALLING CHANGE MSBFIRST LSBFIRST"); // Used by commands in BOARD_ONLY.
const METHODS = {
  Servo: words("attach write writeMicroseconds read readMicroseconds attached detach"),
  LiquidCrystal_I2C: words("init begin clear setCursor print println backlight noBacklight"),
  BBList: words("add get set remove"),
};

export function walk(node, visit) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) { node.forEach((n) => walk(n, visit)); return; }
  if (node.kind) visit(node);
  for (const key in node) if (typeof node[key] === "object") walk(node[key], visit);
}

const everything = (program) => [...program.globals, ...[...program.functions.values()].map((f) => f.body)];

// Returns { program, problems }. Each problem has a line, a message and `unsupported`.
// extra: a Set of commands that only this project has, such as the drone commands.
export function checkArduino(source, extra = new Set()) {
  let program;
  try {
    program = parseArduino(source);
  } catch (e) {
    if (!(e instanceof CodeError)) throw e;
    return { program: null, problems: [e] };
  }
  const names = new Map();
  for (const f of program.functions.values()) for (const p of f.params) names.set(p.name, p.type);
  walk(everything(program), (n) => { if (n.kind === "decl") for (const v of n.vars) names.set(v.name, n.type); });

  const problems = [], seen = new Set();
  const add = (message, line, unsupported) => {
    if (seen.has(message)) return;
    seen.add(message);
    problems.push(new CodeError(message, line, unsupported));
  };
  const handlers = new Set(); // attachInterrupt(…, name, …) uses a function without ( ).
  walk(everything(program), (n) => { if (n.kind === "call" && BOARD_ONLY.has(n.name)) n.args.forEach((a) => handlers.add(a)); });
  const known = (name) => names.has(name) || BOARD_CONSTANTS.has(name) || CONSTANTS.has(name) || /^A\d$|^A1\d$/.test(name);
  walk(everything(program), (n) => {
    if (n.kind === "id" && !known(n.name) && !(handlers.has(n) && program.functions.has(n.name))) {
      add(program.functions.has(n.name) || COMMANDS.has(n.name) || extra.has(n.name)
        ? `Add ( ) after “${n.name}” to use this command.`
        : `“${n.name}” is not defined. Check the spelling or declare it, for example int ${n.name} = 0;`, n.line, false);
    }
    if (n.kind !== "call") return;
    if (n.object && !["Serial", "Wire"].includes(n.object.name)) {
      const type = names.get(n.object.name), method = n.name.split(".").pop();
      if (type && !METHODS[type]?.has(method)) add(`The simulator does not support ${n.name}().`, n.line, true);
      return;
    }
    if (program.functions.has(n.name) || COMMANDS.has(n.name) || extra.has(n.name)) return;
    const close = [...COMMANDS, ...extra, ...program.functions.keys()].find((c) => c.toLowerCase() === n.name.toLowerCase());
    if (BOARD_ONLY.has(n.name)) add(`The simulator does not have ${n.name}().`, n.line, true);
    else if (close) add(`Write ${close}() with the same capital letters.`, n.line, false);
    else add(`The simulator does not know ${n.name}(). Check the spelling, or it may come from a library.`, n.line, true);
  });
  return { program, problems: problems.sort((a, b) => a.line - b.line) };
}

// Lists the pins that the program names with a fixed number: [{ pin, use, line, mode }].
// A pinMode whose pin is worked out while the program runs has pin: null.
export function pinsInCode(program, analogPin = (i) => 14 + i, builtinLed = 13) {
  const values = new Map(), changed = new Set();
  walk(everything(program), (n) => {
    if (n.kind === "assign" && n.target.kind === "id") changed.add(n.target.name);
    if (n.kind === "unary" && ["++", "--"].includes(n.op) && n.arg.kind === "id") changed.add(n.arg.name);
  });
  const value = (n) => {
    if (n?.kind === "literal" && typeof n.value === "number") return n.value;
    if (n?.kind !== "id") return null;
    if (values.has(n.name)) return changed.has(n.name) ? null : values.get(n.name);
    if (n.name === "LED_BUILTIN") return builtinLed;
    const a = /^A(\d+)$/.exec(n.name);
    return a ? analogPin(Number(a[1])) : null;
  };
  for (const g of program.globals) for (const v of g.vars) if (!v.array && v.init) { const x = value(v.init); if (x !== null) values.set(v.name, x); }
  const out = [];
  walk(everything(program), (n) => {
    if (n.kind !== "call") return;
    const use = n.object ? (n.name.endsWith(".attach") ? "servo" : "") : n.name;
    if (!["pinMode", "digitalWrite", "analogWrite", "digitalRead", "analogRead", "tone", "noTone", "pulseIn", "servo"].includes(use)) return;
    const pin = value(n.args[0]);
    if (pin !== null || use === "pinMode") out.push({ pin, use, line: n.line, mode: use === "pinMode" ? n.args[1]?.name : undefined });
  });
  return out;
}
