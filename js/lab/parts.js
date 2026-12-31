import { HOLE as P, PX, PART_MAP, pinLabel, pinsOf } from "./part-map.js";

// Forward voltage of each LED colour.
export const VF = { red: 2, yellow: 2.1, green: 2.2, blue: 3, white: 3 };
const LED_COLOUR = { red: "#ff2018", yellow: "#ffc400", green: "#16c050", blue: "#2070ff", white: "#dfe7f5" };

export const text = (x, y, s, { size = 9, anchor = "middle", fill = "#14265c" } = {}) =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${fill}" font-size="${size}">${s}</text>`;
const upright = (x, y, s, anchor, fill = "#fff") =>
  `<text transform="translate(${x} ${y}) rotate(-90)" text-anchor="${anchor}" fill="${fill}" font-size="8">${s}</text>`;
const circle = (x, y, r, fill, extra = "") => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="#0006" ${extra}/>`;
const rect = (x, y, w, h, fill, extra = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
const cross = (x, y, r, on, dir, colour = "#fff") =>
  `<g><path d="M${x - r} ${y}h${2 * r}M${x} ${y - r}v${2 * r}" stroke="${colour}" stroke-width="${r / 3}"/><path d="M${x} ${y - r}v${r * 0.5}" stroke="#e0352b" stroke-width="${r / 3}"/>${on
    ? `<animateTransform attributeName="transform" type="rotate" from="0 ${x} ${y}" to="${dir * 360} ${x} ${y}" dur="0.6s" repeatCount="indefinite"/>` : ""}</g>`;

// A pin that a powered part drives with its own voltage.
const driven = (n, pin, g, least, volts) => ({
  a: n(pin), b: n("GND"), g,
  ctl(v, e) {
    const supply = v(n("VCC")) - v(n("GND")), on = supply >= least, j = on ? volts(supply) * g : 0;
    const changed = e.off === on || Math.abs((e.j || 0) - j) > g * 0.001;
    e.off = !on;
    e.j = j;
    return changed;
  },
});

export const PARTS = {};
function part(id, label, { defaults = {}, draw, stamp = () => {}, board = null }) {
  PARTS[id] = { label, defaults, draw, stamp, board, plug: !!PART_MAP[id].plug, home: PART_MAP[id].home };
}
const spanOf = (p) => { const q = pinsOf(p); return Math.max(...q.map((a) => a.x)); };
const load = (a, b, ohms) => (p, n, add) => add({ a: n(a), b: n(b), g: 1 / ohms });

// ---- Parts for the breadboard

part("led", "LED", {
  defaults: { color: "red", flip: false },
  draw(p, i = 0) {
    const b = Math.min(1, Math.max(0, i) / 0.02), a = p.flip ? P : 0, k = P - a, c = LED_COLOUR[p.color] || p.color;
    return `<path d="M${k} 0V-14M${a} 0V-4l${a ? 3 : -3} -3v-4l${a ? -3 : 3} -3" fill="none" stroke="#9aa1a8" stroke-width="2"/>
      <circle cx="8" cy="-27" r="${14 + b * 14}" fill="${c}" opacity="${b * 0.4}"/>
      <path d="M-2 -17V-30a10 11 0 0 1 20 0V-17Z" fill="${c}" opacity="${0.6 + b * 0.4}" stroke="#0005"/>
      <path d="M${a ? 11 : 4} -15V-27h${a ? -5 : 5}v4M${a ? 5 : 11} -15V-24" fill="none" stroke="#666" stroke-width="1.5" opacity=".7"/>
      <path d="M${a ? -2 : -4} -17H${a ? 20 : 18}v4H${a ? -2 : -4}Z" fill="${c}" stroke="#0006"/>
      <path d="M2 -20V-31q1-5 5-6" fill="none" stroke="#fff" stroke-width="2.5" opacity=".7"/>` + text(a ? P + 7 : -7, -3, "+");
  },
  stamp: (p, n, add) => add({ a: n("A"), b: n("K"), g: 0.1, vf: VF[p.color] }),
});

part("res", "Resistor", {
  defaults: { ohms: 220 },
  draw(p) {
    const C = ["#111", "#7b3f00", "#d22", "#f57c00", "#fdd835", "#2e7d32", "#1e55c8", "#7b3fa0", "#888", "#fff"];
    let e = Math.floor(Math.log10(p.ohms)) - 1, v = Math.round(p.ohms / 10 ** e);
    if (v > 99) { v = 10; e++; }
    const bands = [C[Math.floor(v / 10)], C[v % 10], e === -1 ? "#c9a227" : e === -2 ? "#c0c0c0" : C[e] || "#fff", "#c9a227"];
    const w = spanOf(p);
    return `<path d="M0 0H${w}" stroke="#9aa1a8" stroke-width="2.5"/><g transform="translate(${w / 2 - 40} 0)">
      <path d="M17 -7q5-3 11 0l3 1.5h18l3-1.5q6-3 11 0q4 7 0 14q-5 3-11 0l-3-1.5H31l-3 1.5q-6 3-11 0q-4-7 0-14Z" fill="#dfc08f" stroke="#a8875a"/>${
      bands.map((c, i) => rect([23, 32, 40, 56][i], i % 3 ? -5.5 : -7.5, 4, i % 3 ? 11 : 15, c)).join("")}
      <path d="M22 -5H58" stroke="#fff" opacity=".35" stroke-width="2"/>${text(40, -11, `${p.ohms} Ω`)}</g>`;
  },
  stamp: (p, n, add) => add({ a: n("1"), b: n("2"), g: 1 / p.ohms }),
});

part("btn", "Push button", {
  defaults: { down: false },
  draw: (p) => `<path d="M0 0V-32M48 0V-32" stroke="#9aa1a8" stroke-width="3"/>${rect(3, -37, 42, 42, "#18191c", 'rx="3" stroke="#555"')}${rect(8, -32, 32, 32, "#c9ced3", 'rx="2"')}${
    circle(24, -16, p.down ? 8 : 10, p.down ? "#8f1f1f" : "#d32f2f")}`,
  // Legs on the same side are joined inside the button.
  stamp(p, n, add) {
    if (p.down) add({ a: n("1"), b: n("2"), g: 20 });
    add({ a: n("1"), b: n("1b"), g: 1000 });
    add({ a: n("2"), b: n("2b"), g: 1000 });
  },
});

part("buz", "Buzzer", {
  draw(p, i = 0) {
    const w = spanOf(p), c = w / 2;
    return `<path d="M0 0V-14M${w} 0V-14" stroke="#9aa1a8" stroke-width="2"/>${circle(c, -28, 25, "#141414", 'stroke-width="2"')}${circle(c, -28, 5, "#000")}${
      text(c - 15, -24, "+", { size: 13, fill: "#fff" })}${i > 0.015
      ? `<path d="M${c + 30} -42q8 14 0 28M${c + 37} -48q13 20 0 40" fill="none" stroke="#1e88e5" stroke-width="2.5"/>` : ""}`;
  },
  stamp: load("+", "-", 150),
});

part("pot", "Potentiometer", {
  defaults: { ohms: 1000, pos: 50 },
  draw(p) {
    const w = spanOf(p), c = w / 2;
    return `<path d="M0 0V-10M${c} 0V-10M${w} 0V-10" stroke="#9aa1a8" stroke-width="3"/>${rect(-5, -58, w + 10, 50, "#1565c0", 'rx="5"')}${
      circle(c, -33, 19, "#18191c")}<path d="M${c} -33v-17" stroke="#fff" stroke-width="3" transform="rotate(${(p.pos - 50) * 2.7} ${c} -33)"/>${text(c, -62, `${p.ohms} Ω`)}`;
  },
  stamp(p, n, add) {
    const k = p.pos / 100;
    add({ a: n("1"), b: n("W"), g: 1 / (p.ohms * k + 1) });
    add({ a: n("W"), b: n("2"), g: 1 / (p.ohms * (1 - k) + 1) });
  },
});

part("sw", "Switch", {
  defaults: { down: false },
  draw(p) {
    const w = spanOf(p), c = p.two ? w : w / 2;
    return pinsOf(p).map((q) => `<path d="M${q.x} 0V-10" stroke="#9aa1a8" stroke-width="3"/>`).join("") + rect(c - 41, -36, 82, 28, "#1565c0", 'rx="4"')
      + circle(c, -22, 9, "#cdd1d5") + `<path d="M${c} -22L${c + (p.down ? -20 : 20)} -28" stroke="#9aa1a8" stroke-width="7" stroke-linecap="round"/>`
      + text(c - 30, -25, "ON", { size: 8, fill: "#fff" }) + text(c + 30, -12, "OFF", { size: 8, fill: "#fff" });
  },
  stamp(p, n, add) {
    if (p.down) add({ a: n("1"), b: n("2"), g: 20 });
    else if (!p.two) add({ a: n("2"), b: n("3"), g: 20 });
  },
});

const small = (id, label, defaults, width, height, colour, ink, face, stamp) => part(id, label, {
  defaults,
  draw(p, i, live) {
    const pins = pinsOf(p), c = spanOf(p) / 2;
    return pins.map((q) => `<path d="M${q.x} 0V-12" stroke="#9aa1a8" stroke-width="2.5"/>`).join("")
      + rect(c - width / 2, -height - 8, width, height, colour, 'rx="4" stroke="#0007"') + face(c, -8 - height / 2, live, p)
      + pins.map((q) => text(q.x, -11, pinLabel(id, q.n), { size: 6.5, fill: ink })).join("");
  },
  stamp,
});
const conduct = (a, b, test, g = 20, tag = "") => ({
  a, b, g, tag, ctl(v, e) { const off = !test(v), changed = off !== e.off; e.off = off; return changed; },
});

small("npn", "NPN transistor", {}, 48, 30, "#1f2937", "#fff", (x, y) => text(x, y, "2N2222", { size: 8, fill: "#fff" }), (p, n, add) => {
  add({ a: n("B"), b: n("E"), g: 0.001, vf: 0.7 });
  add({ a: n("B"), b: n("E"), g: 1e-6 });
  add(conduct(n("C"), n("E"), (v) => v(n("B")) - v(n("E")) > 0.65, 1));
});
part("diode", "Diode 1N4007", {
  draw: () => `<path d="M0 0H48" stroke="#9aa1a8" stroke-width="2.5"/>${rect(8, -7, 32, 14, "#18191c", 'rx="2"')}${rect(32, -7, 5, 14, "#d8dde2")}${
    text(2, -8, "A", { size: 8 })}${text(46, -8, "K", { size: 8 })}`,
  stamp: (p, n, add) => add({ a: n("A"), b: n("K"), g: 1, vf: 0.7 }),
});
small("cap", "Capacitor", {}, 34, 42, "#23408e", "#fff", (x, y) => rect(x + 9, y - 21, 5, 42, "#d8dde6") + text(x - 3, y, "100µF", { size: 7, fill: "#fff" }));
const varying = (id, label, colour, symbol, ohms) => small(id, label, { pos: 50 }, 32, 30, colour, "#14265c",
  (x, y) => text(x, y, symbol, { size: 11 }), (p, n, add) => add({ a: n("1"), b: n("2"), g: 1 / ohms(p.pos / 100) }));
varying("ldr", "Light sensor (LDR)", "#e6b980", "☀", (k) => 200 + 20000 * (1 - k) ** 2);
varying("ntc", "Thermistor", "#8fb996", "°C", (k) => 1000 + 19000 * (1 - k));

// Brightness of each RGB colour from 0 to 1.
export const rgbLevels = (tag) => ["R", "G", "B"].map((k) => Math.min(1, Math.max(0, tag(k)) / 0.02));
small("rgb", "RGB LED", {}, 64, 38, "#e8eef2", "#14265c", (x, y, live) => {
  const [r, g, b] = rgbLevels(live?.tag || (() => 0)), top = Math.max(r, g, b);
  const c = top > 0.005 ? `rgb(${[r, g, b].map((v) => Math.round(255 * (0.25 + 0.75 * v))).join(" ")})` : "#fff";
  return (top > 0.005 ? `<circle cx="${x}" cy="${y - 4}" r="${14 + top * 12}" fill="${c}" opacity=".4"/>` : "") + circle(x, y - 4, 10, c);
}, (p, n, add) => [["R", 2], ["G", 2.2], ["B", 3]].forEach(([k, vf]) => add({ a: n(k), b: n("C"), g: 0.1, vf, tag: k })));

// ---- Parts for the table, drawn at the real size of their 3D model

const area = (id) => { const [x0, y0, x1, y1] = PART_MAP[id].box.map((v) => v * PX); return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }; };
const LEAD = { "+": "#d32f2f", "-": "#202124", GND: "#6d4c41", VCC: "#d32f2f", SIG: "#f57c00" };
const leads = (id, y) => pinsOf({ type: id }).map((q) => `<path d="M${q.x} ${q.y}V${y}" stroke="${LEAD[q.n] || "#9aa1a8"}" stroke-width="4"/>`).join("");
const signs = (id) => pinsOf({ type: id }).map((q, i, all) => text(q.x + (i === all.length - 1 && q.x >= 0 ? 10 : -10), q.y + 16, q.n === "-" ? "−" : q.n, { size: 11 })).join("");

part("bat", "4×AA battery", {
  draw() {
    const a = area("bat"), cell = a.h / 4;
    return rect(a.x, a.y, a.w, a.h, "#17191c", 'rx="8"') + [0, 1, 2, 3].map((i) => {
      const y = a.y + i * cell + 4, right = i % 2, h = cell - 8, x = a.x + 26, w = a.w - 52;
      return rect(x, y, w, h, "#c8ccd1", 'rx="10"') + rect(right ? x + w / 3 : x, y, w * 2 / 3, h, "#c87f2d", 'rx="6"')
        + rect(right ? x - 9 : x + w, y + h / 2 - 10, 9, 20, "#dde1e5") + text(x + (right ? w * 0.67 : w * 0.33), y + h / 2 + 6, "AA 1.5 V", { size: 17, fill: "#111" })
        + text(x + (right ? w / 6 : w * 5 / 6), y + h / 2 + 9, "+", { size: 26, fill: "#b91c1c" });
    }).join("") + pinsOf({ type: "bat" }).map((q) => `<path d="M${a.x + a.w} ${q.y}H${q.x}" stroke="${LEAD[q.n]}" stroke-width="5"/>`).join("")
      + text(-14, -8, "+", { size: 16 }) + text(-14, 21.31 * PX - 8, "−", { size: 16 });
  },
  stamp: (p, n, add) => add({ a: n("+"), b: n("-"), g: 1 / 1.2, j: 6 / 1.2 }),
});
part("bat9", "9V battery", {
  draw() {
    const a = area("bat9");
    return leads("bat9", a.y) + rect(a.x, a.y, a.w, a.h, "#17191c", 'rx="6"') + rect(a.x, a.y + 14, a.w, a.h * 0.32, "#c87f2d")
      + text(a.cx, a.cy + 60, "9 V", { size: 44, fill: "#fff" }) + text(-12, 16, "+", { size: 14 }) + text(28, 16, "−", { size: 14 });
  },
  stamp: (p, n, add) => add({ a: n("+"), b: n("-"), g: 1 / 2, j: 4.5 }),
});
part("motor", "DC motor (gear motor)", {
  draw(p, i = 0) {
    const a = area("motor"), y = 45 * PX;
    return rect(-5.5 * PX, 3, 19 * PX, a.y, "#8b9098", 'rx="8"') + rect(a.x, a.y, a.w, a.h, "#f2b51d", 'rx="6" stroke="#0004"')
      + rect(a.x + a.w, y - 14, 20, 28, "#23252a") + rect(a.x + a.w + 20, y - 8, 22 * PX, 16, "#8b9098")
      + circle(a.cx, a.cy + 18, 46, "#e9a90f") + cross(a.cx, a.cy + 18, 34, Math.abs(i) > 0.02, Math.sign(i)) + signs("motor");
  },
  stamp: load("+", "-", 40),
});
part("vib", "Vibration motor", {
  draw(p, i = 0) {
    const a = area("vib"), y = a.y + a.h + 18;
    return leads("vib", a.y) + rect(a.x, a.y, a.w, a.h, "#a7aeb7", 'rx="6" stroke="#0005"')
      + `<g><path d="M${a.cx - 20} ${y}a20 20 0 0 1 40 0Z" fill="#d4a94a"/>${Math.abs(i) > 0.02
        ? `<animateTransform attributeName="transform" type="rotate" from="0 ${a.cx} ${y}" to="${Math.sign(i) * 360} ${a.cx} ${y}" dur="0.6s" repeatCount="indefinite"/>` : ""}</g>` + signs("vib");
  },
  stamp: load("+", "-", 80),
});
part("fan", "DC fan", {
  draw(p, i = 0) {
    const a = area("fan");
    return leads("fan", a.y) + rect(a.x, a.y, a.w, a.h, "#18191c", 'rx="10"') + circle(a.cx, a.cy, a.w / 2 - 10, "#e8eefb")
      + `<g>${[0, 1, 2, 3, 4, 5, 6].map((k) => `<path d="M${a.cx} ${a.cy}l14 -96q30 -4 40 22Z" fill="${k ? "#475569" : "#ffc41f"}" transform="rotate(${k * 51.43} ${a.cx} ${a.cy})"/>`).join("")}${Math.abs(i) > 0.02
        ? `<animateTransform attributeName="transform" type="rotate" from="0 ${a.cx} ${a.cy}" to="${Math.sign(i) * 360} ${a.cx} ${a.cy}" dur="0.6s" repeatCount="indefinite"/>` : ""}</g>`
      + circle(a.cx, a.cy, 28, "#334155") + signs("fan");
  },
  stamp: load("+", "-", 60),
});
part("pump", "Water pump", {
  draw(p, i = 0) {
    const a = area("pump"), on = i > 0.02;
    return leads("pump", a.y) + rect(a.x, a.y, a.w, a.h, "#e8ecef", 'rx="14" stroke="#0004"') + rect(a.x, a.y + a.h * 0.72, a.w, a.h * 0.28, "#1e6fb8", 'rx="8"')
      + circle(a.cx + 50, a.y + a.h * 0.86, 22, on ? "#29b6f6" : "#164f85") + text(a.cx, a.cy - 6, on ? "PUMPING" : "PUMP", { size: 22 }) + signs("pump");
  },
  stamp: load("+", "-", 30),
});
part("servo", "Servo SG90", {
  draw(p, i, live) {
    const a = area("servo"), y = 39.8 * PX, turn = 180 - (live?.angle ?? 90);
    return leads("servo", a.y) + rect(a.x, 18.3 * PX, a.w, 32.4 * PX, "#1e88e5", 'rx="5"') + rect(a.x, a.y, a.w, a.h, "#1976d2") + text(a.cx, a.y + 22, "SG90", { size: 15, fill: "#fff" })
      + `<g transform="translate(${a.cx} ${y}) rotate(${turn})">${rect(0, -12, 112, 24, "#eeeae0", 'rx="12" stroke="#0005"')}${circle(0, 0, 22, "#eeeae0")}${circle(0, 0, 6, "#18191c")}</g>`
      + pinsOf({ type: "servo" }).map((q) => upright(q.x + 4, 58, q.n, "end", "#14265c")).join("");
  },
  stamp: load("VCC", "GND", 500),
});
part("l298", "L298N motor driver", {
  draw() {
    const a = area("l298"), side = (n) => /OUT/.test(n);
    return rect(a.x, a.y, a.w, a.h, "#c62828", 'rx="6"') + rect(a.cx - 75, a.cy - 4, 150, 62, "#18191c") + text(a.cx, a.cy + 38, "L298N", { size: 24, fill: "#fff" })
      + rect(-13 * PX, 1, 16 * PX, 46, "#1e88e5", 'rx="4"') + rect(a.x + 2, 13 * PX, 46, 11 * PX, "#1e88e5", 'rx="4"') + rect(a.x + a.w - 48, 13 * PX, 46, 11 * PX, "#1e88e5", 'rx="4"')
      + rect(-33.9 * PX, 10, 15 * PX, 22, "#18191c") + pinsOf({ type: "l298" }).map((q) => side(q.n)
        ? text(q.x + (q.x > 0 ? -12 : 12), q.y + 4, q.n, { size: 11, fill: "#fff", anchor: q.x > 0 ? "end" : "start" })
        : /IN/.test(q.n) ? upright(q.x + 3, q.y + 16, q.n, "end") : text(q.x, 30, q.n, { size: 11, fill: "#fff" })).join("");
  },
  stamp(p, n, add) {
    add({ a: n("12V"), b: n("GND"), g: 1 / 1000 });
    for (let k = 1; k < 5; k++) add({ a: n(`IN${k}`), b: n("GND"), g: 1e-5 });
    for (let k = 1; k < 5; k++) {
      add({
        a: n(`OUT${k}`), b: n("GND"), g: 0.5,
        ctl(v, e) {
          const s = v(n("12V")) - v(n("GND")), on = s >= 4;
          const j = on && v(n(`IN${k}`)) - v(n("GND")) > 2 ? (s - 1.5) * 0.5 : 0;
          const changed = e.off === on || Math.abs((e.j || 0) - j) > 0.001;
          e.off = !on;
          e.j = j;
          return changed;
        },
      });
    }
  },
});
part("relay", "Relay module 5V", {
  draw(p, i, live) {
    const a = area("relay"), on = live?.on;
    return rect(a.x, a.y, a.w, a.h, "#0d47a1", 'rx="5"') + rect(a.cx - 52, a.y + 32, 118, 98, "#1976d2", 'rx="4"') + text(a.cx + 7, a.cy - 6, "RELAY 5V", { size: 17, fill: "#fff" })
      + text(a.cx + 7, a.cy + 22, on ? "ON: COM–NO" : "OFF: COM–NC", { size: 13, fill: on ? "#ffc41f" : "#cfe3ff" }) + circle(a.x + 60, a.y + 16, 6, on ? "#ff3b30" : "#551111")
      + rect(a.x + a.w - 52, a.y + 26, 50, 112, "#0b6b45", 'rx="3"') + pinsOf({ type: "relay" }).map((q) => q.x < 9
        ? `<path d="M${q.x} ${q.y}H${a.x + 8}" stroke="#d4af37" stroke-width="4"/>` + text(a.x + 12, q.y + 4, q.n, { size: 10, fill: "#fff", anchor: "start" })
        : text(q.x - 12, q.y + 4, q.n, { size: 11, fill: "#fff", anchor: "end" })).join("");
  },
  // Like the BuxinBlox relay module, it turns on when IN is LOW. An open IN stays HIGH.
  stamp(p, n, add) {
    const on = (v) => v(n("VCC")) - v(n("GND")) >= 4.5 && v(n("IN")) - v(n("GND")) < 1;
    add({ a: n("VCC"), b: n("GND"), g: 1 / 500 });
    add(driven(n, "IN", 1e-5, 1, (s) => Math.min(s, 3.3)));
    add(conduct(n("COM"), n("NO"), on, 20, "NO"));
    add(conduct(n("COM"), n("NC"), (v) => !on(v), 20, "NC"));
  },
});
part("lcd", "LCD 16×2 (I2C)", {
  draw(p, i = 0, live) {
    const a = area("lcd"), lit = i > 0.001 && live?.screen?.backlight !== false;
    const row = (s, k) => `<text x="${a.x + 62}" y="${a.cy - 8 + k * 32}" xml:space="preserve" textLength="${a.w - 124}" fill="#eaf4ff" font-family="Consolas,monospace" font-size="29">${
      s.padEnd(16).slice(0, 16).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]))}</text>`;
    return rect(a.x, a.y, a.w, a.h, "#0b6b45", 'rx="5"') + rect(a.x + 27, a.cy - 72, a.w - 54, 144, "#18191c", 'rx="4"') + rect(a.x + 50, a.cy - 45, a.w - 100, 90, lit ? "#1f5fe0" : "#14284f")
      + (i > 0.001 ? (live?.screen?.lines || []).map((s, k) => (s ? row(s, k) : "")).join("") : "")
      + pinsOf({ type: "lcd" }).map((q) => `<path d="M${q.x} ${q.y}H${a.x + 4}" stroke="#d4af37" stroke-width="4"/>` + text(a.x + 7, q.y + 4, q.n, { size: 9, fill: "#fff", anchor: "start" })).join("");
  },
  stamp: load("VCC", "GND", 200),
});

// ---- Sensors. In the breadboard they stand on their pins, and on the table they face the student.

const lamp = (i) => (i > 0.001 ? "#33ff66" : "#225533");
// outputs: signal pins that the sensor drives. Each one gives a voltage from the chosen values and the supply.
function sensor(id, label, colour, w, h, face, { ohms = 330, outputs = {} } = {}) {
  part(id, label, {
    draw(p, i = 0, live) {
      const pins = pinsOf(p), c = spanOf(p) / 2, table = !live?.seated;
      const a = table ? area(id) : { x: c - w / 2, y: -h - 8, w, h, cx: c, cy: -8 - h / 2 };
      const scale = table ? Math.min(a.w / w, a.h / h) : 1;
      return pins.map((q) => `<path d="M${q.x} 0V${table ? a.y + 2 : -10}" stroke="#d4af37" stroke-width="3"/>`).join("") + rect(a.x, a.y, a.w, a.h, colour, 'rx="4" stroke="#0007"')
        + `<g transform="translate(${a.cx} ${a.cy}) scale(${scale})">${face(a.h / scale)}</g>` + circle(a.x + a.w - 8, table ? a.y + a.h - 8 : a.y + 7, 3.5, lamp(i))
        + pins.map((q) => (table ? upright(q.x + 3, a.y + 5, pinLabel(id, q.n), "end") : text(q.x, -11, pinLabel(id, q.n), { size: 5.5, fill: "#fff" }))).join("");
    },
    stamp(p, n, add, reading) {
      load("VCC", "GND", ohms)(p, n, add);
      for (const [pin, volts] of Object.entries(outputs)) add(driven(n, pin, 0.001, 3, (supply) => volts(reading(p), supply)));
    },
  });
}
sensor("sonar", "Ultrasonic HC-SR04", "#1557a6", 110, 40, () => [-27, 27].map((d) => circle(d, 2, 16, "#cfd3d8") + circle(d, 2, 11, "#333")).join(""));
sensor("dht", "DHT11 temperature", "#17191c", 56, 58, () => rect(-21, -20, 42, 42, "#2b7fd4", 'rx="3"') + [-13, -4, 5, 14].map((d) => `<path d="M-16 ${d}h32" stroke="#0d2d50" stroke-width="4"/>`).join(""), { outputs: { DATA: (r, supply) => supply } });
sensor("pir", "PIR motion sensor", "#2e7d32", 68, 50, () => circle(0, 2, 21, "#f2f4f6") + circle(0, 2, 12, "#e2e6ea"), { outputs: { OUT: (r, supply) => (r.motion ? Math.min(3.3, supply) : 0) } });
sensor("ir", "IR obstacle sensor", "#0d47a1", 54, 50, (h) => circle(-10, h / 2 - 14, 8, "#eee") + circle(10, h / 2 - 14, 8, "#111"), { outputs: { OUT: (r, supply) => (r.near ? 0 : supply) } });
sensor("gas", "Gas sensor MQ-2", "#1557a6", 70, 62, () => circle(0, 2, 23, "#9aa1a8") + circle(0, 2, 17, "#6b737c"), {
  ohms: 150, outputs: { AO: (r, supply) => (r.gas || 0) / 100 * supply, DO: (r, supply) => (r.gas >= 40 ? 0 : supply) },
});
sensor("soil", "Soil moisture", "#17191c", 46, 80, (h) => `<path d="M-12 ${-h / 2 + 34}h24" stroke="#fff"/>` + text(0, -h / 2 + 29, "SOIL v1.2", { size: 7, fill: "#fff" }), { outputs: { AO: (r) => 3 - 1.8 * (r.moisture ?? 50) / 100 } });
sensor("oled", "OLED display 0.96\"", "#0d47a1", 70, 64, () => rect(-31, -14, 62, 38, "#050608"), { ohms: 250 });

// ---- Boards, with the pin order printed on the BuxinBlox models

const ESP_GPIO = { D23: 23, D22: 22, D21: 21, D19: 19, D18: 18, D5: 5, TX2: 17, RX2: 16, D4: 4, D2: 2, D15: 15, D32: 32, D33: 33, D25: 25, D26: 26, D27: 27, D14: 14, D12: 12, D13: 13, D34: 34, D35: 35, VP: 36, VN: 39, TX0: 1, RX0: 3 };
const ANALOG = Object.fromEntries([0, 1, 2, 3, 4, 5].map((n) => [`A${n}`, 14 + n]));
const DIGITAL = Object.fromEntries([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((n) => [`D${n}`, n]));
const UNO_GPIO = { ...DIGITAL, ...ANALOG, D0: 0, D1: 1 }, NANO_GPIO = { ...DIGITAL, ...ANALOG, RX0: 0, TX1: 1 };
const sideLabels = (id, far) => pinsOf({ type: id }).map((q) => text(q.x ? far - 11 : 11, q.y + 3, pinLabel(id, q.n), { size: 8.5, fill: "#fff", anchor: q.x ? "end" : "start" })).join("");
const strips = (far, h) => [-6, far - 6].map((x) => rect(x, -8, 12, h, "#050505")).join("");
const usb = (x, y, w, h, on) => rect(x, y, w, h, "#c9ced3", 'rx="3" stroke="#777"') + text(x + w / 2, y + h / 2 + 4, on ? "USB ✓" : "USB", { size: 11 });
const powerDot = (x, y, on) => circle(x, y, 4, on ? "#ff3b30" : "#5b1d1d");
const pinDot = (x, y, on) => circle(x, y, 4, on ? "#38bdf8" : "#17384d");

part("esp", "ESP32", {
  defaults: { usb: false },
  board: { gpio: ESP_GPIO, high: 3.3, vmax: 3.6, min: 4.5, rec: 4.5, rails: { "3V3": 3.3 }, usbPin: "VIN" },
  draw(p, i, live) {
    const a = area("esp");
    return rect(a.x, a.y, a.w, a.h, "#15191d", 'rx="8" stroke="#000"') + strips(160, 240) + rect(42, a.y + 6, 76, 22, "#20262c")
      + `<path d="M48 ${a.y + 24}v-14h9v14h9v-14h9v14h9v-14h9v14h9v-14h9" fill="none" stroke="#c9a24a" stroke-width="3"/>` + rect(42, -20, 76, 92, "#c3c8cd", 'rx="3" stroke="#888"')
      + text(80, 14, "ESP32", { size: 15, fill: "#333" }) + text(80, 30, "WROOM-32", { size: 9, fill: "#333" }) + rect(62, 96, 32, 32, "#0b0b0b", 'stroke="#555"') + text(78, 115, "CP2102", { size: 7, fill: "#aaa" })
      + powerDot(62, 150, live?.powered) + pinDot(98, 150, live?.high?.(2)) + [["EN", 50], ["BOOT", 110]].map(([t, x]) => rect(x - 10, 184, 20, 18, "#c9ced3", 'rx="2"') + circle(x, 193, 5, "#222") + text(x, 180, t, { size: 8, fill: "#fff" })).join("")
      + usb(55, a.y + a.h - 42, 50, 46, p.usb) + sideLabels("esp", 160);
  },
});
part("nano", "Arduino Nano", {
  defaults: { usb: false },
  board: { gpio: NANO_GPIO, readOnly: { A6: 20, A7: 21 }, high: 5, vmax: 5.5, min: 6, rec: 7, rails: { "5V": 5, "3V3": 3.3 }, direct: "5V" },
  draw(p, i, live) {
    const a = area("nano");
    return rect(a.x, a.y, a.w, a.h, "#1565a8", 'rx="6" stroke="#034"') + strips(96, 240) + usb(24, a.y - 6, 48, 42, p.usb) + rect(33, 88, 30, 30, "#111", 'transform="rotate(45 48 103)"')
      + text(48, 106, "328P", { size: 8, fill: "#ccc" }) + text(48, 152, "NANO", { size: 13, fill: "#fff" }) + circle(48, 184, 8, "#ddd") + powerDot(38, 210, live?.powered) + pinDot(58, 210, live?.high?.(13)) + sideLabels("nano", 96);
  },
});
part("uno", "Arduino Uno", {
  defaults: { usb: false },
  board: { gpio: UNO_GPIO, high: 5, vmax: 5.5, min: 6, rec: 7, rails: { "5V": 5, "3V3": 3.3 }, direct: "5V" },
  draw(p, i, live) {
    const a = area("uno"), y = 48.26 * PX;
    return rect(a.x, a.y, a.w, a.h, "#00878f", 'rx="8" stroke="#045"') + usb(-160, 44, 92, 76, p.usb) + rect(-138, 238, 84, 56, "#161616", 'rx="4"') + rect(60, 188, 220, 58, "#111", 'rx="4"')
      + text(170, 222, "ATMEGA328P", { size: 13, fill: "#bbb" }) + text(110, 118, "ARDUINO", { size: 26, fill: "#fff" }) + text(110, 152, "UNO", { size: 30, fill: "#fff" }) + circle(-90, 20, 12, "#c62828")
      + rect(-8, -8, 160, 16, "#111") + rect(162, -8, 128, 16, "#111") + rect(50, y - 8, 128, 16, "#111") + rect(194, y - 8, 96, 16, "#111") + powerDot(262, 96, live?.powered) + text(262, 112, "ON", { size: 8, fill: "#fff" })
      + pinDot(20, 74, live?.high?.(13)) + text(20, 90, "L", { size: 8, fill: "#fff" }) + pinsOf({ type: "uno" }).map((q) => upright(q.x + 3, q.y ? q.y - 13 : 13, pinLabel("uno", q.n).replace(/^D(\d)/, "$1"), q.y ? "start" : "end")).join("");
  },
});