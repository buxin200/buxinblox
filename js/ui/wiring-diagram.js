// Draws the flat wiring diagram as SVG. Every style is inline, so the same
// drawing can be printed or saved as an image.
import { breadboardPlan, isWire } from "../core/connections.js";
import { ROWS, railX, rowX } from "../core/breadboard-plan.js";
import { layoutWiring } from "./wiring-layout.js";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));
const INK = "#14265c";
const n1 = (v) => Math.round(v * 10) / 10;

function text(x, y, value, { size = 12, anchor = "start", weight = 400, fill = INK, rotate = 0, halo = false } = {}) {
  return `<text x="${n1(x)}" y="${n1(y)}" font-size="${size}" text-anchor="${anchor}" font-weight="${weight}" fill="${fill}"${
    rotate ? ` transform="rotate(${rotate} ${n1(x)} ${n1(y)})"` : ""}${
    halo ? ' stroke="#ffffff" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke"' : ""}>${esc(value)}</text>`;
}

// A path with a small bridge at every point where it crosses another wire.
function pathOf(r) {
  let d = `M${n1(r.points[0][0])} ${n1(r.points[0][1])}`;
  for (let i = 1; i < r.points.length; i++) {
    const [x1, y1] = r.points[i - 1], [x2, y2] = r.points[i];
    if (Math.abs(y1 - y2) < 0.1) {
      const dir = x2 > x1 ? 1 : -1;
      const over = r.hops.filter(([hx, hy]) => Math.abs(hy - y1) < 0.1 && hx > Math.min(x1, x2) && hx < Math.max(x1, x2))
        .sort((a, b) => (a[0] - b[0]) * dir);
      for (const [hx, , q] of over) d += `L${n1(hx - q * dir)} ${n1(y1)}A${q} ${q} 0 0 ${dir > 0 ? 1 : 0} ${n1(hx + q * dir)} ${n1(y1)}`;
    }
    d += `L${n1(x2)} ${n1(y2)}`;
  }
  return d;
}

function resistorShape(b) {
  const y = b.y + b.h / 2;
  return `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="9" fill="#f3dfb8" stroke="#8b6a2f"/>
    ${text(b.x + b.w / 2, y + 4.5, b.name, { anchor: "middle", weight: 700, size: 12.5, fill: "#4a3410" })}`;
}

function partSymbol(b) {
  if (b.part !== "led") return "";
  const x = b.x + b.w / 2, y = b.pins[0].y;
  const colour = /red/i.test(b.name) ? "#ef4444" : /yellow/i.test(b.name) ? "#facc15" : /green/i.test(b.name) ? "#22c55e" : "#fb7185";
  return `<path d="M${x - 9} ${y}H${x - 6}M${x + 6} ${y}H${x + 9}" stroke="${INK}" stroke-width="1.5"/>
    <path d="M${x - 6} ${y - 7}V${y + 7}L${x + 6} ${y}Z" fill="${colour}" stroke="${INK}" stroke-width="1.2"/>
    <path d="M${x + 6} ${y - 7}V${y + 7}" stroke="${INK}" stroke-width="2"/>`;
}

const FILL = {
  supply: "#fff1f2", battery: "#fff1f2", "load-supply": "#fff1f2", motor: "#fff7ed", load: "#fff7ed",
  npn: "#eef2ff", shifter: "#eef2ff", l298n: "#fef2f2",
};

function drawPart(b) {
  const pins = b.pins.map((p) => {
    const left = p.side === "left";
    const dot = `<circle cx="${p.x}" cy="${p.y}" r="4.5" fill="#ffffff" stroke="${INK}" stroke-width="1.6"/>`;
    const label = b.small ? "" : text(p.x + (left ? 10 : -10), p.y + 4.3, p.name, { anchor: left ? "start" : "end", weight: 700 });
    return `<g class="wire-pin" data-pin="${esc(p.key)}"><title>${esc(b.name)} ${esc(p.name)}</title><rect x="${p.x - 11}" y="${p.y - 12}" width="22" height="24" fill="transparent"/>${dot}${label}</g>`;
  }).join("");
  if (b.small) return `<g class="wire-part" data-part="${esc(b.id)}"><title>${esc(b.name)} — ${esc(b.purpose)}</title>${resistorShape(b)}${pins}</g>`;
  return `<g class="wire-part" data-part="${esc(b.id)}"><title>${esc(b.purpose || b.name)}</title>
    <rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="9" fill="${FILL[b.part] || "#ffffff"}" stroke="#475569" stroke-width="1.4"/>
    ${text(b.x + b.w / 2, b.y + 17, b.name, { anchor: "middle", weight: 700, size: 13.5 })}
    ${b.far && b.purpose ? text(b.x + b.w / 2, b.y + b.h + 12, b.purpose, { anchor: "middle", size: 10.5, fill: "#7f1d1d" }) : ""}
    ${b.check ? text(b.x + b.w, b.y - 4, "Check your module", { anchor: "end", size: 10.5, weight: 700, fill: "#9a3412" }) : ""}
    ${b.unused.map((u) => `<circle cx="${b.x}" cy="${u.y}" r="3.5" fill="#cbd5e1" stroke="#94a3b8"/>${text(b.x + 10, u.y + 4, `${u.pin}: ${u.reason}`, { size: 10.5, fill: "#64748b" })}`).join("")}
    ${partSymbol(b)}${pins}</g>`;
}

function drawBoard(l) {
  const { board: b, boardPins } = l;
  const pins = boardPins.map((p) => {
    const dot = `<circle cx="${p.x}" cy="${p.y}" r="${p.used ? 4.8 : 3.4}" fill="${p.used ? "#fde047" : "#d1fae5"}" stroke="#064e3b" stroke-width="1.4"/>`;
    const style = { weight: p.used ? 700 : 400, fill: p.used ? "#ffffff" : "#b7e4d8", size: 12 };
    const label = p.side === "bottom" ? text(p.x, p.y - 11, p.name, { ...style, anchor: "middle" })
      : text(p.x + (p.side === "left" ? 10 : -10), p.y + 4.3, p.name, { ...style, anchor: p.side === "left" ? "start" : "end" });
    return `<g class="wire-pin" data-pin="${esc(p.key)}"><title>${esc(b.name)} pin ${esc(p.name)}</title><rect x="${p.x - 11}" y="${p.y - 12}" width="22" height="24" fill="transparent"/>${dot}${label}</g>`;
  }).join("");
  return `<g class="wire-board"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="12" fill="#0f766e" stroke="#064e3b" stroke-width="1.6"/>
    ${text(b.x + b.w / 2, b.y + b.h / 2 - 4, b.name, { anchor: "middle", weight: 700, size: 15, fill: "#ffffff" })}
    ${text(b.x + b.w / 2, b.y + b.h / 2 + 14, `${b.logic} signal pins`, { anchor: "middle", size: 11, fill: "#ccfbf1" })}${pins}</g>`;
}

function drawRails(rails) {
  const name = { GND: "GND (−)", "5V": "5 V (+)", "3V3": "3.3 V (+)" };
  return rails.map((r) => {
    const y = r.y1 - 10, h = r.y2 - r.y1 + 20;
    const minus = r.supply === "GND";
    const label = `BREADBOARD ${name[r.supply]} RAIL`;
    const marks = !r.text.length ? text(r.x + 9, y - 4, name[r.supply], { anchor: "middle", size: 10, weight: 700, fill: minus ? INK : "#991b1b" })
      : r.text.map((ty) => text(r.x + 14, ty, label, { anchor: "middle", size: 9, weight: 700, rotate: -90, fill: minus ? INK : "#991b1b", halo: true })).join("");
    return `<g class="wire-pin wire-rail" data-pin="rail|${r.supply}"><title>${esc(label)}</title><rect x="${r.x - 6}" y="${y}" width="12" height="${h}" rx="6" fill="${minus ? "#cbd5e1" : "#fecaca"}"/>${marks}</g>`;
  }).join("");
}

function drawWires(l) {
  return l.routes.map((r) => {
    const { c, label } = r;
    const d = pathOf(r);
    const place = label.lines.map((t, i) => {
      const under = label.below || (label.split && i === 1);
      const vertical = label.anchor === "end" && c.from.part === "resistor" && c.to.part === "resistor";
      return text(label.x, vertical ? label.y : label.y + (under ? 12.5 : -5), t, { anchor: label.anchor, size: 11.5, weight: 600, fill: c.colour, halo: true });
    }).join("");
    const [sx, sy] = r.points[0], [ex, ey] = r.points.at(-1);
    return `<g class="wire-link" data-wire="${esc(c.id)}"><title>${esc(c.label)}</title>
      <path d="${d}" fill="none" stroke="transparent" stroke-width="13"/>
      <path class="line" d="${d}" fill="none" stroke="${c.colour}" stroke-width="2.6" stroke-linejoin="round"/>
      <circle cx="${n1(sx)}" cy="${n1(sy)}" r="3" fill="${c.colour}"/><circle cx="${n1(ex)}" cy="${n1(ey)}" r="3" fill="${c.colour}"/>${place}</g>`;
  }).join("");
}

// ---- Breadboard, drawn hole by hole ----
const PX = 26, PY = 19;
function drawBreadboards(list, x0, y0) {
  const plan = breadboardPlan(list);
  if (!plan) return { svg: "", w: 0, h: 0 };
  let y = y0;
  let svg = "";
  for (let bb = 1; bb <= plan.boards; bb++) {
    const one = drawBreadboard(plan, bb, x0, y);
    svg += one.svg;
    y += one.h + 18;
  }
  return { svg, w: 30 * PX + 90, h: y - y0 };
}

function drawBreadboard(plan, bb, x0, y0) {
  const jumpers = plan.jumpers.filter((j) => j.bb === bb || j.bbTo === bb);
  const upward = (h) => h.startsWith("top") || "efghij".includes(h[0]) && !h.startsWith("bottom");
  const outs = jumpers.filter((j) => j.out || (j.bbTo && j.bbTo !== j.bb));
  const outText = (j) => j.out ? `${j.out.name} ${j.out.pin}` : j.bb === bb ? `Breadboard ${j.bbTo} rail` : `Breadboard ${j.bb} rail`;
  const holeHere = (j) => (j.bb === bb ? j.from : j.to);
  const room = (up) => {
    const items = outs.filter((j) => upward(holeHere(j)) === up);
    return items.length ? Math.max(...items.map((j) => outText(j).length)) * 6.3 + 34 : 12;
  };
  const cx = x0 + 45 + 15 * PX;
  const top = y0 + 26 + room(true);
  const lines = {
    "top+": top + 14, "top-": top + 14 + PY, j: top + 74, i: 0, h: 0, g: 0, f: 0,
    e: top + 74 + 5 * PY + 22, d: 0, c: 0, b: 0, a: 0,
  };
  "ihgf".split("").forEach((r, i) => { lines[r] = lines.j + PY * (i + 1); });
  "dcba".split("").forEach((r, i) => { lines[r] = lines.e + PY * (i + 1); });
  lines["bottom+"] = lines.a + 42;
  lines["bottom-"] = lines["bottom+"] + PY;
  const bottom = lines["bottom-"] + 16;
  const at = (hole) => {
    const m = hole.match(/^(top|bottom)([+-]) (\d+)$/);
    return m ? [cx + railX(Number(m[3])) * PX, lines[m[1] + m[2]]] : [cx + rowX(Number(hole.slice(1))) * PX, lines[hole[0]]];
  };

  let s = `<rect x="${x0}" y="${top}" width="${30 * PX + 90}" height="${bottom - top}" rx="8" fill="#fbf8f0" stroke="#a8a29e" stroke-width="1.4"/>
    <rect x="${x0 + 8}" y="${lines.f + 13}" width="${30 * PX + 74}" height="15" fill="#e7e2d5"/>`;
  for (const [rail, colour] of [["top+", "#dc2626"], ["top-", "#1d4ed8"], ["bottom+", "#dc2626"], ["bottom-", "#1d4ed8"]]) {
    const ly = lines[rail] + (rail === "top-" || rail === "bottom-" ? 9 : -9);
    s += `<path d="M${x0 + 30} ${ly}H${x0 + 30 * PX + 60}" stroke="${colour}" stroke-width="1.4"/>`;
    for (const tx of [x0 + 14, x0 + 30 * PX + 76]) s += text(tx, lines[rail] + 5, rail.endsWith("+") ? "+" : "−", { anchor: "middle", weight: 700, size: 15, fill: colour });
  }

  // Tint every row and rail that is in use, because its holes are joined inside.
  const tint = new Map();
  const mark = (hole, colour, id) => {
    const rail = /^(top|bottom)/.test(hole);
    const key = rail ? hole.split(" ")[0] : `${"abcde".includes(hole[0]) ? "L" : "U"}${hole.slice(1)}`;
    if (!tint.has(key)) tint.set(key, { hole, rail, colour, ids: new Set() });
    if (id) tint.get(key).ids.add(id);
  };
  for (const j of jumpers) {
    mark(holeHere(j), j.c.colour, j.id);
    if (j.to && j.bbTo === j.bb) mark(j.to, j.c.colour, j.id);
  }
  for (const [key, t] of tint) {
    if (t.rail) s += `<rect x="${x0 + 28}" y="${lines[key] - 6}" width="${30 * PX + 34}" height="12" rx="6" fill="${t.colour}" opacity="0.13"/>`;
    else {
      const [hx] = at(t.hole);
      const [r1, r2] = key[0] === "L" ? [lines.e, lines.a] : [lines.j, lines.f];
      s += `<rect x="${hx - 7}" y="${r1 - 7}" width="14" height="${r2 - r1 + 14}" rx="7" fill="${t.colour}" opacity="0.16"/>`;
    }
  }
  let holes = "";
  const dot = (hx, hy) => `M${n1(hx - 2.6)} ${hy}a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0`;
  for (let i = 1; i <= ROWS; i++) {
    for (const r of "abcdefghij") holes += dot(...at(r + i));
    for (const ty of [lines.j - 14, lines.a + 21]) s += text(at("a" + i)[0], ty, i, { anchor: "middle", size: 9.5, fill: "#57534e" });
  }
  for (let i = 1; i <= 25; i++) for (const r of ["top+", "top-", "bottom+", "bottom-"]) holes += dot(...at(`${r} ${i}`));
  for (const r of "abcdefghij") for (const tx of [x0 + 14, x0 + 30 * PX + 76]) s += text(tx, lines[r] + 4, r, { anchor: "middle", size: 11, weight: 700, fill: "#57534e" });
  s += `<path d="${holes}" fill="#44403c"/>`;

  // Parts.
  for (const p of plan.parts.filter((q) => q.bb === bb)) {
    const pt = Object.fromEntries(Object.entries(p.pins).map(([pin, hole]) => [pin, at(hole)]));
    let shape = "";
    if (p.part === "resistor") {
      const [[x1, y1], [x2, y2]] = [pt["lead 1"], pt["lead 2"]];
      const mx = (x1 + x2) / 2;
      shape = `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="#78716c" stroke-width="2.4"/><rect x="${mx - 37}" y="${(y1 + y2) / 2 - 8.5}" width="74" height="17" rx="7" fill="#f3dfb8" stroke="#8b6a2f"/>${text(mx, (y1 + y2) / 2 + 4, p.name, { anchor: "middle", size: 10.5, weight: 700, fill: "#4a3410" })}`;
    } else if (p.part === "led") {
      const [[x1, y1], [x2]] = [pt["Long leg (+)"], pt["Short leg (−)"]];
      shape = `<path d="M${x1} ${y1}V${y1 - 15}H${x2}V${y1}" fill="none" stroke="#78716c" stroke-width="2"/><circle cx="${(x1 + x2) / 2}" cy="${y1 - 20}" r="10" fill="#fda4af" stroke="#be123c" stroke-width="1.4"/>${text(x1 - 6, y1 - 10, "+", { anchor: "middle", weight: 700, halo: true })}${text(x2 + 7, y1 - 10, "−", { anchor: "middle", weight: 700, halo: true })}${text((x1 + x2) / 2 + 14, y1 - 21, p.name, { weight: 700, size: 11, halo: true })}`;
    } else if (p.part === "npn") {
      const [x1, y1] = pt.Emitter, [x3] = pt.Collector, [xb] = pt.Base;
      shape = `<path d="M${x1} ${y1}V${y1 - 18}M${xb} ${y1}V${y1 - 18}M${x3} ${y1}V${y1 - 18}" stroke="#78716c" stroke-width="2"/><path d="M${x1 - 8} ${y1 - 18}H${x3 + 8}A34 24 0 0 0 ${x1 - 8} ${y1 - 18}Z" fill="#1f2937"/>${[["E", x1], ["B", xb], ["C", x3]].map(([t, tx]) => text(tx + 6, y1 - 6, t, { size: 10, weight: 700, halo: true })).join("")}${text(xb, y1 - 46, "NPN transistor", { anchor: "middle", weight: 700, size: 11, halo: true })}`;
    } else if (p.part === "button") {
      const [x1, y1] = pt.A1, [x2] = pt.B2, [, y2] = pt.A2;
      shape = `<rect x="${x1 - 6}" y="${y2 + 5}" width="${x2 - x1 + 12}" height="${y1 - y2 - 10}" rx="4" fill="#334155"/><circle cx="${(x1 + x2) / 2}" cy="${(y1 + y2) / 2}" r="9" fill="#ef4444"/>${Object.entries(pt).map(([pin, [px, py]]) => `<circle cx="${px}" cy="${py}" r="4" fill="#e2e8f0" stroke="${INK}"/>${text(px + (px === x1 ? -7 : 7), py + 4, pin, { anchor: px === x1 ? "end" : "start", size: 10, weight: 700, halo: true })}`).join("")}`;
    } else if (p.part === "shifter") {
      const xs = Object.values(pt).map((q) => q[0]), ys = Object.values(pt).map((q) => q[1]);
      const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      shape = `<rect x="${l - 11}" y="${t - 7}" width="${r - l + 22}" height="${b - t + 14}" rx="4" fill="#4338ca"/>${text((l + r) / 2, (t + b) / 2 + 4, "Level shifter", { anchor: "middle", weight: 700, size: 11, fill: "#ffffff" })}${Object.entries(pt).map(([pin, [px, py]]) => `<circle cx="${px}" cy="${py}" r="3" fill="#fde68a"/>${text(px, py + (py === t ? 13 : -7), pin.replace("GND2", "GND"), { anchor: "middle", size: 8, weight: 700, fill: "#ffffff" })}`).join("")}`;
    }
    s += `<g class="wire-part" data-part="${esc(p.id)}"><title>${esc(p.name)}: ${esc(Object.entries(p.pins).map(([a, b]) => `${a} in ${b}`).join(", "))}</title>${shape}</g>`;
  }

  // Jumper wires.
  for (const j of jumpers) {
    const [hx, hy] = at(holeHere(j));
    let d, label = "", ex = hx, ey = hy;
    if (outs.includes(j)) {
      const up = upward(holeHere(j));
      ey = up ? top - 12 : bottom + 12;
      d = `M${hx} ${hy}V${ey}`;
      label = text(hx + 4, ey + (up ? -5 : 5), outText(j), { rotate: -90, anchor: up ? "start" : "end", size: 11, weight: 700, fill: j.c.colour, halo: true });
    } else {
      [ex, ey] = at(j.to);
      const side = hx + (ex >= hx ? PX / 2 : -PX / 2);
      // Run between the hole columns, so the wire covers no other hole.
      d = `M${hx} ${hy}L${side} ${hy + Math.sign(ey - hy) * PY / 2}V${ey - Math.sign(ey - hy) * 8}L${ex} ${ey}`;
    }
    s += `<g class="wire-link" data-wire="${esc(j.id)}"><title>${esc(j.c.label)} · ${esc(plan.text.get(j.id))}</title><path d="${d}" fill="none" stroke="transparent" stroke-width="12"/><path class="line" d="${d}" fill="none" stroke="${j.c.colour}" stroke-width="3" stroke-linejoin="round"/><circle cx="${n1(hx)}" cy="${hy}" r="4" fill="${j.c.colour}" stroke="#ffffff"/>${outs.includes(j) ? "" : `<circle cx="${n1(ex)}" cy="${ey}" r="4" fill="${j.c.colour}" stroke="#ffffff"/>`}${label}</g>`;
  }
  const title = `Breadboard${plan.boards > 1 ? ` ${bb}` : ""}: put each part and wire in these holes. Tinted holes are joined inside.`;
  return {
    h: bottom - y0 + room(false) + 6,
    svg: `<g class="wire-breadboard">${text(x0, y0 + 14, title, { size: 14, weight: 700 })}${s}</g>`,
  };
}

export function drawDiagram(board, list, layout = layoutWiring(board, list)) {
  if (!list.some(isWire)) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 120" width="600" height="120" data-w="600" data-h="120" role="img" aria-label="No wiring yet">${text(300, 64, "Add a part to see its wiring.", { anchor: "middle", size: 16 })}</svg>`;
  }
  const bb = drawBreadboards(list, 26, layout.height + 10);
  const w = Math.ceil(Math.max(layout.width, bb.w + 52));
  const h = Math.ceil(layout.height + (bb.h ? bb.h + 16 : 0));
  return `<svg xmlns="http://www.w3.org/2000/svg" class="wire-svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" data-w="${w}" data-h="${h}" font-family="Arial, Helvetica, sans-serif" role="img" aria-label="Wiring diagram for ${esc(layout.board.name)}">
    <rect width="${w}" height="${h}" fill="#ffffff"/>
    ${drawRails(layout.rails)}${layout.boxes.map(drawPart).join("")}${drawBoard(layout)}${drawWires(layout)}
    ${layout.dots.map((d) => `<circle class="wire-dot" data-ids="${esc(d.ids.join(" || "))}" cx="${n1(d.x)}" cy="${n1(d.y)}" r="4.6" fill="#111827" stroke="#ffffff" stroke-width="1"><title>These wires are joined</title></circle>`).join("")}
    ${bb.svg}</svg>`;
}
