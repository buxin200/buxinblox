// The Breadboard Lab: wiring, circuit simulation, symbols, PCB map and 3D.
// Programs come from the shared programming page (js/workspace.js). circuit.js joins the two.
import { PARTS, VF } from "./parts.js";
import { HOLE as P, PART_MAP } from "./part-map.js";
import { holes, partName, seated, terminals } from "./sim.js";
import { createCircuit } from "./circuit.js";
import { convertProgram } from "./convert.js";
import { createPcb } from "./pcb.js";
import { LESSONS, empty, findSpot, footprint, freeNumber, isFree, oldProgram, part, readState, snap, wire } from "./state.js";
import { loadThree } from "../core/libs.js";
import { setupFullScreen } from "../ui/full-screen.js";
import { EMPTY_PROGRAM } from "../ui/flow-art.js";

const SAVE = "bbl-save"; // The Save button. The first lab used the same place.
const AUTO = "bb2-lab"; // Kept up to date while you work.
export const PROGRAM = "bb2-lab-program"; // The blocks and code, saved by the shared programming page.
const REPORT = "bb2-lab-report"; // Shown until the student closes it.
const BACKUP = "bb2-lab-backup", SAVE_BACKUP = "bb2-lab-save-backup"; // The originals of converted programs.
const VIEWS = [["board", "Breadboard"], ["symbols", "Symbols"], ["pcb", "PCB map"], ["3d", "3D view"]];
const COLOURS = { "#dd2222": "Red", "#111111": "Black", "#ee8800": "Orange", "#1565c0": "Blue" };
const mounts = new Map();

const read = (key) => { try { return localStorage.getItem(key); } catch (e) { return null; } };
const store = (key, text) => { try { localStorage.setItem(key, text); return true; } catch (e) { return false; } };

const page = `
  <div class="lab-bar panel">
    <select data-r="lesson" aria-label="Lessons"><option value="">Lessons…</option>${Object.keys(LESSONS).map((k) => `<option>${k}</option>`).join("")}</select>
    <div class="flow-switch lab-views" role="tablist" aria-label="View">${VIEWS.map(([id, name]) => `<button role="tab" data-view="${id}">${name}</button>`).join("")}</div>
    <div class="lab-tools">
      <button class="sm" data-c="Undo">Undo</button><button class="sm" data-c="Redo">Redo</button>
      <button class="sm" data-c="Save">Save</button><button class="sm" data-c="Load">Load</button><button class="sm" data-c="Reset">Clear circuit</button>
      <button class="sm" data-c="Out" aria-label="Zoom out">−</button><button class="sm" data-c="In" aria-label="Zoom in">+</button><button class="sm" data-c="Fit">Fit</button>
      <button class="sm" data-r="full" aria-pressed="false" title="Show the breadboard on the whole screen">⛶ Full screen</button>
    </div>
  </div>
  <div class="lab-side lab-left panel">
    <div class="lab-info" data-r="info" hidden></div>
    <b>Parts</b>
    <input data-r="find" type="search" placeholder="Search parts" aria-label="Search parts">
    <div class="lab-parts">${Object.entries(PARTS).map(([k, d]) => `<button draggable="true" data-add="${k}"><span data-thumb="${k}"></span>${d.label}</button>`).join("")}</div>
    <small>Click a part or drag it to the breadboard. Drag from hole to hole to make a wire.</small>
  </div>
  <div class="lab-main panel">
    <div class="lab-notice" role="status" hidden></div>
    <svg class="lab-svg" aria-label="Circuit"></svg>
    <svg class="lab-flow" aria-hidden="true"></svg>
    <div class="lab-3d" hidden></div>
    <div class="lab-msg" role="status"></div>
  </div>`;

export function mountBreadboardLab(box) {
  unmount(box);
  const ac = new AbortController();
  const on = (el, type, f, options = {}) => el.addEventListener(type, f, { ...options, signal: ac.signal });
  const root = document.createElement("div");
  root.className = "lab";
  root.innerHTML = page;
  box.append(root);
  const $ = (s) => root.querySelector(s);
  const svg = $(".lab-svg"), dots = $(".lab-flow"), info = $("[data-r=info]"), stage = $(".lab-3d"), message = $(".lab-msg");

  let S = empty(), past = [], future = [], area = [0, 0, 1000, 640];
  let view = "board", sel = null, drag = null, dnd = null, held = null;
  let sim = null, note = "", drawn = "", moving = "";
  let scene = null, opening = 0;
  const circuit = createCircuit({
    state: () => S,
    onPaint() { draw(); values(); },
    onStop(m) { circuit.host.stop(); note = m; },
  });
  const { angles } = circuit;
  // What the shared programming page needs to know about this project.
  const project = {
    id: "breadboard-lab", circuit, pinGroups: [],
    get hasBoard() { return circuit.hasBoard(); },
    config: { heading: "Breadboard Lab", title: "Breadboard Lab", pins: [], options: [] },
    blocks: { definitions: [], toolbox: [], example: EMPTY_PROGRAM(), get categories() { return circuit.categories(); } },
  };
  circuit.use(project);

  // ---- The program that belongs to the circuit

  const currentProgram = () => {
    if (circuit.host) return circuit.host.program();
    try { return JSON.parse(read(PROGRAM)) || EMPTY_PROGRAM(); } catch (e) { return EMPTY_PROGRAM(); }
  };
  function openProgram(program) {
    if (circuit.host) { circuit.host.load(program); return; }
    store(PROGRAM, JSON.stringify(program)); // The blocks are still loading and will open this program.
    project.blocks.example = program;
  }

  const snapState = () => JSON.stringify(S);
  const autosave = () => { if (!store(AUTO, snapState())) note = "This browser blocked saving. Your circuit will be lost when you leave."; };
  // An entry holds the program too when the change replaces it. Blocks have their own Undo.
  const commit = (before, program) => { past.push({ state: before, program }); if (past.length > 100) past.shift(); future = []; autosave(); };
  const change = (f) => { const before = snapState(); f(); circuit.touch(); commit(before); all(); };
  const currentOf = (o) => sim.els.find((e) => e.part === o || e.wire === o)?.i || 0;
  const api = {
    state: () => S,
    terminals: () => terminals(S),
    change,
    say(m) { note = m; draw(); },
    current: (p) => (sim.els.find((e) => e.part === p)?.i || 0),
    preview(k, f) { held ??= snapState(); S[k] ||= { pos: {}, tr: {} }; f(S[k]); },
    done() { if (held) { commit(held); held = null; } },
  };
  const pcb = createPcb(api), sch = createPcb(api, true);
  const alt = () => (view === "pcb" ? pcb : view === "symbols" ? sch : null);

  function load(state, { fitView = true } = {}) {
    circuit.host?.stop();
    drag = null;
    pcb.clear();
    sch.clear();
    note = state.note || "";
    S = readState(state);
    sel = null;
    circuit.touch();
    for (const id in angles) delete angles[id];
    all();
    if (fitView) fit();
  }

  // ---- Simulation

  const solve = () => { sim = circuit.sim(); };
  const angleOf = (p) => angles[p.id] ?? 90;
  const live = (p) => ({
    seated: seated(p), powered: p === sim.mcu && sim.powered, high: sim.high, angle: angleOf(p), on: sim.relay(p), screen: p.type === "lcd" ? circuit.screen(p) : null,
    tag: (tag) => sim.els.find((e) => e.part === p && e.tag === tag)?.i || 0,
  });

  // ---- Drawing

  const status = () => [note, ...sim.msg].filter(Boolean).join("\n") || (S.parts.length ? "✓ No problems found" : "Choose a lesson, or click a part to add it.");
  const say = (textNow) => { if (message.textContent !== textNow) message.textContent = textNow; };
  const LIVE = '<g class="lab-live"></g>';
  const nameOf = (key) => sim.T.find((t) => t.key === key)?.name || "?";
  const wireText = (w) => `${COLOURS[w.color] || "This"} wire: ${nameOf(w.a)} → ${nameOf(w.b)}`;

  const breadboard = (() => {
    let h = `<rect x="178.5" y="43" width="523" height="346" rx="8" fill="#f7f6f1" stroke="#bbb7aa" stroke-width="2"/><rect x="184" y="209" width="512" height="14" fill="#dcd9ce"/><path d="M184 108H696M184 324H696" stroke="#d6d3c8"/>`;
    const rail = (y, colour, sign) => `<path d="M206 ${y}H674" stroke="${colour}" stroke-width="2"/>${[196, 684].map((x) => `<text x="${x}" y="${y + 6}" fill="${colour}" font-size="15" text-anchor="middle">${sign}</text>`).join("")}`;
    h += rail(53, "#d22", "+") + rail(93, "#26c", "−") + rail(339, "#d22", "+") + rail(379, "#26c", "−");
    h += holes().map((t) => `<rect data-n="${t.node}" x="${t.x - 4}" y="${t.y - 4}" width="8" height="8" rx="1.5" fill="#2b2b2b" stroke="#c9c6bb" stroke-width="1.5"/>`).join("");
    for (let c = 0; c < 30; c++) if (!c || (c + 1) % 5 === 0) h += [119, 319].map((y) => `<text x="${208 + c * P}" y="${y}" font-size="8" fill="#666" text-anchor="middle">${c + 1}</text>`).join("");
    [..."jihgfedcba"].forEach((l, i) => { h += [192, 688].map((x) => `<text x="${x}" y="${83 + P * (i + (i < 5 ? 3 : 5))}" font-size="9" fill="#666" text-anchor="middle">${l}</text>`).join(""); });
    return h;
  })();

  const flow = (d, i) => Math.abs(i) > 1e-4
    ? `<path class="lab-dots" d="${d}" style="animation-duration:${Math.min(3, Math.max(0.15, 0.01 / Math.abs(i)))}s;animation-direction:${i > 0 ? "normal" : "reverse"}"/>` : "";

  function drawBoard() {
    const pos = Object.fromEntries(sim.T.map((t) => [t.key, t]));
    // Parts on the table come first, so parts and wires on the breadboard stay on top.
    const order = [...S.parts].sort((a, b) => !!PART_MAP[a.type].plug - !!PART_MAP[b.type].plug);
    let h = "", current = ""; // The moving dots have their own layer, so the breadboard is not painted again for them.
    for (const p of order) h += `<g data-p="${p.id}" class="${sel === p ? "lab-sel" : ""}" transform="translate(${p.x} ${p.y})">${PARTS[p.type].draw(p, currentOf(p), live(p))}</g>`;
    for (const p of S.parts) {
      if (p.type === "led") current += flow(p.flip ? `M${p.x + P} ${p.y}v-14h${-P}v14` : `M${p.x} ${p.y}v-14h${P}v14`, currentOf(p));
      else if (p.type === "res") current += flow(`M${p.x} ${p.y}h${(p.span || 4) * P}`, currentOf(p));
    }
    S.wires.forEach((w, k) => {
      const a = pos[w.a], b = pos[w.b];
      if (!a || !b) return;
      const m = w.bend || { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, d = `M${a.x} ${a.y}Q${m.x} ${m.y} ${b.x} ${b.y}`;
      h += `<path data-w="${k}" class="${sel === w ? "lab-sel" : ""}" d="${d}" fill="none" stroke="${w.color}" stroke-width="5" stroke-linecap="round"/>`;
      current += flow(d, currentOf(w));
    });
    h += sim.T.filter((t) => t.part).map((t) => `<circle data-n="${t.node}" cx="${t.x}" cy="${t.y}" r="4" fill="#e7b93c" stroke="#7a5c12" stroke-width=".7"/>`).join("");
    if (drag?.kind === "wire") h += `<path d="M${drag.a.x} ${drag.a.y}L${drag.x} ${drag.y}" stroke="#0a73e8" stroke-width="3" stroke-dasharray="5" pointer-events="none"/>`;
    // The breadboard itself never changes, and equal drawings keep their animation.
    if (!svg.querySelector(".lab-live")) { svg.innerHTML = `<g>${breadboard}</g>${LIVE}`; drawn = ""; }
    if (h !== drawn) svg.querySelector(".lab-live").innerHTML = drawn = h;
    if (current !== moving) dots.innerHTML = moving = current;
    say(sel?.a ? `${wireText(sel)}\n${status()}` : status());
  }

  function draw() {
    solve();
    if (view === "3d") {
      scene?.update(S, sim, angleOf);
      say([sel?.a ? wireText(sel) : "Drag to turn, scroll to zoom. Click a wire to see its connection.", note, ...sim.msg].filter(Boolean).join("\n"));
      return;
    }
    if (alt()) {
      const r = alt().render(drag);
      svg.innerHTML = r.svg;
      say([r.msg, ...(view === "symbols" ? sim.msg : []), note].filter(Boolean).join("\n"));
    } else drawBoard();
    setArea(...area);
  }

  // ---- Selected part or wire

  function inspect() {
    const other = alt();
    if (other) sel = other.part() || null;
    let h = "";
    if (sel?.a) h = `<b>Wire</b><p>${wireText(sel)}</p><div class="lab-row"><input type="color" data-f="color" value="${sel.color}" aria-label="Wire colour"><button class="sm danger" data-c="Delete">Delete</button></div>`;
    else if (sel) {
      const d = PARTS[sel.type];
      h = `<b>${partName(S, sel)}</b><div class="lab-row">${
        sel.type === "led" ? `<select data-f="color" aria-label="LED colour">${Object.keys(VF).map((c) => `<option ${c === sel.color ? "selected" : ""}>${c}</option>`).join("")}</select><button class="sm" data-c="Flip">Flip</button>`
          : sel.type === "res" ? `<label><input type="number" min="1" data-f="ohms" value="${sel.ohms}" aria-label="Resistance"> Ω</label>`
            : d.board ? `<button class="sm yellow" data-c="USB">${sel.usb ? "Unplug" : "Plug in"} USB</button>`
              : sel.type === "sw" ? `<button class="sm yellow" data-c="Press">Turn ${sel.down ? "off" : "on"}</button>`
                : "down" in sel ? `<button class="sm yellow" data-c="Press">${sel.down ? "Release" : "Press"}</button>`
                  : "pos" in sel ? `<input type="range" data-f="pos" value="${sel.pos}" aria-label="Position">` : ""
      }<button class="sm danger" data-c="Delete">Delete</button></div>`;
    }
    if (h) h += `<div data-r="val"></div>`;
    if (sel?.type === "lcd" && circuit.host) h += `<label>I2C address <select data-lcd>${["0x27", "0x3F"].map((a) => `<option ${a === circuit.host.address(sel) ? "selected" : ""}>${a}</option>`).join("")}</select></label>`;
    if (sel?.type === "oled") h += "<p>The simulator shows only the power of this display. There are no OLED blocks yet.</p>";
    if (other) h += other.panel();
    info.innerHTML = h;
    // Sensors have the same test controls as on the other pages.
    const controls = !other && sel?.type && circuit.host?.sensors.panel(circuit.mountOf(sel));
    if (controls) { controls.open = true; info.append(controls); }
    info.hidden = !h;
    values();
    scene?.select(sel);
  }
  function values() {
    const el = info.querySelector("[data-r=val]");
    if (!el || !sel) return;
    const e = sim.els.find((x) => x.part === sel || x.wire === sel);
    if (sel.type && PARTS[sel.type].board) el.textContent = sim.powered ? "Powered" : "Not powered";
    else if (sel.type === "servo") el.textContent = `Angle ${angleOf(sel)}°`;
    else if (e) el.textContent = `${Math.abs(sim.v(e.a) - sim.v(e.b)).toFixed(2)} V, ${(Math.abs(e.i) * 1000).toFixed(1)} mA`;
  }

  const all = () => { draw(); inspect(); circuit.host?.sync(); };

  // ---- Views and zoom

  const setArea = (x, y, w, h) => { area = [x, y, w, h]; for (const s of [svg, dots]) s.setAttribute("viewBox", area.join(" ")); };
  function fit() {
    if (view === "3d") { scene?.fit(); return; }
    if (alt()) {
      const { box: b } = alt().render();
      setArea(b.x - 20, b.y - 20, b.w + 40, b.h + 40 + b.h * 0.12);
      return;
    }
    let x0 = 178, y0 = 43, x1 = 702, y1 = 389;
    for (const p of S.parts) { const f = footprint(p); x0 = Math.min(x0, f.x0); y0 = Math.min(y0, f.y0); x1 = Math.max(x1, f.x1); y1 = Math.max(y1, f.y1); }
    // The message covers the lowest part of the drawing.
    setArea(x0 - 24, y0 - 24, x1 - x0 + 48, (y1 - y0) * 1.18 + 48);
  }
  function zoom(f, at = { x: area[0] + area[2] / 2, y: area[1] + area[3] / 2 }) {
    if (view === "3d") { scene?.zoom(f); return; }
    if (area[2] * f < 150 || area[2] * f > 8000) return;
    setArea(at.x - (at.x - area[0]) * f, at.y - (at.y - area[1]) * f, area[2] * f, area[3] * f);
  }

  async function open3d() {
    const mine = ++opening;
    stage.innerHTML = '<p class="lab-wait">Loading 3D…</p>';
    try {
      const [{ createLabScene }] = await Promise.all([import("./scene3d.js"), loadThree()]);
      if (mine !== opening || view !== "3d") return;
      stage.innerHTML = "";
      scene = createLabScene(stage, {
        onPick(what) { sel = what; draw(); inspect(); },
        onProblem(m) { note = m; draw(); },
      });
      root.scene3d = scene; // Lets tests read the scene.
      draw();
      scene.select(sel);
    } catch (e) {
      if (mine !== opening) return;
      stage.innerHTML = '<p class="lab-wait">3D could not load. Check your internet connection. The other views still work.</p>';
    }
  }
  function close3d() {
    opening++;
    scene?.close();
    scene = root.scene3d = null;
    stage.innerHTML = "";
  }
  function show(next) {
    if (next === view && sim) return;
    if (view === "3d") close3d();
    view = next;
    sel = drag = null;
    pcb.clear();
    sch.clear();
    svg.innerHTML = dots.innerHTML = moving = "";
    svg.toggleAttribute("hidden", view === "3d");
    stage.hidden = view !== "3d";
    root.dataset.view = view;
    root.querySelectorAll("[data-view]").forEach((b) => {
      if (b === root) return;
      b.classList.toggle("on", b.dataset.view === view);
      b.setAttribute("aria-selected", String(b.dataset.view === view));
    });
    all();
    fit();
    if (view === "3d") open3d();
  }

  // ---- Adding, wiring and moving

  function add(type, x, y) {
    if (PARTS[type].board && S.parts.some((p) => PARTS[p.type].board)) {
      note = "Only one controller board at a time. Delete the current one first.";
      draw();
      return;
    }
    note = "";
    const p = part(S.next, type, 0, 0, { no: freeNumber(S.parts, type) }), first = PARTS[type].home;
    if (x === undefined) {
      if (first) [p.x, p.y] = first;
      if (!first || !isFree(p, S.parts)) [p.x, p.y] = findSpot(p, S.parts);
    } else { p.x = x; p.y = y; snap(p); }
    change(() => { S.next++; S.parts.push(p); sel = p; });
    const f = footprint(p);
    if (f.x0 < area[0] || f.y0 < area[1] || f.x1 > area[0] + area[2] || f.y1 > area[1] + area[3]) fit();
    if (view === "3d") scene?.refit();
  }
  const point = (e) => { const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); return { x: q.x, y: q.y }; };
  // Fingers and small screens need a slightly larger target than half a hole.
  const reach = () => Math.min(7.9, Math.max(7, 7 / (svg.getScreenCTM()?.a || 1)));
  function near(q) {
    let best = null;
    for (const t of sim.T) { const d = Math.hypot(t.x - q.x, t.y - q.y); if (d < reach() && (!best || d < best.d - 0.01)) best = { t, d }; }
    return best?.t || null;
  }

  on(svg, "pointerdown", (e) => {
    if (e.button) return;
    const q = point(e), before = snapState();
    svg.setPointerCapture(e.pointerId);
    note = "";
    if (alt()) {
      sel = null;
      drag = alt().down(q, e.target, Math.max(8, 9 / (svg.getScreenCTM()?.a || 1))) || { kind: "pan", ...q };
      draw();
      inspect();
      return;
    }
    const t = near(q), w = e.target.closest("[data-w]"), g = e.target.closest("[data-p]");
    if (t) drag = { kind: "wire", a: t, ...q };
    else if (w) { sel = S.wires[w.dataset.w]; drag = { kind: "bend", before }; }
    else if (g) { sel = S.parts.find((p) => String(p.id) === g.dataset.p); drag = { kind: "part", dx: q.x - sel.x, dy: q.y - sel.y, before }; }
    else { sel = null; drag = { kind: "pan", ...q }; }
    draw();
    inspect();
  });
  on(svg, "pointermove", (e) => {
    const q = point(e);
    if (!drag) {
      if (alt()) return;
      const t = near(q);
      svg.querySelectorAll("[data-n]").forEach((c) => c.classList.toggle("lab-hi", !!t && c.dataset.n === t.node));
      svg.style.cursor = t ? "crosshair" : "default";
      say(t ? t.name : sel?.a ? `${wireText(sel)}\n${status()}` : status());
      return;
    }
    if (drag.kind === "pan") { setArea(area[0] + drag.x - q.x, area[1] + drag.y - q.y, area[2], area[3]); return; }
    if (drag.kind === "pcb") { drag.move(q); draw(); return; }
    if (drag.kind === "wire") { drag.x = q.x; drag.y = q.y; }
    else if (drag.kind === "bend") sel.bend = q;
    else { sel.x = q.x - drag.dx; sel.y = q.y - drag.dy; circuit.touch(); }
    drag.moved = true;
    draw();
  });
  const end = (e) => {
    const d = drag;
    drag = null;
    if (!d) return;
    if (d.kind === "pcb") { d.up(point(e)); draw(); inspect(); return; }
    if (d.kind === "wire") {
      const t = near(point(e));
      if (e.type === "pointerup" && t && t.key !== d.a.key) { change(() => S.wires.push(wire(d.a.key, t.key))); return; }
      sel = d.a.part || null;
    } else if (d.moved && d.before) {
      if (d.kind === "part") snap(sel);
      circuit.touch();
      commit(d.before);
      circuit.host?.sync();
    }
    draw();
    inspect();
  };
  on(svg, "pointerup", end);
  on(svg, "pointercancel", end);
  on(svg, "wheel", (e) => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.1 : 0.9, point(e)); }, { passive: false });

  // ---- Buttons

  function remove() {
    if (alt() && !sel) { alt().remove(); return; }
    if (!sel) return;
    drag = null; // Delete can be pressed while the mouse button is still down.
    change(() => {
      if (sel.a) S.wires = S.wires.filter((w) => w !== sel);
      else {
        const k = `P${sel.id}.`;
        S.parts = S.parts.filter((p) => p !== sel);
        S.wires = S.wires.filter((w) => !w.a.startsWith(k) && !w.b.startsWith(k));
      }
      sel = null;
    });
  }
  const travel = (from, to) => {
    if (!from.length) return;
    const entry = from.pop(), program = entry.program && currentProgram();
    to.push({ state: snapState(), program });
    load(JSON.parse(entry.state), { fitView: false });
    if (entry.program) openProgram(entry.program);
    autosave();
  };
  // Opens another circuit together with its program. Undo brings both back.
  function replace(state, program) {
    if (circuit.host?.hasOwnCode() && !confirm("This also replaces your Arduino code. You can bring it back with Undo in the lab. Continue?")) return false;
    commit(snapState(), currentProgram());
    load(state);
    openProgram(program || EMPTY_PROGRAM());
    autosave();
    scene?.refit();
    return true;
  }

  // ---- Programs from the first lab

  // Keeps the original text once, before anything replaces it.
  const keepOriginal = (key, text) => read(key) !== null || store(key, text);
  // Reads a saved circuit. A program with the first lab's blocks is changed to the shared format.
  function open(text) {
    const raw = JSON.parse(text), state = readState(raw), old = oldProgram(raw.prog);
    if (!old.length) return { state, program: raw.program?.blocks ? raw.program : null };
    const helper = createCircuit({ state: () => state, onPaint() {}, onStop() {} });
    return { state, ...convertProgram(old, helper), old: true };
  }
  function showReport() {
    let saved = null;
    try { saved = JSON.parse(read(REPORT)); } catch (e) { /* No report to show. */ }
    const box = $(".lab-notice");
    box.hidden = !saved;
    if (!saved) return;
    box.innerHTML = "<b></b><ul></ul><div class=\"lab-row\"><button class=\"sm\" data-c=\"Original\">Download the original</button><button class=\"sm\" data-c=\"Close\">OK</button></div>";
    box.querySelector("b").textContent = `Your saved lab program (${saved.total} block${saved.total === 1 ? "" : "s"}) now uses the BuxinBlox blocks. ${saved.report.length ? "Please check:" : "Everything was converted."}`;
    box.querySelector("ul").replaceChildren(...saved.report.map((t) => { const li = document.createElement("li"); li.textContent = t; return li; }));
  }
  function reportOn(opened, key) {
    store(REPORT, JSON.stringify({ report: opened.report, total: opened.total, key }));
    showReport();
  }
  const cmd = {
    PRotate: () => alt().rotate(), PLayer: () => alt().layer(), PDelete: () => alt().remove(),
    Undo: () => travel(past, future), Redo: () => travel(future, past), Delete: remove,
    Flip: () => change(() => { sel.flip = !sel.flip; }),
    Press: () => change(() => { sel.down = !sel.down; }),
    USB: () => change(() => { sel.usb = !sel.usb; }),
    Save() {
      const before = read(SAVE);
      let old = false;
      try { old = oldProgram(JSON.parse(before)?.prog).length > 0; } catch (e) { old = !!before; }
      if (old) keepOriginal(SAVE_BACKUP, before);
      note = store(SAVE, JSON.stringify({ ...S, program: currentProgram() })) ? "Circuit and program saved in this browser." : "This browser blocked saving.";
      draw();
    },
    Load() {
      const text = read(SAVE);
      if (!text) { note = "Nothing is saved yet. Press Save first."; draw(); return; }
      try {
        const opened = open(text);
        if (opened.old) keepOriginal(SAVE_BACKUP, text);
        if (!replace(opened.state, opened.program)) return;
        if (opened.old) reportOn(opened, SAVE_BACKUP);
        note = "Your saved circuit is open.";
      } catch (e) { console.warn(e); note = "Could not load this saved circuit."; }
      draw();
    },
    Reset: () => replace(empty()),
    Out: () => zoom(1.2), In: () => zoom(0.8), Fit: fit,
    Close() { localStorage.removeItem(REPORT); showReport(); },
    Original() {
      const text = read(JSON.parse(read(REPORT)).key) || "";
      const url = URL.createObjectURL(new Blob([text], { type: "application/json" })), a = document.createElement("a");
      a.href = url;
      a.download = "breadboard-lab-original.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  };

  on(root, "click", (e) => {
    const b = e.target.closest("button"), d = b?.dataset || {};
    if (d.view) { show(d.view); return; }
    if (d.c) { cmd[d.c](); return; }
    if (d.add) add(d.add);
  });
  on(root, "input", (e) => {
    if (e.target.dataset.r !== "find") return;
    const q = e.target.value.trim().toLowerCase();
    root.querySelectorAll("[data-add]").forEach((b) => { b.hidden = !b.textContent.toLowerCase().includes(q); });
  });
  on(root, "change", (e) => {
    const t = e.target, d = t.dataset;
    if (d.r === "lesson" && t.value) { const lesson = LESSONS[t.value](); t.value = ""; replace(lesson, lesson.program); }
    else if ("lcd" in d && sel) circuit.host.setAddress(sel, t.value);
    else if (d.f && sel) change(() => { sel[d.f] = d.f === "ohms" ? Math.min(1e7, Math.max(1, Number(t.value) || 220)) : d.f === "pos" ? Number(t.value) : t.value; });
  });

  // ---- Drag and drop

  on(root, "dragstart", (e) => {
    const d = e.target.dataset || {};
    dnd = d.add ? { add: d.add } : null;
    e.dataTransfer.setData("text", "lab");
  });
  on(root, "dragover", (e) => { if (dnd && e.target.closest(".lab-svg")) e.preventDefault(); });
  on(root, "dragend", () => { dnd = null; });
  on(root, "drop", (e) => {
    e.preventDefault();
    const d = dnd;
    dnd = null;
    if (!d) return;
    if (view === "board" && e.target.closest(".lab-svg")) { const q = point(e); add(d.add, q.x, q.y); } else add(d.add);
  });

  on(window, "keydown", (e) => {
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || !root.matches(":hover")) return;
    const key = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
    const action = key === "delete" || key === "backspace" ? remove
      : ctrl && key === "z" && !e.shiftKey ? cmd.Undo : ctrl && (key === "y" || key === "z") ? cmd.Redo : null;
    if (!action) return;
    // The pointer is over the circuit, so the block editor leaves its own blocks alone.
    e.preventDefault();
    e.stopPropagation();
    action();
  }, { capture: true });

  // The drawings grow with the page by themselves. The 3D view is fitted again.
  setupFullScreen($("[data-r=full]"), $(".lab-main"), () => scene?.resized(), ac.signal);

  // Small drawings for the part list.
  root.querySelectorAll("[data-thumb]").forEach((el) => {
    const type = el.dataset.thumb, p = part(1, type, 0, 0), f = footprint(p);
    el.innerHTML = `<svg viewBox="${f.x0 - 8} ${f.y0 - 8} ${f.x1 - f.x0 + 16} ${f.y1 - f.y0 + 16}" aria-hidden="true">${PARTS[type].draw(p, 0, null)}</svg>`;
  });

  // Open the circuit from the last visit.
  const kept = read(AUTO);
  if (kept) {
    try {
      const opened = open(kept);
      S = opened.state;
      if (opened.old && read(PROGRAM) === null) {
        project.blocks.example = opened.program;
        const safe = keepOriginal(BACKUP, kept) && store(PROGRAM, JSON.stringify(opened.program));
        reportOn(opened, BACKUP);
        if (safe) autosave();
      }
    } catch (e) {
      console.warn(e);
      keepOriginal(BACKUP, kept);
      note = "The last circuit could not be opened. A copy of it is kept in this browser.";
    }
    circuit.touch();
  }
  else if (read(SAVE)) note = "Press Load to open your saved circuit.";
  view = "";
  show("board");
  showReport();
  on(window, "pagehide", () => { if (kept || S.parts.length || past.length) autosave(); });

  mounts.set(box, () => {
    circuit.host?.stop();
    if (view === "3d") close3d();
    ac.abort();
    root.remove();
    mounts.delete(box);
  });
  return { project, circuit, fit };
}

export function unmount(box) {
  if (box) mounts.get(box)?.();
  else [...mounts.values()].forEach((f) => f());
}