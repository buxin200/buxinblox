import { HOLE as P, PX, PART_MAP, pinsOf } from "./part-map.js";
import { PARTS, VF } from "./parts.js";
import { holeAt, holeOf } from "./sim.js";
import { foreverProgram, wait } from "../blocks/program.js";

export const VERSION = 3; // The program is saved separately, in the format of the BuxinBlox block editor.
export const empty = () => ({ v: VERSION, parts: [], wires: [], next: 1 });

// The smallest number that no other part of this kind uses.
export function freeNumber(parts, type) {
  const used = new Set(parts.filter((p) => p.type === type).map((p) => p.no));
  let no = 1;
  while (used.has(no)) no++;
  return no;
}
export const part = (id, type, x, y, extra = {}) => ({ id, type, x, y, ...PARTS[type].defaults, ...extra });
export const wire = (a, b, color = "#dd2222") => ({ a, b, color, bend: null });

const H = (c, r) => `H${c}_${r}`;
const at = (c, r) => [208 + c * P, 80 + r * P];
const home = (type) => PART_MAP[type].home;

export const LESSONS = {
  "1. Battery, resistor, LED": () => ({
    ...empty(), next: 4,
    parts: [part(1, "bat", ...home("bat")), part(2, "res", ...at(5, 3)), part(3, "led", ...at(9, 7))],
    wires: [wire("P1.+", H(5, 5)), wire("P1.-", H(10, 4), "#111111")],
    note: "Current goes + → resistor → LED → −. Try Flip on the LED, or other resistor values.",
  }),
  "2. Blink from an ESP32 pin": () => ({
    ...empty(), next: 4,
    parts: [part(1, "esp", ...home("esp"), { usb: true }), part(2, "res", ...at(17, 3)), part(3, "led", ...at(21, 7))],
    wires: [wire("P1.D13", H(17, 5), "#ee8800"), wire("P1.GND", H(22, 4), "#111111")],
    program: foreverProgram([
      { type: "bb_light", fields: { L: "led_3", V: "HIGH" } }, wait(0.5),
      { type: "bb_light", fields: { L: "led_3", V: "LOW" } }, wait(0.5),
    ]),
    note: "USB powers the board. Press Run.",
  }),
  "3. Power ESP32 from battery": () => ({
    ...empty(), next: 3,
    parts: [part(1, "bat", ...home("bat")), part(2, "esp", ...home("esp"))],
    wires: [wire("P1.+", "P2.VIN"), wire("P1.-", "P2.GND", "#111111")],
    note: "6 V goes to VIN (never to 3V3). Do NOT also plug in USB unless the real board is protected.",
  }),
};

// ---- Free space on the table

const BOARD = { x0: 178, y0: 42, x1: 702, y1: 390 };
export function footprint(p) {
  const b = PART_MAP[p.type].body;
  if (b) return { x0: p.x + b[0] * PX, y0: p.y + b[1] * PX, x1: p.x + b[2] * PX, y1: p.y + b[3] * PX };
  const xs = pinsOf(p).map((q) => q.x);
  return { x0: p.x + Math.min(...xs) - 16, y0: p.y - 66, x1: p.x + Math.max(...xs) + 16, y1: p.y + 10 };
}
const hits = (a, b, gap = 14) => a.x0 < b.x1 + gap && a.x1 > b.x0 - gap && a.y0 < b.y1 + gap && a.y1 > b.y0 - gap;
export const isFree = (p, others) => { const f = footprint(p); return !hits(f, BOARD) && !others.some((q) => hits(f, footprint(q))); };

// Puts a part in the first clear place below the breadboard.
export function findSpot(p, others) {
  const f = footprint(p), width = f.x1 - f.x0, dx = p.x - f.x0, dy = p.y - f.y0;
  for (let y = 420; y < 4000; y += 20) {
    for (let x = 180; x + width < 1180; x += 20) {
      const q = { ...p, x: x + dx, y: y + dy };
      if (isFree(q, others)) return [q.x, q.y];
    }
  }
  return [p.x, p.y];
}

// ---- Saved circuits

const oldRailColumn = (c) => (c % 6 === 5 ? c - 1 : c); // The BuxinBlox rails have a gap after every fifth hole.
const oldKey = (key) => key.replace(/^H(\d+)_(0|1|16|17)$/, (_, c, r) => H(oldRailColumn(Number(c)), r));
function oldHole(x, y) {
  const c = Math.round((x - 208) / P), r = Math.round((y - 80) / P);
  if (c < 0 || c > 29 || Math.hypot(208 + c * P - x, 80 + r * P - y) > 2) return null;
  return holeOf(oldKey(H(c, r)));
}

// Changes a circuit from the first lab to the BuxinBlox part sizes. Every electrical connection stays the same.
function upgrade(s) {
  const moved = { bat: [100, 20], esp: [0, 24], nano: [0, 24], uno: [42 - 7.62 * PX, 10] };
  const span = { res: 5, buz: 2, pot: 1 };
  const rowOf = { dht: ["VCC", "DATA", null, "GND"], soil: ["VCC", "GND", "AO"], lcd: ["GND", "VCC", "SDA", "SCL"] };
  const loose = [];
  for (const w of s.wires) { w.a = oldKey(w.a); w.b = oldKey(w.b); }
  // The first lab's DHT11 had an unused fourth pin. Wires that met there now meet at its hole or at each other.
  for (const p of s.parts) {
    if (p.type !== "dht") continue;
    const key = `P${p.id}.NC`, h = oldHole(p.x, p.y);
    const [c, r] = h ? h.key.slice(1).split("_").map(Number) : [];
    const ends = s.wires.filter((w) => w.a === key || w.b === key);
    const meet = (h && holeOf(H(c + 2, r))?.key) || (ends[0] && (ends[0].a === key ? ends[0].b : ends[0].a));
    for (const w of ends) { if (w.a === key) w.a = meet; else w.b = meet; }
    s.wires = s.wires.filter((w) => w.a !== w.b);
  }
  for (const p of s.parts) {
    const shift = moved[p.type];
    if (shift) { p.x += shift[0]; p.y += shift[1]; }
    if (!PART_MAP[p.type].plug && !rowOf[p.type]) { loose.push(p); continue; }
    if (span[p.type]) p.span = span[p.type];
    if (p.type === "sw") p.two = true;
    let h = oldHole(p.x, p.y);
    if (!h) { loose.push(p); continue; }
    const [c, r] = h.key.slice(1).split("_").map(Number);
    const names = rowOf[p.type];
    if (names) {
      // These parts have another pin order or sit on the table now, so wires keep their old connections.
      names.forEach((n, i) => { if (n && holeOf(H(c + i, r))) s.wires.push(wire(`P${p.id}.${n}`, H(c + i, r), n === "VCC" ? "#dd2222" : n === "GND" ? "#111111" : "#1565c0")); });
      [p.x, p.y] = [440, 216]; // On the breadboard, so the part gets a clear place below.
      loose.push(p);
      continue;
    }
    // The four-leg button uses two rows of the same strip.
    if (p.type === "btn" && [3, 4, 10, 11].includes(r)) h = holeOf(H(c, r < 8 ? 5 : 12)) || h;
    p.x = h.x;
    p.y = h.y;
  }
  const placed = [];
  for (const p of loose) {
    if (!isFree(p, placed)) {
      const spot = home(p.type);
      [p.x, p.y] = spot && isFree({ ...p, x: spot[0], y: spot[1] }, placed) ? spot : findSpot(p, placed);
    }
    placed.push(p);
    for (const k of ["pcb", "sch"]) if (s[k]?.pos) delete s[k].pos[p.id];
  }
}

const number = (v, low, high, other) => (Number.isFinite(Number(v)) ? Math.min(high, Math.max(low, Number(v))) : other);
const colour = (v) => {
  const c = String(v || "");
  if (/^#[0-9a-f]{3}$/i.test(c)) return c.replace(/[0-9a-f]/gi, "$&$&");
  return /^#[0-9a-f]{6}$/i.test(c) ? c : "#dd2222";
};
// Blocks from the first lab, which had its own small block system. convert.js changes them to the shared format.
export function oldProgram(list) {
  if (!Array.isArray(list)) return [];
  return list.flatMap((b) => {
    if (b?.t === "mode") return [{ t: "mode", pin: number(b.pin, 0, 99, 13), val: b.val === "INPUT" ? "INPUT" : "OUTPUT" }];
    if (b?.t === "write") return [{ t: "write", pin: number(b.pin, 0, 99, 13), val: b.val === "LOW" ? "LOW" : "HIGH" }];
    if (b?.t === "servo") return [{ t: "servo", pin: number(b.pin, 0, 99, 13), angle: number(b.angle, 0, 180, 90) }];
    if (b?.t === "wait") return [{ t: "wait", ms: number(b.ms, 0, 3600000, 500) }];
    if (b?.t === "repeat") return [{ t: "repeat", n: Math.round(number(b.n, 0, 100000, 3)), body: oldProgram(b.body) }];
    if (b?.t === "forever") return [{ t: "forever", body: oldProgram(b.body) }];
    return [];
  });
}
function cleanLayout(l) {
  if (!l || typeof l !== "object") return undefined;
  const pos = {}, tr = {};
  for (const [k, o] of Object.entries(l.pos || {})) if (/^\d+$/.test(k)) pos[k] = { x: number(o?.x, -1e4, 1e4, 0), y: number(o?.y, -1e4, 1e4, 0), r: Math.round(number(o?.r, 0, 3, 0)) };
  for (const [k, o] of Object.entries(l.tr || {})) {
    if (!/^[\w.|+-]+$/.test(k)) continue;
    tr[k] = { ...(o?.m ? { m: { x: number(o.m.x, -1e4, 1e4, 0), y: number(o.m.y, -1e4, 1e4, 0) } } : {}), ...(o?.layer === "bottom" ? { layer: "bottom" } : {}) };
  }
  return { pos, tr };
}

// Reads a saved circuit, repairs damaged values and upgrades older versions.
export function readState(raw) {
  const data = typeof raw === "string" ? JSON.parse(raw) : JSON.parse(JSON.stringify(raw));
  if (!data || !Array.isArray(data.parts) || !Array.isArray(data.wires)) throw new Error("Not a lab circuit");
  const s = empty(), ids = new Set();
  let boards = 0;
  for (const p of data.parts) {
    const id = Number(p?.id);
    if (!Object.hasOwn(PARTS, p?.type || "") || !Number.isInteger(id) || ids.has(id)) continue;
    if (PARTS[p.type].board && boards++) continue;
    ids.add(id);
    const q = part(id, p.type, number(p.x, -1e4, 1e4, 0), number(p.y, -1e4, 1e4, 0));
    for (const k of ["flip", "usb", "down", "two"]) if (k in p) q[k] = !!p[k];
    if ("ohms" in p) q.ohms = number(p.ohms, 1, 1e7, 220);
    if ("pos" in p) q.pos = number(p.pos, 0, 100, 50);
    if ("span" in p) q.span = Math.round(number(p.span, 1, 10, 4));
    const no = Number(p.no);
    q.no = Number.isInteger(no) && no > 0 && no < 1000 && !s.parts.some((o) => o.type === q.type && o.no === no) ? no : freeNumber(s.parts, q.type);
    if (p.type === "led") q.color = Object.hasOwn(VF, p.color) ? p.color : "red";
    s.parts.push(q);
  }
  for (const w of data.wires) {
    if (typeof w?.a !== "string" || typeof w?.b !== "string" || w.a === w.b) continue;
    s.wires.push({ a: w.a, b: w.b, color: colour(w.color), bend: w.bend ? { x: number(w.bend.x, -1e4, 1e4, 0), y: number(w.bend.y, -1e4, 1e4, 0) } : null });
  }
  for (const k of ["pcb", "sch"]) { const l = cleanLayout(data[k]); if (l) s[k] = l; }
  if (!(data.v >= 2)) upgrade(s);
  // Keep only wires whose two ends exist.
  const keys = new Set(s.parts.flatMap((p) => pinsOf(p).map((q) => `P${p.id}.${q.n}`)));
  s.wires = s.wires.filter((w) => [w.a, w.b].every((k) => keys.has(k) || holeOf(k)));
  s.next = Math.max(0, ...ids) + 1;
  return s;
}

// Moves a dropped part so its legs go into the nearest holes that fit all of them.
export function snap(p) {
  if (!PART_MAP[p.type].plug) return;
  const near = holeAt(p.x, p.y, 12);
  if (!near) return;
  const fits = (h) => pinsOf(p).every((q) => holeAt(h.x + q.x, h.y + q.y));
  let best = fits(near) ? near : null;
  if (!best) {
    const [c, r] = near.key.slice(1).split("_").map(Number);
    let far = 80;
    for (let dc = -5; dc <= 5; dc++) for (let dr = -4; dr <= 4; dr++) {
      const h = holeOf(H(c + dc, r + dr));
      const d = h && Math.hypot(h.x - p.x, h.y - p.y);
      if (h && d < far && fits(h)) { best = h; far = d; }
    }
  }
  p.x = (best || near).x;
  p.y = (best || near).y;
}