import { PARTS } from "./parts.js";
import { HOLE as P, PX, PART_MAP, SAME_PIN, pinLabel, pinsOf } from "./part-map.js";

// Hole positions of the BuxinBlox half-size breadboard: 30 rows of ten holes and four rails of 25 holes.
const RAILS = { 0: ["top+", -24.2], 1: ["top-", -21.2], 16: ["bottom+", 21.2], 17: ["bottom-", 24.2] };
const ROWS = { 3: "j", 4: "i", 5: "h", 6: "g", 7: "f", 10: "e", 11: "d", 12: "c", 13: "b", 14: "a" };

function makeHoles() {
  const out = [];
  Object.entries(RAILS).forEach(([r, [name, z]], rail) => {
    for (let i = 0; i < 25; i++) {
      const c = i + Math.floor(i / 5);
      const side = name.startsWith("top") ? "Top" : "Bottom";
      out.push({
        key: `H${c}_${r}`, x: 440 + (c - 14) * P, y: 216 + z * PX, node: `r${rail}`,
        name: `${side} ${name.at(-1) === "+" ? "+" : "−"} rail, hole ${i + 1}`, model: `${name} ${i + 1}`,
      });
    }
  });
  for (let c = 0; c < 30; c++) {
    for (const [r, letter] of Object.entries(ROWS)) {
      out.push({
        key: `H${c}_${r}`, x: 208 + c * P, y: 80 + r * P, node: `c${c}${r < 8 ? "t" : "b"}`,
        name: `Breadboard ${letter}${c + 1}`, model: `${letter}${c + 1}`,
      });
    }
  }
  return out;
}

const HOLES = makeHoles();
const byKey = new Map(HOLES.map((h) => [h.key, h]));
export const holes = () => HOLES;
export const holeOf = (key) => byKey.get(key) || null;
export function holeAt(x, y, reach = 2) {
  let best = null;
  for (const h of HOLES) {
    const d = Math.hypot(h.x - x, h.y - y);
    if (d < reach && (!best || d < best.d)) best = { h, d };
  }
  return best?.h || null;
}

// True when every leg stands in a hole.
export const seated = (p) => !!PART_MAP[p.type].plug && pinsOf(p).every((q) => holeAt(p.x + q.x, p.y + q.y));

// A readable name such as "Resistor 2". Each part keeps its number while the circuit changes.
export const partName = (state, p) => PARTS[p.type].label + (p.no > 1 ? ` ${p.no}` : "");

// Every place where a wire can be connected: part pins first, then breadboard holes.
export function terminals(state) {
  const out = [];
  for (const p of state.parts) {
    const alias = SAME_PIN[p.type] || {};
    for (const q of pinsOf(p)) {
      const x = p.x + q.x, y = p.y + q.y;
      const h = PART_MAP[p.type].plug ? holeAt(x, y) : null;
      out.push({
        key: `P${p.id}.${q.n}`, x, y, part: p, pin: q.n, hole: h,
        name: `${partName(state, p)} ${pinLabel(p.type, q.n).replace(/^-$/, "−")}${h ? ` in ${h.name.replace("Breadboard ", "").toLowerCase()}` : ""}`,
        node: h ? h.node : `P${p.id}.${alias[q.n] || q.n}`,
      });
    }
  }
  return out.concat(HOLES);
}

// Groups everything that wires and breadboard strips join together.
export function joined(state, list = terminals(state)) {
  const up = {};
  const find = (n) => (up[n] && up[n] !== n ? (up[n] = find(up[n])) : n);
  const node = Object.fromEntries(list.map((t) => [t.key, t.node]));
  for (const w of state.wires) if (node[w.a] && node[w.b]) up[find(node[w.a])] = find(node[w.b]);
  return { node, net: (key) => find(node[key]) };
}

function linear(els) {
  const id = {};
  let N = 0;
  for (const e of els) for (const n of [e.a, e.b]) if (n != null && !(n in id)) id[n] = N++;
  const M = Array.from({ length: N }, (_, i) => { const r = new Float64Array(N + 1); r[i] = 1e-9; return r; });
  for (const e of els) {
    if (e.off) continue;
    const a = id[e.a], b = e.b == null ? null : id[e.b], j = e.j || 0;
    M[a][a] += e.g;
    M[a][N] += j;
    if (b != null) { M[b][b] += e.g; M[a][b] -= e.g; M[b][a] -= e.g; M[b][N] -= j; }
  }
  for (let c = 0; c < N; c++) {
    let m = c;
    for (let r = c + 1; r < N; r++) if (Math.abs(M[r][c]) > Math.abs(M[m][c])) m = r;
    [M[c], M[m]] = [M[m], M[c]];
    for (let r = 0; r < N; r++) {
      if (r === c || !M[r][c]) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= N; k++) M[r][k] -= f * M[c][k];
    }
  }
  return (n) => (n in id ? M[id[n]][N] / M[id[n]][id[n]] : 0);
}

// Finds which diodes and switches conduct, one change at a time.
function dc(els) {
  for (const e of els) {
    if (e.vf) { e.off = true; e.j = e.g * e.vf; }
    else if (e.ctl) { e.off = true; e.j = 0; }
  }
  let v;
  for (let k = 0; k < 80; k++) {
    v = linear(els);
    let changed = false;
    for (const e of els) {
      if (!e.vf) continue;
      const d = v(e.a) - v(e.b), off = e.off ? d <= e.vf : d < e.vf;
      if (off !== e.off) { e.off = off; changed = true; break; }
    }
    if (!changed) for (const e of els) if (e.ctl && e.ctl(v, e)) changed = true;
    if (!changed) break;
  }
  for (const e of els) e.i = e.off ? 0 : e.g * (v(e.a) - (e.b == null ? 0 : v(e.b))) - (e.j || 0);
  return v;
}

// Solves the circuit for a pin that switches quickly (PWM) by averaging its HIGH and LOW parts.
function solveAverage(els) {
  const outputs = els.filter((e) => e.duty !== undefined);
  const levels = [...new Set([0, 255, ...outputs.map((e) => e.duty)])].sort((a, b) => a - b);
  if (levels.length === 2) {
    for (const e of outputs) e.j = e.duty ? e.high : 0;
    const v = dc(els);
    for (const e of els) e.peak = Math.abs(e.i);
    return v;
  }
  const parts = levels.slice(1).map((to, i) => {
    for (const e of outputs) e.j = e.duty > levels[i] ? e.high : 0;
    const v = dc(els);
    return { w: (to - levels[i]) / 255, v, i: els.map((e) => e.i), off: els.map((e) => e.off) };
  });
  const longest = parts.reduce((a, b) => (b.w > a.w ? b : a));
  els.forEach((e, k) => {
    e.i = parts.reduce((s, q) => s + q.w * q.i[k], 0);
    e.peak = Math.max(...parts.map((q) => Math.abs(q.i[k])));
    e.off = longest.off[k];
  });
  return (n) => parts.reduce((s, q) => s + q.w * q.v(n), 0);
}

// pins: number -> { mode: 0 INPUT, 1 OUTPUT, 2 INPUT_PULLUP; value: 0 to 255; servo: angle }.
// reading(part) gives the values that the student chose for a sensor.
export function simulate(state, pins = {}, reading = () => ({})) {
  const T = terminals(state);
  const { node, net } = joined(state, T);
  const els = [], msg = [];
  for (const p of state.parts) PARTS[p.type].stamp(p, (n) => node[`P${p.id}.${n}`], (e) => els.push({ ...e, part: p }), reading);
  for (const w of state.wires) if (w.a in node && w.b in node) els.push({ a: node[w.a], b: node[w.b], g: 100, wire: w });

  const mcu = state.parts.find((p) => PARTS[p.type].board);
  const B = mcu && PARTS[mcu.type].board, name = mcu && PARTS[mcu.type].label;
  const n = (x) => node[`P${mcu.id}.${x}`];
  let powered = false, v;
  if (mcu) {
    els.push({ a: n("VIN"), b: n("GND"), g: 0.01 });
    v = dc(els);
    const ext = v(n("VIN")) - v(n("GND"));
    const d5 = B.direct ? v(n(B.direct)) - v(n("GND")) : 0, fed = d5 >= 4.5 && d5 <= 5.5;
    powered = !!mcu.usb || fed || (ext >= B.min && ext <= 12);
    if (ext > 12) msg.push("Too much voltage on VIN.");
    if (ext < -0.5) msg.push("VIN and GND are reversed!");
    if (!mcu.usb && ext >= B.min && ext < B.rec) msg.push(`VIN is ${ext.toFixed(1)} V: below the recommended ${B.rec} V, so a real ${name} may be unreliable.`);
    if (mcu.usb && ext > 1) msg.push("Warning: do not connect USB and battery together unless your board is protected.");
    if (powered) {
      const source = (pin, volt, r) => els.push({ a: n(pin), b: n("GND"), g: 1 / r, j: volt / r, src: pin });
      for (const k in B.rails) if (!(fed && k === B.direct)) source(k, B.rails[k], 1);
      if (mcu.usb && B.usbPin) source(B.usbPin, 4.7, 0.5);
      for (const k in B.gpio) {
        const pin = pins[B.gpio[k]];
        if (!pin || B.gpio[k] >= 34) continue;
        if (pin.mode === 1) {
          source(k, 0, 30);
          Object.assign(els.at(-1), { duty: pin.value || 0, high: B.high / 30 });
        } else if (pin.mode === 2 || (pin.value && B.high === 5)) source(k, B.high, 35000); // The pull-up resistor inside the chip.
      }
    }
  }
  v = solveAverage(els);

  if (mcu) {
    for (const t of T) {
      if (t.part !== mcu || /VIN|GND/.test(t.pin)) continue;
      const d = v(t.node) - v(n("GND")), max = t.pin === "3V3" ? 3.6 : B.vmax;
      if (d > max || d < -0.3) {
        msg.push(`Too much or wrong voltage on ${pinLabel(mcu.type, t.pin)}: ${d.toFixed(1)} V (max ${max} V).`);
        break;
      }
    }
  }
  for (const e of els) {
    if (/^bat/.test(e.part?.type) && Math.abs(e.i) > 1) msg.push("SHORT CIRCUIT: battery + and − are joined with almost no resistance.");
    if (e.src && e.peak > (e.src in B.gpio ? 0.04 : 0.5)) msg.push(`Short or overload on ${name} ${pinLabel(mcu.type, e.src)}.`);
    if (e.vf && /^(led|rgb)$/.test(e.part.type)) {
      if (e.peak > 0.03) msg.push("LED current too high: add a resistor (220 Ω or more) in series.");
      else if (v(e.a) - v(e.b) < -1) msg.push("LED is reversed: turn its long leg (+) towards battery +. Use Flip.");
      else if (e.i < 1e-4) msg.push("LED off: open circuit, not enough voltage, or the pin is LOW.");
    }
  }
  if (mcu && !powered) msg.push(`${name} is not powered (use USB, or ${B.rec}–12 V on VIN and GND).`);
  for (const e of els) if (e.part?.type === "buz" && v(e.a) - v(e.b) < -1) msg.push("Buzzer is reversed: connect + towards battery or pin.");

  // A servo turns when it has power, shares GND with the board and its signal wire reaches the pin in use.
  const servo = {};
  for (const p of state.parts) {
    if (p.type !== "servo" || !powered) continue;
    const at = (x) => `P${p.id}.${x}`;
    const pin = Object.keys(B.gpio).find((k) => pins[B.gpio[k]]?.servo !== undefined && net(`P${mcu.id}.${k}`) === net(at("SIG")));
    if (!pin) continue;
    if (v(node[at("VCC")]) - v(node[at("GND")]) < 4) msg.push("Servo needs about 5 V between VCC and GND.");
    else if (net(at("GND")) !== net(`P${mcu.id}.GND`)) msg.push("Join the servo GND to the board GND.");
    else servo[p.id] = pins[B.gpio[pin]].servo;
  }
  return { els, v, powered, node, net, T, mcu, servo, msg: [...new Set(msg)] };
}