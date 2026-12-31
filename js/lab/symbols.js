import { PARTS } from "./parts.js";
import { pinLabel, pinsOf } from "./part-map.js";

const COLOUR = { white: "#dfe7f5" };

// Circuit symbols, drawn on the same pin positions as the real parts.
export function symbol(p, i = 0, c = "#14265c") {
  const line = (d) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>`;
  const t = (x, y, s, a = "middle", z = 9) => `<text x="${x}" y="${y}" text-anchor="${a}" font-size="${z}" fill="${c}">${s}</text>`;
  const hit = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="transparent"/>`;
  const dot = (x, y) => `<circle cx="${x}" cy="${y}" r="3" fill="none" stroke="${c}" stroke-width="2"/>`;
  const pins = pinsOf(p), xs = pins.map((q) => q.x), ys = pins.map((q) => q.y);
  const w = Math.max(...xs) - Math.min(...xs), m = w / 2;

  if (p.type === "led") {
    return hit(-6, -40, 30, 34) + `<g ${p.flip ? 'transform="translate(16) scale(-1 1)"' : ""}><path d="M3 -25L13 -18L3 -11Z" fill="${i > 0.0001 ? COLOUR[p.color] || p.color : "none"}" stroke="${c}" stroke-width="2"/>`
      + line("M0 0V-18H3M13 -25V-11M13 -18H16V0M7 -27l6 -7m-4 0h4v4M13 -26l6 -7m-4 0h4v4") + "</g>";
  }
  if (p.type === "res") return hit(4, -12, w - 8, 24) + line(`M0 0H${m - 24}l4 -8 8 16 8 -16 8 16 8 -16 8 16 4 -8H${w}`) + t(m, -12, `${p.ohms} Ω`);
  if (p.type === "bat" || p.type === "bat9") {
    // The cell symbol stands to the left of the two pins.
    const [a, b] = pins, y = (a.y + b.y) / 2, top = p.type === "bat9" ? 30 : y - 12, volts = p.type === "bat9" ? "9 V" : "6 V";
    const cell = (x, k) => `M${x - 16} ${k}H${x + 16}M${x - 8} ${k + 7}H${x + 8}`;
    if (p.type === "bat9") return hit(-24, 8, 56, 46) + line(`M${a.x} ${a.y}V14H-4V${top}M${b.x} ${b.y}V${top + 34}H-4V${top + 21}${cell(-4, top)}${cell(-4, top + 14)}`) + t(-26, top - 2, "+", "middle", 14) + t(32, top + 14, volts, "start", 11);
    return hit(-70, a.y + 8, 60, b.y - 16) + line(`M${a.x} ${a.y}H-40V${top}M-40 ${top + 21}V${b.y}H${b.x}${cell(-40, top)}${cell(-40, top + 14)}`) + t(-64, top + 2, "+", "middle", 14) + t(-64, top + 22, volts, "end", 11);
  }
  if (p.type === "btn") {
    const y = p.down ? -19 : -28;
    return hit(0, -40, 48, 40) + line(`M0 0V-32M48 0V-32M0 -16H14M34 -16H48M12 ${y}H36M24 ${y}V${y - 10}`) + dot(14, -16) + dot(34, -16);
  }
  if (p.type === "sw") {
    const mid = p.two ? w : m, end = p.down || p.two ? 0 : w;
    return hit(0, -40, w, 38) + line(`M0 0V-16H6M${mid} 0V-${p.two ? 16 : 6}${p.two ? "" : `M${w} 0V-16H${w - 6}`}M${mid} -${p.two ? 16 : 6}L${end ? end - 8 : 8} -${p.down || !p.two ? 18 : 30}`) + dot(6, -16) + (p.two ? "" : dot(w - 6, -16));
  }
  if (p.type === "buz") return hit(-4, -36, w + 8, 30) + line(`M0 0V-14H${w}V0M${m - 16} -14a16 18 0 0 1 32 0`) + t(m - 10, -18, "+");
  if (p.type === "pot") return hit(-6, -40, w + 12, 34) + line(`M0 0V-20H4M${w - 4} -20H${w}V0M4 -26H${w - 4}V-14H4ZM${m} 0V-13l-3 5m3 -5l3 5`) + t(m, -30, `${p.ohms} Ω`);
  if (p.type === "diode") return hit(0, -14, 48, 28) + line("M0 0H18V-9L30 0L18 9V0M30 -9V9M30 0H48");
  if (p.type === "cap") return hit(0, -14, 16, 28) + line("M0 0H5M5 -11V11M11 -11V11M11 0H16") + t(0, -13, "+");
  if (["motor", "vib", "fan", "pump"].includes(p.type)) {
    return hit(m - 16, 6, 32, 34) + line(`M0 0V22H${m - 13}M${m + 13} 22H${w}V0M${m - 13} 22a13 13 0 1 0 26 0a13 13 0 1 0 -26 0`) + t(m, 27, "M", "middle", 13) + t(m, 48, PARTS[p.type].label, "middle", 9);
  }
  if (p.type === "npn") return hit(0, -36, 32, 36) + line("M16 0V-18M5 -18H27M10 -18L0 -30V0M22 -18L32 -30V0M5 -23l-5 -7l8 2");

  // Every other part is a box with its pin names.
  const flat = Math.max(...ys) - Math.min(...ys) < 6, tower = w < 6;
  const x = Math.min(...xs), top = Math.min(...ys);
  if (flat) {
    const width = Math.max(w + 24, PARTS[p.type].label.length * 6), left = x + m - width / 2, down = p.type === "servo";
    const y = down ? 10 : -52;
    return `<rect x="${left}" y="${y}" width="${width}" height="42" fill="#8881" stroke="${c}" stroke-width="2"/>` + pins.map((q) => line(`M${q.x} 0V${down ? 10 : -10}`)).join("")
      + t(x + m, y + (down ? 34 : 14), PARTS[p.type].label, "middle", 10) + pins.map((q) => t(q.x, down ? 20 : -14, pinLabel(p.type, q.n), "middle", 6)).join("");
  }
  const h = Math.max(...ys) - top, width = tower ? 90 : w, wide = h < width * 0.9 && !tower && pins.length > 12;
  const pad = p.type === "relay" || tower ? 14 : 0;
  const label = (q) => {
    const n = pinLabel(p.type, q.n);
    if (!wide) return q.x < x + width / 2 ? t(q.x + 7, q.y + 3, n, "start", 7) : t(q.x - 7, q.y + 3, n, "end", 7);
    const up = q.y < top + h / 2;
    return `<text transform="translate(${q.x + 3} ${q.y + (up ? 6 : -6)}) rotate(-90)" text-anchor="${up ? "end" : "start"}" font-size="7" fill="${c}">${n}</text>`;
  };
  return `<rect x="${x}" y="${top - pad}" width="${width}" height="${h + pad * 2}" fill="#8881" stroke="${c}" stroke-width="2"/>`
    + t(x + width / 2 + (tower ? 12 : 0), top + h / 2 + 4, PARTS[p.type].label, "middle", tower ? 9 : 11) + pins.map(label).join("");
}