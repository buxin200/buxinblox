import { parseArduino } from "./arduino-parser.js";

const normalize = (s) => String(s || "")
  .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, " ")
  .trim();

const PIN_CALLS = new Set(["pinMode", "digitalWrite", "analogWrite", "digitalRead", "analogRead", "pulseIn", "tone", "noTone"]);

function aliases(entry) {
  const result = new Set([normalize(entry.name)]);
  const { group, pin } = entry;
  const label = normalize(group.label);
  result.add(label === normalize(entry.name) ? label : normalize(`${group.label} ${group.pins.length > 1 ? pin.signal : ""}`));

  if (group.light && group.pins.length === 1) {
    const colour = (label.match(/\b(red|yellow|amber|green|blue|white)\b/) || [])[1];
    const base = label.replace(/\s+light$/, "");
    for (const name of new Set([base, colour].filter(Boolean))) {
      for (const alias of [name, `${name} light`, `${name} led`, `${name} lamp`, `${name} pin`,
        `${name} light pin`, `${name} led pin`, `led ${name}`, `light ${name}`, `pin ${name}`]) result.add(alias);
      if (name === "yellow") {
        for (const alias of ["amber", "amber light", "amber led", "amber pin"]) result.add(alias);
      }
    }
  } else {
    const base = [...result][1] || label;
    result.add(`${base} pin`);
    if (group.id.startsWith("motor_")) {
      const side = group.id.slice(6);
      const signal = normalize(pin.signal);
      result.add(normalize(`${side} ${signal}`));
      result.add(normalize(`${side} motor ${signal}`));
      if (signal === "speed") {
        result.add(`${side} motor enable`);
        result.add(`${side} motor pwm`);
        result.add(`${side} speed`);
      }
    }
    if (pin.direction === "input") {
      result.add(base.replace(" line sensor", " sensor"));
      result.add(base.replace(" line sensor", " sensor") + " pin");
    }
  }
  result.delete("");
  return result;
}

// Connect named pins in written code to the matching parts of the 3D robot.
export function codePinMapping(source, entries, board) {
  const forward = new Map();
  const reverse = new Map();
  const changes = [];
  let program;
  try {
    program = parseArduino(source);
  } catch {
    return { forward, reverse, changes };
  }

  const declarations = [];
  const used = new Set();
  const functions = program.functions;
  const calls = [];

  function walk(node) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (node.kind === "decl") {
      for (const v of node.vars) if (!v.array && v.init) declarations.push(v);
    }
    if (node.kind === "call") calls.push(node);
    for (const value of Object.values(node)) {
      if (value && typeof value === "object") walk(value);
    }
  }
  walk(program.globals);
  walk([...functions.values()]);

  const pinParams = new Map();
  for (const call of calls) {
    if ((PIN_CALLS.has(call.name) || (call.object && call.name.endsWith(".attach"))) && call.args[0]?.kind === "id") used.add(call.args[0].name);
  }
  // Follow pins passed into functions such as motor(enable, a, b, speed).
  for (let pass = 0; pass < 4; pass++) {
    for (const f of functions.values()) {
      f.params.forEach((p, i) => {
        if (used.has(p.name)) {
          if (!pinParams.has(f.name)) pinParams.set(f.name, new Set());
          pinParams.get(f.name).add(i);
        }
      });
    }
    for (const call of calls) {
      for (const i of pinParams.get(call.name) || []) {
        if (call.args[i]?.kind === "id") used.add(call.args[i].name);
      }
    }
  }

  const values = new Map();
  const analog = (i) => board === "esp32" ? [36, 39, 34, 35, 32, 33][i] : 14 + i;
  for (let i = 0; i < 20; i++) {
    const a = analog(i);
    if (a !== undefined) values.set("A" + i, a);
  }
  values.set("LED_BUILTIN", board === "esp32" ? 2 : 13);

  function evaluate(node) {
    if (!node) return undefined;
    if (node.kind === "literal" && typeof node.value === "number") return node.value;
    if (node.kind === "id") return values.get(node.name);
    if (node.kind === "cast") return evaluate(node.arg);
    if (node.kind === "unary") {
      const v = evaluate(node.arg);
      if (v === undefined) return undefined;
      if (node.op === "-") return -v;
      if (node.op === "+") return v;
    }
    if (node.kind === "binary") {
      const a = evaluate(node.left), b = evaluate(node.right);
      if (a === undefined || b === undefined) return undefined;
      if (node.op === "+") return a + b;
      if (node.op === "-") return a - b;
      if (node.op === "*") return a * b;
    }
    return undefined;
  }

  const found = new Map();
  const clean = source.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  for (const m of clean.matchAll(/^[ \t]*#\s*define\s+([A-Za-z_]\w*)[ \t]+([^\r\n]+)/gm)) {
    const raw = m[2].replace(/\/\/.*$/, "").trim();
    let value;
    if (/^\(?\s*\d+\s*\)?$/.test(raw)) value = Number(raw.replace(/[()\s]/g, ""));
    else if (values.has(raw)) value = values.get(raw);
    if (value !== undefined) {
      values.set(m[1], value);
      found.set(m[1], value);
    }
  }

  // Global declarations are the usual place for pin definitions.
  const globals = program.globals.flatMap((d) => d.kind === "decl" ? d.vars.filter((v) => !v.array && v.init) : []);
  const local = declarations.filter((d) => !globals.includes(d));
  for (const d of [...globals, ...local]) {
    const value = evaluate(d.init);
    if (globals.includes(d) || !values.has(d.name)) {
      if (value !== undefined && !found.has(d.name)) {
        values.set(d.name, value);
        found.set(d.name, value);
      }
    }
  }

  // #define names disappear during parsing, so check their use in the source text.
  for (const m of clean.matchAll(/^[ \t]*#\s*define\s+([A-Za-z_]\w*)/gm)) {
    const name = m[1];
    const pattern = new RegExp(`\\b(?:pinMode|digitalWrite|analogWrite|digitalRead|analogRead|pulseIn|tone|noTone)\\s*\\(\\s*${name}\\s*[,)]`);
    if (pattern.test(clean)) used.add(name);
    else {
      // A named constant is also a pin definition when it matches a part.
      used.add(name);
    }
  }

  const aliasMap = entries.map((entry) => ({ entry, names: aliases(entry) }));
  const candidates = [];
  for (const [name, value] of found) {
    if (!used.has(name) || !Number.isInteger(value) || value < 0) continue;
    const key = normalize(name);
    let matches = aliasMap.filter((a) => normalize(a.entry.name) === key);
    if (!matches.length) matches = aliasMap.filter((a) => a.names.has(key));
    if (matches.length !== 1) continue;
    const entry = matches[0].entry;
    if (!Number.isInteger(Number(entry.value)) || Number(entry.value) < 0) continue;
    candidates.push({ entry, name, from: value, to: Number(entry.value) });
  }

  const valid = candidates.filter((c) =>
    !candidates.some((o) => o !== c && (
      (o.entry.pin.name === c.entry.pin.name && o.from !== c.from) ||
      (o.from === c.from && o.entry.pin.name !== c.entry.pin.name)
    )));

  for (const c of valid) {
    if (c.from === c.to) continue;
    forward.set(c.from, c.to);
    reverse.set(c.to, c.from);
    changes.push(c);
  }
  return { forward, reverse, changes };
}

export function mapCodePin(mapping, pin) {
  if (mapping.forward.has(pin)) return mapping.forward.get(pin);
  // The part that used this pin now listens to the pin named in the code.
  if (mapping.reverse.has(pin)) return -1;
  return pin;
}
