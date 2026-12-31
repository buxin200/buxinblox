// Works out where every part and wire goes. The 2D diagram and the 3D view both use this.
import { BOARD_LAYOUT, boardPinSpot } from "../core/board-pins.js";
import { isWire, needsCheck } from "../core/connections.js";
import { netsOf } from "../core/wiring-checks.js";

const G = 28;                                  // Row height. Part rows sit half a row below board rows.
const row = (k) => G / 2 + G * k;
const FAR = new Set(["supply", "battery", "motor", "load", "load-supply"]);
const HELPER = new Set(["resistor", "npn", "shifter"]);
const CHAR = 6.7;
const LANE = 11;

const endKey = (e) => `${e.id}|${e.pin}`;
export const RAIL_NAME = { "GND": "GND rail", "5V": "5 V rail", "3V3": "3.3 V rail" };
const shortEnd = (e) => (e.rail ? `${e.bb > 1 ? `Breadboard ${e.bb} ` : ""}${RAIL_NAME[e.supply]}` : `${e.name} ${e.pin}`.trim());
export const shortLabel = (c) => `${shortEnd(c.from)} → ${shortEnd(c.to)}`;

// Positions for wires that go round the board. They stay clear of part rows.
function* freeLines(start, dir) {
  let y = start;
  for (;;) {
    const m = ((y % G) + G) % G;
    if (Math.abs(m - G / 2) >= 6) { yield y; y += dir * 8; } else y += dir;
  }
}

// Orders vertical lanes so that wires cross as little as possible.
function orderLanes(nets) {
  const span = (n) => {
    const ys = [...n.left, ...n.right];
    return [Math.min(...ys), Math.max(...ys)];
  };
  const inside = ([a, b], y) => y > a + 0.5 && y < b - 0.5;
  // Crossings when a is to the left of b.
  const cost = (a, b) => {
    if (a.electric && a.electric === b.electric) return 0;
    const sa = span(a), sb = span(b);
    return b.left.filter((y) => inside(sa, y)).length + a.right.filter((y) => inside(sb, y)).length;
  };
  const m = nets.map((a) => nets.map((b) => (a === b ? 0 : cost(a, b))));
  let order = nets.map((_, i) => i).sort((i, j) => span(nets[i])[0] - span(nets[j])[0]);
  for (let pass = 0; pass < 12; pass++) {
    let changed = false;
    for (let i = 0; i < order.length; i++) {
      const item = order[i];
      const rest = order.filter((x) => x !== item);
      let sum = rest.reduce((n, x) => n + m[item][x], 0);
      let best = { sum, at: 0 }, now = null;
      for (let at = 0; at <= rest.length; at++) {
        if (at === i) now = sum;
        if (sum < best.sum) best = { sum, at };
        if (at < rest.length) sum += m[rest[at]][item] - m[item][rest[at]];
      }
      if (best.sum < now) {
        rest.splice(best.at, 0, item);
        order = rest;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return order.map((i) => nets[i]);
}

export function layoutWiring(board, list) {
  const spec = BOARD_LAYOUT[board] || BOARD_LAYOUT.uno;
  const wires = list.filter(isWire);
  const electric = netsOf(list);
  const netId = new Map(electric.all.map((n, i) => [n, i + 1]));
  const netOf = (c) => netId.get(electric.of(c.from));

  // Group parts by circuit.
  const parts = new Map();
  const groups = new Map();
  const far = [];
  for (const c of list) {
    for (const e of [c.from, c.to]) {
      if (!e?.id || e.id === "board" || e.id === "none" || e.rail) continue;
      if (!parts.has(e.id)) {
        const p = { id: e.id, name: e.name, part: e.part, purpose: e.purpose || "", ohms: e.ohms, pins: [], unused: [], check: needsCheck(e.part) };
        parts.set(e.id, p);
        if (FAR.has(e.part)) far.push(p);
        else {
          const g = e.group || e.id;
          if (!groups.has(g)) groups.set(g, []);
          groups.get(g).push(p);
        }
      }
      const p = parts.get(e.id);
      if (!isWire(c)) p.unused.push({ pin: e.pin, reason: c.to.name });
      else if (!p.pins.includes(e.pin)) p.pins.push(e.pin);
    }
  }

  const kind = (e) => parts.get(e.id)?.part;
  const internal = (c) => c.from.id !== "board" && !c.from.rail && !c.to.rail
    && !FAR.has(kind(c.from)) && !FAR.has(kind(c.to)) && (HELPER.has(kind(c.from)) || HELPER.has(kind(c.to)));
  const feeds = wires.filter((c) => c.from.id === "board" && c.from.supply);
  const feedRow = new Map(feeds.map((c, i) => [c.id, i + 1]));

  // Columns: resistors and shifters, then transistors, then the main parts.
  const all = [...parts.values()];
  const hasR = all.some((p) => p.part === "resistor" || p.part === "shifter");
  const hasQ = all.some((p) => p.part === "npn");
  const boxes = [];
  const pinAt = new Map();
  const setPin = (p, pin, col, side, r) => pinAt.set(`${p.id}|${pin}`, { col, side, row: r });
  const box = (p, col, top, rows, small = false) => {
    const b = { ...p, col, top, rows, small };
    boxes.push(b);
    return b;
  };

  let k = feeds.length + 2;
  for (const g of groups.values()) {
    const main = g.find((p) => !HELPER.has(p.part));
    const rs = g.filter((p) => p.part === "resistor");
    const q = g.find((p) => p.part === "npn");
    const sh = g.find((p) => p.part === "shifter");
    const top = k;
    const leftPins = [], rightPins = [];
    for (const pin of main?.pins || []) {
      const mine = wires.filter((c) => endKey(c.from) === `${main.id}|${pin}` || endKey(c.to) === `${main.id}|${pin}`);
      const left = mine.some((c) => (c.from.id === "board" && !c.from.supply) || internal(c) || c.missing && c.from.id === "board" && !c.from.supply);
      (left ? leftPins : rightPins).push(pin);
    }
    if (main?.part === "l298n") rightPins.sort((a, b) => /OUT/.test(b) - /OUT/.test(a) || a.localeCompare(b));
    leftPins.forEach((pin, i) => setPin(main, pin, 2, "left", top + 1 + i));
    rightPins.forEach((pin, i) => setPin(main, pin, 2, "right", top + 1 + i));
    let bottom = top + Math.max(leftPins.length, rightPins.length) + (main?.unused.length || 0);
    if (main) box(main, 2, top, Math.max(leftPins.length, rightPins.length) + main.unused.length).unusedFrom = top + 1 + Math.max(leftPins.length, rightPins.length);

    if (q) {
      setPin(q, "Collector", 1, "right", top + 1);
      setPin(q, "Base", 1, "left", top + 2);
      setPin(q, "Emitter", 1, "right", top + 3);
      box(q, 1, top, 3);
      setPin(rs[0], "lead 1", 0, "left", top + 2);
      setPin(rs[0], "lead 2", 0, "right", top + 2);
      box(rs[0], 0, top + 2, 0, true);
      bottom = Math.max(bottom, top + 3);
    } else if (sh) {
      const lines = sh.pins.filter((p) => /\d$/.test(p));
      const partSide = lines.filter((pin) => wires.some((c) => internal(c) && [endKey(c.from)].includes(`${sh.id}|${pin}`)));
      partSide.forEach((pin) => {
        const c = wires.find((w) => endKey(w.from) === `${sh.id}|${pin}`);
        const r = pinAt.get(endKey(c.to)).row;
        setPin(sh, pin, 0, "right", r);
        const other = `${pin.startsWith("H") ? "LV" : "HV"}${pin.slice(2)}`;
        setPin(sh, other, 0, "left", r);
      });
      ["LV", "HV", "GND"].forEach((pin, i) => setPin(sh, pin, 0, "right", bottom + 1 + i));
      box(sh, 0, top, bottom + 3 - top);
      bottom += 3;
    } else if (rs.length === 2) {
      const out = wires.find((c) => endKey(c.to) === `${rs[0].id}|lead 1`);
      const r = pinAt.get(endKey(out.from)).row;
      setPin(rs[0], "lead 1", 0, "right", r);
      setPin(rs[0], "lead 2", 0, "left", r);
      box(rs[0], 0, r, 0, true);
      bottom += 1;
      setPin(rs[1], "lead 1", 0, "left", bottom);
      setPin(rs[1], "lead 2", 0, "right", bottom);
      box(rs[1], 0, bottom, 0, true);
    } else if (rs.length === 1) {
      setPin(rs[0], "lead 1", 0, "left", top + 1);
      setPin(rs[0], "lead 2", 0, "right", top + 1);
      box(rs[0], 0, top + 1, 0, true);
    }
    k = bottom + 2;
  }
  const bandsBottom = row(k - 1);

  // Separate supplies, motors and loads stand in the last column, near what they serve.
  for (const p of far) {
    const ys = wires.flatMap((c) => c.from.id === p.id ? [c.to] : c.to.id === p.id ? [c.from] : [])
      .map((e) => pinAt.get(endKey(e))?.row).filter((r) => r !== undefined);
    p.want = ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 1e6;
  }
  far.sort((a, b) => a.want - b.want);
  let f = feeds.length + 2;
  for (const p of far) {
    p.pins.forEach((pin, i) => pinAt.set(`${p.id}|${pin}`, { col: 3, side: "left", row: f + 1 + i, far: true }));
    box(p, 3, f, p.pins.length).far = true;
    f += p.pins.length + 2;
  }
  // Far rows use the board grid, so their wires never run along a part wire.
  const yOf = (p) => (p.far ? G * (p.row + 1) : row(p.row));

  // Board position, with room for wires that go round it.
  const used = new Map();
  for (const c of wires) {
    if (c.from.id !== "board") continue;
    const spot = boardPinSpot(board, c.from);
    c._spot = spot ? `${spot.side}${spot.index}` : "right-none";
    if (spot) used.set(c._spot, spot);
  }
  const rowsCount = Math.max(spec.left.length, spec.right.length);
  const leftUsed = [...used.values()].filter((s) => s.side === "left").sort((a, b) => a.index - b.index);
  const overTop = spec.bottom.length ? [] : leftUsed.filter((s) => s.index < spec.left.length / 2);
  const under = leftUsed.filter((s) => !overTop.includes(s));
  const bottomUsed = [...used.values()].filter((s) => s.side === "bottom").sort((a, b) => b.index - a.index);
  const boardY = G * Math.max(1, Math.ceil((overTop.length * 11 + 16) / G));
  const boardW = spec.bottom.length ? 226 : 190;
  const boardX = 26 + Math.max(overTop.length, under.length) * 9 + 8;
  const boardH = G * (rowsCount + 1) + (spec.bottom.length ? 36 : 14);
  const boardPins = [];
  const spotXY = (side, i) => side === "left" ? [boardX, boardY + G * (i + 1)]
    : side === "right" ? [boardX + boardW, boardY + G * (i + 1)]
      : [boardX + 28 + i * ((boardW - 56) / Math.max(1, spec.bottom.length - 1)), boardY + boardH];
  for (const side of ["left", "right", "bottom"]) {
    spec[side].forEach((name, i) => {
      const [x, y] = spotXY(side, i);
      boardPins.push({ key: `board|${side}${i}`, name, side, x, y, used: used.has(`${side}${i}`) });
    });
  }
  const exits = new Map();
  const goDown = freeLines(boardY + boardH + 14, 1);
  const goUp = freeLines(boardY - 10, -1);
  for (const s of bottomUsed) {
    const [x, y] = spotXY("bottom", s.index);
    const line = goDown.next().value;
    exits.set(`bottom${s.index}`, { points: [[x, y], [x, line]], y: line });
  }
  const around = (items, lines) => items.forEach((s, i) => {
    const [x, y] = spotXY("left", s.index);
    const lane = boardX - 12 - i * 9;
    const line = lines.next().value;
    exits.set(`left${s.index}`, { points: [[x, y], [lane, y], [lane, line]], y: line });
  });
  around([...under].reverse(), goDown);
  around(overTop, goUp);
  for (const s of used.values()) {
    if (s.side !== "right") continue;
    const [x, y] = spotXY("right", s.index);
    exits.set(`right${s.index}`, { points: [[x, y]], y });
  }
  const lowest = Math.max(boardY + boardH + 20, ...[...exits.values()].map((e) => e.y + 14));

  // Left channel: board pins to parts.
  const leftNets = new Map();
  for (const c of wires.filter((w) => w.from.id === "board")) {
    if (!exits.has(c._spot)) exits.set(c._spot, { points: [[boardX + boardW, boardY + boardH - 8]], y: boardY + boardH - 8, missing: true });
    const key = c._spot === "right-none" ? `none-${c.id}` : c._spot;
    if (!leftNets.has(key)) leftNets.set(key, { left: [exits.get(c._spot).y], right: [], electric: netOf(c) });
    leftNets.get(key).right.push(feedRow.has(c.id) ? row(feedRow.get(c.id)) : yOf(pinAt.get(endKey(c.to))));
    c._left = leftNets.get(key);
  }
  const leftOrder = orderLanes([...leftNets.values()]);
  const leftX0 = boardX + boardW + 18;
  leftOrder.forEach((n, i) => { n.x = leftX0 + i * LANE; });
  const leftEnd = leftX0 + Math.max(0, leftOrder.length - 1) * LANE;

  // Column positions from the text they must hold.
  const wide = (items) => Math.max(0, ...items.map((t) => t.length)) * CHAR;
  const signals = wires.filter((c) => c.from.id === "board" && !feedRow.has(c.id));
  const inner = wires.filter(internal);
  const labelL = wide(signals.map(shortLabel)) + 16;
  const gap = Math.max(40, wide(inner.flatMap((c) => [`${shortEnd(c.from)} →`, shortEnd(c.to)])) + 18);
  const xs = [], ws = [104, 122, 0, 0];
  if (all.some((p) => p.part === "shifter")) ws[0] = 122;
  ws[2] = Math.max(196, ...boxes.filter((b) => b.col === 2).map((b) => Math.max(b.name.length * 8 + 24,
    ...b.unused.map((u) => (u.pin.length + u.reason.length + 2) * 5.6 + 20),
    (Math.max(0, ...b.pins.filter((p) => pinAt.get(`${b.id}|${p}`).side === "left").map((p) => p.length))
      + Math.max(0, ...b.pins.filter((p) => pinAt.get(`${b.id}|${p}`).side === "right").map((p) => p.length))) * CHAR + 54)));
  ws[3] = Math.max(150, ...far.map((p) => Math.max(p.name.length * 8, p.purpose.length * 5.7) + 24));
  const two = groupsWithDivider(groups);
  xs[0] = leftEnd + 14 + Math.max(labelL, two ? wide(inner.map(shortLabel)) + 12 : 0) + (two ? 22 : 0);
  xs[1] = hasR ? xs[0] + ws[0] + (hasQ ? gap : 0) : xs[0];
  xs[2] = hasQ ? xs[1] + ws[1] + gap : hasR ? xs[0] + ws[0] + gap : xs[0];

  const place = (e) => {
    const p = pinAt.get(endKey(e));
    if (!p) return null;
    return { x: p.side === "left" ? xs[p.col] : xs[p.col] + ws[p.col], y: yOf(p), ...p };
  };

  // Right channel: rails, supplies, motors and loads.
  const rightWires = wires.filter((c) => !internal(c) && (c.from.id !== "board" || feedRow.has(c.id)));
  const parent = new Map();
  const find = (a) => { if (!parent.has(a)) parent.set(a, a); while (parent.get(a) !== a) a = parent.get(a); return a; };
  const nodeOf = (e) => (e.id === "board" ? `board|${e.supply}|${e.slot}` : endKey(e));
  for (const c of rightWires) if (!c.from.rail && !c.to.rail) parent.set(find(nodeOf(c.from)), find(nodeOf(c.to)));
  const rightNets = new Map();
  for (const c of rightWires) {
    const railEnd = c.from.rail ? c.from : c.to.rail ? c.to : null;
    const key = railEnd ? `rail|${railEnd.supply}` : find(nodeOf(c.from));
    if (!rightNets.has(key)) rightNets.set(key, { key, left: [], right: [], rail: railEnd, electric: netOf(c), type: c.type, colour: c.colour });
    const n = rightNets.get(key);
    c._right = n;
    if (feedRow.has(c.id)) n.left.push(row(feedRow.get(c.id)));
    for (const e of [c.from, c.to]) {
      const p = pinAt.get(endKey(e));
      if (p) n[p.far ? "right" : "left"].push(yOf(p));
    }
  }
  const rightOrder = orderLanes([...rightNets.values()]);
  const labelR = wide(rightWires.filter((c) => !feedRow.has(c.id) && [c.from, c.to].some((e) => pinAt.has(endKey(e)) && !pinAt.get(endKey(e)).far)).map(shortLabel)) + 18;
  let x = xs[2] + ws[2] + Math.max(24, labelR);
  for (const n of rightOrder) {
    if (n.rail) x += 7;
    n.x = x;
    x += n.rail ? 27 : LANE + 1;
  }
  const farLabels = rightWires.filter((c) => [c.from, c.to].some((e) => pinAt.get(endKey(e))?.far)).map(shortLabel);
  xs[3] = x + 6 + (far.length ? wide(farLabels) + 12 : 0);
  const width = (far.length ? xs[3] + ws[3] : x) + 26;

  // Exact path for each wire.
  const routes = wires.map((c, i) => {
    const pts = [];
    let label = null;
    if (internal(c)) {
      const a = place(c.from), b = place(c.to);
      if (kind(c.from) === "resistor" && kind(c.to) === "resistor") {
        const jx = a.x - 16;
        pts.push([a.x, a.y], [jx, a.y], [jx, b.y], [b.x, b.y]);
        label = { x: jx - 8, y: b.y + 4, anchor: "end", lines: [shortLabel(c)] };
      } else {
        pts.push([a.x, a.y], [b.x, b.y]);
        const [l, r] = a.x < b.x ? [a, b] : [b, a];
        const text = [`${shortEnd(c.from)} →`, shortEnd(c.to)];
        const room = r.x - l.x > (shortLabel(c).length * CHAR) + 14;
        label = { x: (l.x + r.x) / 2, y: a.y, anchor: "middle", lines: room ? [shortLabel(c)] : text, split: !room };
      }
    } else if (c.from.id === "board" && !feedRow.has(c.id)) {
      const e = exits.get(c._spot);
      const b = place(c.to);
      pts.push(...e.points, [c._left.x, e.y], [c._left.x, b.y], [b.x, b.y]);
      label = { x: leftEnd + 10, y: b.y, anchor: "start", lines: [shortLabel(c)] };
    } else {
      const n = c._right;
      const finish = (e, back) => {
        const p = place(e);
        if (!p) return [];
        const out = [[n.x, p.y], [p.x, p.y]];
        return back ? out.reverse() : out;
      };
      if (feedRow.has(c.id)) {
        const e = exits.get(c._spot);
        const y = row(feedRow.get(c.id));
        pts.push(...e.points, [c._left.x, e.y], [c._left.x, y], [n.x, y], ...finish(c.to));
        label = { x: leftEnd + 10, y, anchor: "start", lines: [shortLabel(c)] };
      } else if (c.from.rail && c.to.rail) {
        // The link to the next breadboard leaves from the bottom of the rail.
        const y = Math.max(...n.left, ...n.right);
        pts.push([n.x, y], [n.x, y + G], [n.x - 30, y + G]);
        label = { x: n.x - 36, y: y + G + 9, anchor: "end", lines: [shortLabel(c)] };
      } else {
        const a = place(c.from), b = place(c.to);
        pts.push(...(a ? finish(c.from, true) : []), ...finish(c.to));
        if (!a) pts.unshift([n.x, pts[0][1]]);
        if (!b) pts.push([n.x, pts.at(-1)[1]]);
        // The label goes where only this wire arrives.
        const count = (e) => rightWires.filter((w) => endKey(w.from) === endKey(e) || endKey(w.to) === endKey(e)).length;
        const spots = [c.to, c.from].filter((e) => place(e)).sort((m, o) => count(m) - count(o));
        const at = place(spots[0]);
        label = at.far ? { x: at.x - 8, y: at.y, anchor: "end", lines: [shortLabel(c)] }
          : { x: xs[2] + ws[2] + 10, y: at.y, anchor: "start", lines: [shortLabel(c)] };
      }
    }
    const points = pts.filter((p, j) => !j || Math.hypot(p[0] - pts[j - 1][0], p[1] - pts[j - 1][1]) > 0.1);
    return { c, index: i, points, label, net: netOf(c), lane: c._right || c._left || null };
  });

  // Two labels on the same line would overlap, so the second goes under its wire.
  const labelRows = new Set();
  for (const r of routes) {
    const key = `${r.label.anchor}|${Math.round(r.label.x)}|${Math.round(r.label.y)}`;
    r.label.below = labelRows.has(key);
    labelRows.add(key);
  }

  const segs = routes.flatMap((r) => r.points.slice(1).map((p, i) => {
    const a = r.points[i];
    const horizontal = Math.abs(a[1] - p[1]) < 0.1;
    return { r, horizontal, x1: Math.min(a[0], p[0]), x2: Math.max(a[0], p[0]), y1: Math.min(a[1], p[1]), y2: Math.max(a[1], p[1]) };
  }));
  const vertical = segs.filter((s) => !s.horizontal);
  for (const r of routes) {
    const hops = new Set();
    for (const s of segs) {
      if (s.r !== r || !s.horizontal) continue;
      for (const v of vertical) {
        if (v.r.net === r.net && v.r.lane === r.lane) continue;
        if (v.x1 > s.x1 + 2 && v.x1 < s.x2 - 2 && s.y1 > v.y1 + 1 && s.y1 < v.y2 - 1) hops.add(`${v.x1}|${s.y1}|4.5`);
      }
      // A wire that passes a breadboard rail without using it goes over it.
      for (const n of rightOrder.filter((q) => q.rail && q !== r.lane)) {
        const ys = [...n.left, ...n.right];
        if (n.x > s.x1 + 2 && n.x < s.x2 - 2 && s.y1 > Math.min(...ys) - 10 && s.y1 < Math.max(...ys) + 10) hops.add(`${n.x}|${s.y1}|8`);
      }
    }
    r.hops = [...hops].map((h) => h.split("|").map(Number));
  }

  const dots = new Map();
  const byNet = new Map();
  for (const s of segs) {
    if (!byNet.has(s.r.net)) byNet.set(s.r.net, []);
    byNet.get(s.r.net).push(s);
  }
  for (const [net, items] of byNet) {
    const points = new Map(items.flatMap((s) => [[s.x1, s.y1], [s.x2, s.y2]]).map((p) => [p.join(), p]));
    for (const h of items.filter((s) => s.horizontal)) for (const v of items.filter((s) => !s.horizontal)) {
      if (v.x1 >= h.x1 && v.x1 <= h.x2 && h.y1 >= v.y1 && h.y1 <= v.y2) points.set(`${v.x1},${h.y1}`, [v.x1, h.y1]);
    }
    for (const [key, [px, py]] of points) {
      const dirs = new Set();
      const ids = new Set();
      for (const s of items) {
        if (px < s.x1 - 0.1 || px > s.x2 + 0.1 || py < s.y1 - 0.1 || py > s.y2 + 0.1) continue;
        ids.add(s.r.c.id);
        if (s.horizontal) { if (px > s.x1 + 0.1) dirs.add("l"); if (px < s.x2 - 0.1) dirs.add("r"); }
        else { if (py > s.y1 + 0.1) dirs.add("u"); if (py < s.y2 - 0.1) dirs.add("d"); }
      }
      // Wires that cross here on their way to different places are bridged, so they get no dot.
      if (dirs.size > 2 && !routes.some((r) => r.net === net && r.hops.some(([hx, hy]) => Math.abs(hx - px) < 0.1 && Math.abs(hy - py) < 0.1))) dots.set(`${net}|${key}`, { x: px, y: py, ids: [...ids] });
    }
  }

  const placed = boxes.map((b) => {
    const w = ws[b.col];
    const y = b.small ? row(b.top) - 11 : b.far ? G * (b.top + 1) - 13 : row(b.top) - 13;
    const h = b.small ? 22 : G * b.rows + 26;
    return {
      ...b, x: xs[b.col], y, w, h,
      unused: b.unused.map((u, i) => ({ ...u, y: row(b.unusedFrom + i) })),
      pins: b.pins.map((pin) => ({ name: pin, key: `${b.id}|${pin}`, ...place({ id: b.id, pin }) })),
    };
  });
  const rails = rightOrder.filter((n) => n.rail).map((n) => {
    const ys = [...n.left, ...n.right];
    const y1 = Math.min(...ys), y2 = Math.max(...ys);
    // The name goes where the fewest wires pass.
    const crossing = segs.filter((s) => s.horizontal && s.x1 < n.x + 8 && s.x2 > n.x + 16).map((s) => s.y1);
    const text = [];
    const parts = Math.max(1, Math.floor((y2 - y1 + 20) / 330));
    for (let i = 0; i < parts; i++) {
      const lo = y1 - 10 + ((y2 - y1 + 20) / parts) * i, hi = lo + (y2 - y1 + 20) / parts;
      let best = null;
      for (let y = lo + 76; y <= hi - 76; y += 6) {
        const sum = crossing.filter((q) => Math.abs(q - y) < 76).length + Math.abs(y - (lo + hi) / 2) / 1000;
        if (!best || sum < best.sum) best = { sum, y };
      }
      if (best) text.push(best.y);
    }
    return { x: n.x, y1, y2, text, supply: n.rail.supply, rail: n.rail.rail };
  });

  const pinWires = new Map();
  const join = (key, id) => { if (!pinWires.has(key)) pinWires.set(key, []); pinWires.get(key).push(id); };
  for (const c of wires) {
    for (const e of [c.from, c.to]) join(e.id === "board" ? `board|${c._spot}` : e.rail ? `rail|${e.supply}` : endKey(e), c.id);
  }
  for (const c of wires) { delete c._spot; delete c._left; delete c._right; }

  return {
    width, height: Math.max(bandsBottom, lowest, ...placed.map((b) => b.y + b.h)) + 24,
    board: { x: boardX, y: boardY, w: boardW, h: boardH, name: spec.name, logic: spec.logic },
    boardPins, boxes: placed, routes, dots: [...dots.values()], rails, pinWires,
  };
}

function groupsWithDivider(groups) {
  return [...groups.values()].some((g) => g.filter((p) => p.part === "resistor").length > 1);
}
