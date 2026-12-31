// Chooses real breadboard holes for a connection list.
// Half-size board: rows 1 to 30. Holes a-e of a row are joined, and holes f-j are joined.
export const ROWS = 30;
const LOWER = "abcde";
const SHIFTER = { low: ["LV1", "LV2", "LV", "GND", "LV3", "LV4"], high: ["HV1", "HV2", "HV", "GND2", "HV3", "HV4"] };

export const stripOf = (hole) => `${LOWER.includes(hole[0]) ? "L" : "U"}${hole.slice(1)}`;

// Horizontal position in hole widths, measured from the centre as on the 3D model.
export const rowX = (row) => row - 1 - 14.5;
export const railX = (slot) => slot - 1 + Math.floor((slot - 1) / 5) - 14;

export function breadboardPlan(list) {
  const wires = list.filter((c) => c.kind !== "note");
  const uses = wires.some((c) => c.from.onBoard || c.to.onBoard || c.from.rail || c.to.rail);
  if (!uses) return null;

  // Parts that plug into the breadboard, kept together by circuit.
  const groups = new Map();
  for (const c of list) {
    for (const e of [c.from, c.to]) {
      if (!e.onBoard) continue;
      if (!groups.has(e.group)) groups.set(e.group, new Map());
      const g = groups.get(e.group);
      if (!g.has(e.id)) g.set(e.id, { id: e.id, name: e.name, part: e.part, ohms: e.ohms, group: e.group, pins: {} });
      if (e.hole) g.get(e.id).pins[e.pin] = e.hole;
    }
  }

  const parts = [];
  let row = 1;
  let bb = 1;
  // A circuit with fixed holes starts in row 1, so it is placed first.
  const fixed = (g) => [...g.values()].some((p) => Object.keys(p.pins).length);
  for (const g of [...groups.values()].sort((a, b) => fixed(b) - fixed(a))) {
    const items = [...g.values()];
    const of = (part) => items.filter((p) => p.part === part);
    const resistors = of("resistor");
    const size = of("shifter").length ? 6 : of("button").length ? 3
      : 1 + 4 * resistors.length + (of("npn").length || of("led").length ? 1 : 0);
    if (row + size - 1 > ROWS) { bb++; row = 1; }
    const n = row;
    resistors.forEach((r, i) => {
      const col = i % 2 ? "d" : "c";
      r.pins["lead 1"] ||= `${col}${n + 4 * i}`;
      r.pins["lead 2"] ||= `${col}${n + 4 * i + 4}`;
    });
    for (const p of of("led")) {
      p.pins["Long leg (+)"] ||= `e${n + 4}`;
      p.pins["Short leg (−)"] ||= `e${n + 5}`;
    }
    for (const p of of("npn")) Object.assign(p.pins, { Emitter: `e${n + 3}`, Base: `e${n + 4}`, Collector: `e${n + 5}` });
    for (const p of of("button")) Object.assign(p.pins, { A1: `e${n}`, A2: `f${n}`, B2: `e${n + 2}`, B1: `f${n + 2}` });
    for (const p of of("shifter")) {
      SHIFTER.low.forEach((name, i) => { p.pins[name] = `d${n + i}`; });
      SHIFTER.high.forEach((name, i) => { p.pins[name] = `f${n + i}`; });
    }
    for (const p of items) { p.bb = bb; parts.push(p); }
    row = n + size + 1;
  }

  const partOf = (id) => parts.find((p) => p.id === id);
  const taken = new Map();
  const claim = (board, hole, what) => {
    const key = `${board}:${hole}`;
    const clash = taken.has(key);
    if (!clash) taken.set(key, what);
    return !clash;
  };
  for (const p of parts) for (const [pin, hole] of Object.entries(p.pins)) claim(p.bb, hole, `${p.name} ${pin}`);

  const freeHole = (board, hole, want) => {
    if (want && claim(board, want, "wire")) return want;
    const cols = LOWER.includes(hole[0]) ? "abdce" : "jihgf";
    for (const col of cols) if (claim(board, col + hole.slice(1), "wire")) return col + hole.slice(1);
    return null;
  };
  // Top and bottom rails each have 25 positions. One position serves one wire.
  const railUsed = new Map();
  const exits = new Map(); // Rows whose wires leave the breadboard, so rail wires can keep clear.
  const freeRail = (board, rail, x, clear = false) => {
    const side = `${board}:${rail.replace(/[+-]/, "")}`;
    if (!railUsed.has(side)) railUsed.set(side, new Set());
    const used = railUsed.get(side);
    const rows = exits.get(side) || new Set();
    let best = null;
    for (let i = 1; i <= 25; i++) {
      if (used.has(i) || (clear && [...rows].some((r) => Math.abs(rowX(r) - railX(i)) < 0.6))) continue;
      const d = Math.abs(railX(i) - x);
      if (!best || d < best.d - 1e-6) best = { i, d };
    }
    if (!best) return clear ? freeRail(board, rail, x) : `${rail} 25`;
    used.add(best.i);
    return `${rail} ${best.i}`;
  };

  const jumpers = [];
  const text = new Map();
  const problems = [];
  const hole = (e) => {
    const p = e.onBoard && partOf(e.id);
    return p ? { bb: p.bb, hole: p.pins[e.pin] } : null;
  };
  const short = (h) => /^(top|bottom)/.test(h) ? `${h.split(" ")[0].replace("-", " −").replace("+", " +")} rail` : h;
  const outside = [];

  for (const c of wires) {
    const a = hole(c.from), b = hole(c.to);
    if (a && b) {
      if (a.bb === b.bb && stripOf(a.hole) === stripOf(b.hole)) {
        text.set(c.id, `Same row (${a.hole} and ${b.hole}): no wire needed`);
        continue;
      }
      const h1 = freeHole(a.bb, a.hole), h2 = freeHole(b.bb, b.hole);
      if (!h1 || !h2) { problems.push(c.id); continue; }
      jumpers.push({ id: c.id, c, bb: a.bb, from: h1, to: h2, bbTo: b.bb });
      text.set(c.id, `${h1} → ${h2}`);
    } else if (a || b) {
      const pin = a || b;
      const other = a ? c.to : c.from;
      const h = freeHole(pin.bb, pin.hole, (a ? c.from : c.to).jumper);
      if (!h) { problems.push(c.id); continue; }
      if (other.rail) {
        const r = freeRail(other.bb, other.rail, rowX(Number(h.slice(1))) + 0.1);
        jumpers.push({ id: c.id, c, bb: pin.bb, from: h, to: r, bbTo: other.bb });
        text.set(c.id, `${short(r)} → ${h}`);
      } else {
        jumpers.push({ id: c.id, c, bb: pin.bb, from: h, out: other });
        const side = `${pin.bb}:${LOWER.includes(h[0]) ? "bottom" : "top"}`;
        if (!exits.has(side)) exits.set(side, new Set());
        exits.get(side).add(Number(h.slice(1)));
        text.set(c.id, a ? `${h} → ${other.name} ${other.pin}` : `${other.name} ${other.pin} → ${h}`);
      }
    } else if (c.from.rail || c.to.rail) outside.push(c);
  }

  // Wires that only use a rail take the free positions from left to right.
  let x = -15;
  for (const c of outside) {
    if (c.from.rail && c.to.rail) {
      const r1 = freeRail(c.from.bb, c.from.rail, 15), r2 = freeRail(c.to.bb, c.to.rail, 15);
      jumpers.push({ id: c.id, c, bb: c.from.bb, from: r1, to: r2, bbTo: c.to.bb });
      text.set(c.id, `${c.from.name} ${short(r1)} → ${c.to.name} ${short(r2)}`);
      continue;
    }
    const rail = c.from.rail ? c.from : c.to;
    const other = c.from.rail ? c.to : c.from;
    const r = freeRail(rail.bb, rail.rail, x, true);
    x = Math.min(14, railX(Number(r.split(" ")[1])) + 1);
    jumpers.push({ id: c.id, c, bb: rail.bb, from: r, out: other });
    text.set(c.id, c.from.rail ? `${short(r)} → ${other.name} ${other.pin}` : `${other.name} ${other.pin} → ${short(r)}`);
  }

  return { boards: bb, parts, jumpers, text, problems, boardOf: (id) => partOf(id)?.bb || 1 };
}
