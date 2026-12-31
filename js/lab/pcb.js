import { PARTS } from "./parts.js";
import { pinLabel, pinsOf } from "./part-map.js";
import { symbol } from "./symbols.js";
import { joined } from "./sim.js";

// Draws the PCB map and the circuit symbols. Pads come from the part pins and connections from the breadboard circuit.
// Each layout is saved with the circuit, in `state.pcb` or `state.sch`.
export function createPcb(api, sch = false) {
  const K = sch ? "sch" : "pcb";
  let sel = null, pads = [], traces = [];
  const state = () => api.state()[K] || { pos: {}, tr: {} };
  const edit = (f) => api.change(() => { const s = api.state(); s[K] ||= { pos: {}, tr: {} }; f(s[K], s); });
  const spot = (p) => state().pos[p.id] || { x: p.x, y: p.y, r: 0 };
  const turn = (x, y, r) => [[x, y], [-y, x], [-x, -y], [y, -x]][r];
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function build() {
    const S = api.state(), { net } = joined(S, api.terminals());
    pads = [];
    for (const p of S.parts) {
      const o = spot(p);
      for (const q of pinsOf(p)) {
        const key = `P${p.id}.${q.n}`, [x, y] = turn(q.x, q.y, o.r);
        pads.push({ key, part: p, n: pinLabel(p.type, q.n), x: o.x + x, y: o.y + y, net: net(key) });
      }
    }
    const nets = {};
    pads.forEach((d) => (nets[d.net] ||= []).push(d));
    traces = [];
    // Joins each net with the shortest next connection.
    for (const [id, list] of Object.entries(nets)) {
      const done = [list.shift()];
      while (list.length) {
        let best;
        for (const a of done) for (const b of list) { const d = dist(a, b); if (!best || d < best.d) best = { a, b, d }; }
        list.splice(list.indexOf(best.b), 1);
        done.push(best.b);
        const key = [best.a.key, best.b.key].sort().join("|"), o = state().tr[key] || {};
        traces.push({ user: !!o.m, id: key, net: id, a: best.a, b: best.b, m: o.m || { x: (best.a.x + best.b.x) / 2, y: (best.a.y + best.b.y) / 2 }, layer: o.layer || "top" });
      }
    }
  }

  const cross = (a, b, c, d) => {
    const s = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
    return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0;
  };
  function crossings() {
    let n = 0;
    const seg = (t) => [[t.a, t.m], [t.m, t.b]];
    traces.forEach((t, i) => traces.slice(i + 1).forEach((u) => {
      if (t.net !== u.net && t.layer === u.layer && seg(t).some((x) => seg(u).some((y) => cross(...x, ...y)))) n++;
    }));
    return n;
  }
  const area = () => {
    const xs = [...pads.map((d) => d.x), ...traces.map((t) => t.m.x)], ys = [...pads.map((d) => d.y), ...traces.map((t) => t.m.y)];
    if (!xs.length) return { x: 0, y: 0, w: 1000, h: 420 };
    const x = Math.min(...xs) - 80, y = Math.min(...ys) - 80;
    return { x, y, w: Math.max(...xs) - x + 80, h: Math.max(...ys) - y + 80 };
  };

  function symbols(drag) {
    let h = "";
    const side = (d) => { const x = pads.filter((q) => q.part === d.part).map((q) => q.x); return d.x < (Math.min(...x) + Math.max(...x)) / 2 ? -14 : 14; };
    const lane = (t) => {
      if (t.user) return t.m.x;
      const p = side(t.a), q = side(t.b), a = t.a.x + p, b = t.b.x + q;
      return p < 0 && q < 0 ? Math.min(a, b) : p > 0 && q > 0 ? Math.max(a, b) : (a + b) / 2;
    };
    for (const t of traces) {
      h += `<path data-tr="${t.id}" d="M${t.a.x} ${t.a.y}H${lane(t)}V${t.b.y}H${t.b.x}" fill="none" stroke="${sel?.trace === t.id ? "#ff8a00" : "#14265c"}" stroke-width="2.5"/>`;
    }
    for (const p of api.state().parts) {
      const o = spot(p);
      h += `<g data-f="${p.id}" transform="translate(${o.x} ${o.y}) rotate(${o.r * 90})">${symbol(p, api.current(p), sel?.part === p.id ? "#0a73e8" : "#14265c")}</g>`;
    }
    for (const d of pads) h += `<circle cx="${d.x}" cy="${d.y}" r="3.5" fill="#fff" stroke="#c0392b" stroke-width="1.5"/>`;
    if (drag?.from) h += `<path d="M${drag.from.x} ${drag.from.y}L${drag.x} ${drag.y}" stroke="#888" stroke-dasharray="5"/>`;
    return { svg: h, box: area(), msg: api.state().parts.length ? "Circuit symbols: drag symbols to arrange them. Drag from one pin circle to another to connect." : "Add a part to see its symbol." };
  }

  function board(drag) {
    const a = area();
    let h = `<rect x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" rx="14" fill="#0f5a34"/>`;
    for (const p of api.state().parts) {
      const d = pads.filter((q) => q.part === p), xs = d.map((q) => q.x), ys = d.map((q) => q.y);
      const x = Math.min(...xs) - 14, y = Math.min(...ys) - 14, o = spot(p);
      h += `<g data-f="${p.id}"><rect x="${x}" y="${y}" width="${Math.max(...xs) - x + 14}" height="${Math.max(...ys) - y + 14}" rx="5" fill="#ffffff14" stroke="${sel?.part === p.id ? "#ffd400" : "#e8f5e9"}" stroke-width="1.5"/><text x="${x}" y="${y - 4}" font-size="10" fill="#e8f5e9">${PARTS[p.type].label}</text></g>`;
      if (!PARTS[p.type].board) h += `<g pointer-events="none" opacity=".85" transform="translate(${o.x} ${o.y}) rotate(${o.r * 90})">${symbol(p, 0, "#fff")}</g>`;
    }
    for (const t of [...traces].sort((q) => (q.layer === "top" ? 1 : -1))) {
      h += `<path data-tr="${t.id}" d="M${t.a.x} ${t.a.y}L${t.m.x} ${t.m.y}L${t.b.x} ${t.b.y}" fill="none" stroke="${sel?.trace === t.id ? "#ffd400" : t.layer === "top" ? "#e0663c" : "#4a90e2"}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    for (const d of pads) h += `<circle cx="${d.x}" cy="${d.y}" r="5" fill="#e7c15a"/><circle cx="${d.x}" cy="${d.y}" r="2" fill="#222"/><text x="${d.x + 6}" y="${d.y + 3}" font-size="7" fill="#fff" pointer-events="none">${d.n}</text>`;
    if (drag?.from) h += `<path d="M${drag.from.x} ${drag.from.y}L${drag.x} ${drag.y}" stroke="#fff" stroke-dasharray="5"/>`;
    const c = crossings();
    return {
      svg: h, box: a,
      msg: `PCB map: ${traces.length} connections. ${c ? `${c} crossing(s) on the same layer: move a part, bend a trace or change its layer.` : "No crossings."}\nDrag parts and traces. Drag pad to pad to connect.`,
    };
  }

  function down(q, target, reach = 8) {
    const near = (at) => pads.map((d) => ({ d, far: dist(d, at) })).filter((x) => x.far < reach).sort((a, b) => a.far - b.far)[0]?.d;
    const pad = near(q), tr = target.closest?.("[data-tr]"), fp = target.closest?.("[data-f]");
    if (pad) {
      const g = {
        kind: "pcb", from: pad, x: q.x, y: q.y,
        move: (to) => Object.assign(g, { x: to.x, y: to.y }),
        up(to) {
          const b = near(to);
          if (b && b.net !== pad.net) api.change(() => api.state().wires.push({ a: pad.key, b: b.key, color: "#dd2222", bend: null }));
        },
      };
      return g;
    }
    if (tr) {
      const id = tr.dataset.tr;
      sel = { trace: id };
      return {
        kind: "pcb",
        move(to) { if (traces.some((t) => t.id === id)) api.preview(K, (s) => { s.tr[id] = { ...s.tr[id], m: { x: to.x, y: to.y } }; }); },
        up: () => api.done(),
      };
    }
    if (fp) {
      const p = api.state().parts.find((x) => String(x.id) === fp.dataset.f), o = spot(p), dx = q.x - o.x, dy = q.y - o.y;
      sel = { part: p.id };
      return {
        kind: "pcb",
        move: (to) => api.preview(K, (s) => {
          s.pos[p.id] = { ...o, x: to.x - dx, y: to.y - dy };
          for (const k in s.tr) if (k.includes(`P${p.id}.`)) delete s.tr[k].m;
        }),
        up: () => api.done(),
      };
    }
    sel = null;
    return null;
  }

  const selected = () => api.state().parts.find((p) => p.id === sel?.part);
  return {
    render(drag) { build(); return sch ? symbols(drag) : board(drag); },
    down,
    panel() {
      if (sel?.trace) return `<b>Connection</b><div class="lab-row">${sch ? "" : '<button class="sm" data-c="PLayer">Top / bottom layer</button>'}<button class="sm danger" data-c="PDelete">Delete</button></div>`;
      if (sel?.part) return `<b>${sch ? "Symbol" : "Footprint"}</b><div class="lab-row"><button class="sm" data-c="PRotate">Rotate 90°</button></div>`;
      return "";
    },
    part: selected,
    clear() { sel = null; },
    rotate() { const p = selected(); if (p) edit((s) => { const o = spot(p); s.pos[p.id] = { ...o, r: (o.r + 1) % 4 }; }); },
    layer() { const t = traces.find((x) => x.id === sel?.trace); if (t) edit((s) => { s.tr[t.id] = { ...s.tr[t.id], layer: t.layer === "top" ? "bottom" : "top" }; }); },
    remove() {
      const t = traces.find((x) => x.id === sel?.trace);
      if (!t) return;
      const same = (w) => [w.a, w.b].sort().join("|") === t.id;
      if (!api.state().wires.some(same)) {
        api.say("This connection is made through breadboard holes. Delete its wire in the breadboard view.");
        return;
      }
      sel = null;
      edit((_, s) => { s.wires = s.wires.filter((w) => !same(w)); });
    },
  };
}