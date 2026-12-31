import { checkConnections } from "../core/wiring-checks.js";
import { isWire, tableRow, wiringNotes, TABLE_HEAD } from "../core/connections.js";
import { BOARD_LAYOUT } from "../core/board-pins.js";
import { drawDiagram } from "./wiring-diagram.js";
import { layoutWiring } from "./wiring-layout.js";
import { createWiring3d } from "./wiring-3d.js";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mounted = new WeakMap();

const tableHtml = (list) => `<thead><tr>${TABLE_HEAD.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${
  list.map((c, i) => `<tr data-row="${esc(c.id)}" tabindex="0"><td>${tableRow(c, i).map((v, k) =>
    k === 5 ? `<i class="wire-swatch" style="background:${c.colour}"></i>${esc(v)}` : esc(v)).join("</td><td>")}</td></tr>`).join("")
}</tbody>`;

function saveFile(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// getState returns { board, list, title }. Mounting again on the same element
// keeps the zoom, and redraws only when the connections have changed.
export function mountWiringScreen(host, getState) {
  const old = mounted.get(host);
  if (old && host.contains(old.root)) {
    old.setState(getState);
    old.refresh();
    return old;
  }

  host.innerHTML = `
    <div class="wire-screen">
      <div class="wire-toolbar">
        <button type="button" class="sm" data-act="in" title="Zoom in">Zoom in</button>
        <button type="button" class="sm" data-act="out" title="Zoom out">Zoom out</button>
        <button type="button" class="sm" data-act="reset">Reset view</button>
        <button type="button" class="sm" data-act="full">Full screen</button>
        <button type="button" class="sm" data-act="view">Show 3D</button>
        <button type="button" class="sm" data-act="step">Step by step</button>
        <button type="button" class="sm" data-act="print">Print</button>
        <button type="button" class="sm" data-act="download">Download image</button>
      </div>
      <div class="wire-steps" hidden>
        <button type="button" class="sm" data-act="back">Back</button>
        <button type="button" class="sm" data-act="next">Next</button>
        <p class="wire-step" aria-live="polite"></p>
      </div>
      <div class="wire-legend">
        <span><i style="background:#d62828"></i>Red: power</span>
        <span><i style="background:#1f2937"></i>Black: ground (GND)</span>
        <span><i style="background:#0a73e8"></i><i style="background:#15803d"></i>Other colours: signals and motors</span>
        <span><svg width="26" height="18"><path d="M1 9H25M13 1V17" stroke="#1f2937" stroke-width="2"/><circle cx="13" cy="9" r="4.5" fill="#111827"/></svg>Dot: wires join</span>
        <span><svg width="26" height="18"><path d="M13 1V17" stroke="#0a73e8" stroke-width="2"/><path d="M1 11H8A5 5 0 0 1 18 11H25" fill="none" stroke="#15803d" stroke-width="2"/></svg>Bridge: wires only cross</span>
      </div>
      <div class="wire-stage" tabindex="0" role="group" aria-label="Wiring diagram. Drag to move. Use plus and minus to zoom."></div>
      <p class="wire-picked" aria-live="polite"></p>
      <h4>Automatic checks</h4>
      <ul class="wire-checks"></ul>
      <h4>Pin table</h4>
      <div class="arm-table-scroll"><table class="wire-table"></table></div>
      <h4>Before you connect power</h4>
      <ul class="wire-notes"></ul>
    </div>`;

  const root = host.querySelector(".wire-screen");
  const $ = (s) => root.querySelector(s);
  const stage = $(".wire-stage");
  const picked = $(".wire-picked");
  let state = getState();
  let signature = "";
  let layout = null;
  let selected = [];
  let stepMode = false;
  let step = 1;
  let three = null;
  let view = { x: 0, y: 0, k: 1 };
  let touched = false;
  let gesture = false;

  const wires = () => state.list.filter(isWire);
  const svg = () => stage.querySelector("svg.wire-svg");

  function applyView() {
    const s = svg();
    if (!s) return;
    const w = s.dataset.w * view.k, h = s.dataset.h * view.k;
    const W = stage.clientWidth, H = stage.clientHeight;
    // Keep part of the drawing in sight.
    view.x = w <= W ? clamp(view.x, 0, W - w) : clamp(view.x, W - w - 60, 60);
    view.y = h <= H ? clamp(view.y, 0, H - h) : clamp(view.y, H - h - 60, 60);
    s.style.width = `${w}px`;
    s.style.height = `${h}px`;
    s.style.transform = `translate(${view.x}px, ${view.y}px)`;
  }

  function fit() {
    const s = svg();
    if (!s || !stage.clientWidth) return;
    const k = clamp((stage.clientWidth - 8) / s.dataset.w, 0.42, 1.25);
    view = { k, x: Math.max(0, (stage.clientWidth - s.dataset.w * k) / 2), y: 0 };
    touched = false;
    applyView();
  }

  function zoom(factor, cx = stage.clientWidth / 2, cy = stage.clientHeight / 2) {
    if (three) return three.zoom(factor);
    const k = clamp(view.k * factor, 0.25, 6);
    view.x = cx - (cx - view.x) * (k / view.k);
    view.y = cy - (cy - view.y) * (k / view.k);
    view.k = k;
    touched = true;
    applyView();
  }

  // Moves the drawing so the chosen wire is in sight.
  function reveal(id) {
    const s = svg();
    const line = s && [...s.querySelectorAll(".wire-link")].find((g) => g.dataset.wire === id)?.querySelector(".line");
    if (!line) return;
    const b = line.getBBox();
    const W = stage.clientWidth, H = stage.clientHeight;
    const x1 = b.x * view.k + view.x, x2 = x1 + b.width * view.k, y1 = b.y * view.k + view.y, y2 = y1 + b.height * view.k;
    if (x1 < 0 || x2 > W) view.x += b.width * view.k > W ? 20 - x1 : W / 2 - (x1 + x2) / 2;
    if (y1 < 0 || y2 > H) view.y += b.height * view.k > H ? 30 - y1 : H / 2 - (y1 + y2) / 2;
    applyView();
  }

  function mark() {
    const all = wires();
    const now = stepMode ? all[step - 1] : null;
    const shown = new Set(stepMode ? all.slice(0, step).map((c) => c.id) : all.map((c) => c.id));
    const on = new Set(stepMode && now ? [now.id] : selected);
    const active = on.size > 0;
    const partsOn = new Set();
    const partsShown = new Set();
    for (const c of all) {
      if (on.has(c.id)) partsOn.add(c.from.id).add(c.to.id);
      if (shown.has(c.id)) partsShown.add(c.from.id).add(c.to.id);
    }
    const s = svg();
    if (s) {
      for (const g of s.querySelectorAll(".wire-link")) {
        g.classList.toggle("on", on.has(g.dataset.wire));
        g.classList.toggle("fade", active && !stepMode && !on.has(g.dataset.wire));
        g.classList.toggle("done", stepMode && !on.has(g.dataset.wire));
        g.classList.toggle("later", !shown.has(g.dataset.wire));
      }
      for (const g of s.querySelectorAll(".wire-part")) {
        g.classList.toggle("fade", active && !stepMode && !partsOn.has(g.dataset.part));
        g.classList.toggle("later", stepMode && !partsShown.has(g.dataset.part));
      }
      for (const d of s.querySelectorAll(".wire-dot")) {
        const ids = d.dataset.ids.split(" || ");
        d.classList.toggle("later", ids.filter((i) => shown.has(i)).length < 2);
        d.classList.toggle("fade", active && !stepMode && !ids.some((i) => on.has(i)));
      }
    }
    for (const r of root.querySelectorAll("[data-row]")) {
      const hit = on.has(r.dataset.row);
      r.classList.toggle("on", hit);
      r.classList.toggle("fade", active && !hit && (!stepMode || !shown.has(r.dataset.row)));
    }
    three?.mark({ on, shown });
    root.classList.toggle("stepping", stepMode);
    $(".wire-steps").hidden = !stepMode;
    $('[data-act="step"]').textContent = stepMode ? "Show all wires" : "Step by step";
    if (stepMode && now) {
      const place = now.breadboard ? ` Breadboard: ${now.breadboard}.` : "";
      $(".wire-step").innerHTML = `<b>Wire ${step} of ${all.length}: ${esc(now.label)}</b>${esc(place)}`;
      $('[data-act="back"]').disabled = step <= 1;
      $('[data-act="next"]').disabled = step >= all.length;
    }
    const chosen = all.filter((c) => !stepMode && on.has(c.id));
    picked.textContent = chosen.length ? `Selected: ${chosen.map((c) => c.label).join("; ")}` : "Select a wire, pin or table row to highlight that connection.";
  }

  function paint() {
    const { board, list } = state;
    layout = list.some(isWire) ? layoutWiring(board, list) : null;
    const ids = new Set(wires().map((c) => c.id));
    selected = selected.filter((id) => ids.has(id));
    step = clamp(step, 1, Math.max(1, ids.size));
    if (three) open3d();
    else {
      stage.innerHTML = drawDiagram(board, list, layout || undefined);
      if (touched) applyView(); else fit();
    }
    const order = { ok: 0, error: 1, warning: 2, module: 3 };
    const icon = { ok: "✓", error: "✕ Fix:", warning: "Note:", module: "" };
    $(".wire-checks").innerHTML = checkConnections(list, { board }).sort((a, b) => order[a.level] - order[b.level])
      .map((i) => `<li class="${i.level}"${i.ids.length ? ` data-ids="${esc(i.ids.join(" || "))}" tabindex="0"` : ""}>${icon[i.level]} ${esc(i.message)}</li>`).join("");
    $(".wire-table").innerHTML = tableHtml(list);
    $(".wire-notes").innerHTML = wiringNotes(list, board).map((n) => `<li>${esc(n)}</li>`).join("");
    mark();
  }

  function open3d() {
    three?.dispose();
    stage.innerHTML = "";
    three = window.THREE && layout ? createWiring3d(stage, layout, { onWire: (id) => choose([id]) }) : null;
    if (!three) stage.innerHTML = '<p class="wire-empty">3D could not load. Use the flat diagram.</p>';
  }

  function toggle3d() {
    const on = !stage.classList.contains("wire-3d");
    stage.classList.toggle("wire-3d", on);
    $('[data-act="view"]').textContent = on ? "Show flat diagram" : "Show 3D";
    if (on) open3d();
    else {
      three?.dispose();
      three = null;
      touched = false;
      stage.innerHTML = drawDiagram(state.board, state.list, layout || undefined);
      fit();
    }
    mark();
  }

  function choose(ids) {
    if (stepMode) {
      const i = wires().findIndex((c) => c.id === ids[0]);
      if (i >= 0) step = i + 1;
    } else selected = ids.length && ids.length === selected.length && ids.every((i) => selected.includes(i)) ? [] : ids;
    mark();
  }

  function goTo(n) {
    step = clamp(n, 1, wires().length);
    mark();
    const c = wires()[step - 1];
    if (c && !three) reveal(c.id);
  }

  function print() {
    const { board, list, title = "Wiring" } = state;
    const frame = document.createElement("iframe");
    frame.className = "wire-print";
    frame.setAttribute("aria-hidden", "true");
    document.body.append(frame);
    const doc = frame.contentDocument;
    doc.open();
    doc.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
      @page { size: A4 landscape; margin: 10mm; }
      body { font: 11px Arial, sans-serif; color: #14265c; margin: 0; }
      * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      h1 { font-size: 17px; margin: 0 0 6px; } h2 { font-size: 14px; margin: 14px 0 5px; }
      svg { display: block; max-width: 100%; max-height: 178mm; width: auto; height: auto; margin: auto; }
      table { width: 100%; border-collapse: collapse; } th, td { border: 1px solid #94a3b8; padding: 3px 5px; text-align: left; }
      tr { break-inside: avoid; } .tables { break-before: page; }
      .wire-swatch { display: inline-block; width: 14px; height: 4px; margin-right: 5px; vertical-align: middle; }
    </style></head><body><h1>${esc(title)}: wiring for ${esc(BOARD_LAYOUT[board]?.name || "your board")}</h1>${drawDiagram(board, list)}
      <div class="tables"><h2>Pin table</h2><table>${tableHtml(list)}</table>
      <h2>Checks</h2><ul>${[...$(".wire-checks").children].map((li) => `<li>${esc(li.textContent)}</li>`).join("")}</ul>
      <h2>Before you connect power</h2><ul>${wiringNotes(list, board).map((n) => `<li>${esc(n)}</li>`).join("")}</ul></div></body></html>`);
    doc.close();
    const done = () => setTimeout(() => frame.remove(), 500);
    frame.contentWindow.onafterprint = done;
    setTimeout(() => { frame.contentWindow.focus(); frame.contentWindow.print(); }, 150);
    setTimeout(done, 120000);
  }

  function download() {
    const { board, list, title = "wiring" } = state;
    const box = document.createElement("div");
    box.innerHTML = drawDiagram(board, list);
    const s = box.firstElementChild;
    const w = Number(s.dataset.w), h = Number(s.dataset.h);
    const scale = Math.min(2, 8000 / Math.max(w, h));
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const name = `${title}-${BOARD_LAYOUT[board]?.name || "board"}-wiring`.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      canvas.toBlob((blob) => { if (blob) saveFile(`${name}.png`, blob); });
    };
    img.onerror = () => { picked.textContent = "The image could not be saved. Try again."; };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(s));
  }

  const full = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (root.requestFullscreen) root.requestFullscreen().catch(() => root.classList.toggle("full"));
    else root.classList.toggle("full");
  };
  const actions = {
    in: () => zoom(1.25), out: () => zoom(0.8), full, print, download,
    reset: () => (three ? three.reset() : fit()),
    view: toggle3d,
    step() { stepMode = !stepMode; selected = []; if (stepMode) goTo(1); else mark(); },
    back: () => goTo(step - 1), next: () => goTo(step + 1),
  };

  root.addEventListener("click", (e) => {
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act) return actions[act]();
    if (gesture) return;
    const wire = e.target.closest("[data-wire]")?.dataset.wire;
    const rowId = e.target.closest("[data-row]")?.dataset.row;
    const check = e.target.closest(".wire-checks [data-ids]");
    const pin = e.target.closest("[data-pin]")?.dataset.pin;
    if (pin && (!wire || pin)) return choose(layout?.pinWires.get(pin) || []);
    if (wire) return choose([wire]);
    if (rowId) {
      if (!wires().some((c) => c.id === rowId)) return;
      choose([rowId]);
      if (!three && (stepMode || selected.includes(rowId))) reveal(rowId);
      return;
    }
    if (check && !stepMode) return choose(check.dataset.ids.split(" || "));
    if (e.target.closest(".wire-stage") && !three && selected.length) choose([]);
  });
  root.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-row], [data-ids]")) {
      e.preventDefault();
      e.target.click();
    }
    if (e.target !== stage || three) return;
    const move = { ArrowLeft: [50, 0], ArrowRight: [-50, 0], ArrowUp: [0, 50], ArrowDown: [0, -50] }[e.key];
    if (move) { view.x += move[0]; view.y += move[1]; touched = true; applyView(); e.preventDefault(); }
    if (e.key === "+" || e.key === "=") zoom(1.25);
    if (e.key === "-") zoom(0.8);
    if (e.key === "0") fit();
  });

  stage.addEventListener("wheel", (e) => {
    // Inside a long page the wheel scrolls the page until the diagram is selected.
    const ready = e.ctrlKey || document.activeElement === stage || root.closest("dialog") || document.fullscreenElement === root;
    if (three || !ready) return;
    e.preventDefault();
    const r = stage.getBoundingClientRect();
    zoom(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0018), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });

  const points = new Map();
  let last = null;
  const summary = () => {
    const p = [...points.values()];
    const r = stage.getBoundingClientRect();
    const x = p.reduce((n, q) => n + q.x, 0) / p.length - r.left, y = p.reduce((n, q) => n + q.y, 0) / p.length - r.top;
    return { x, y, d: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0 };
  };
  let start = null;
  stage.addEventListener("pointerdown", (e) => {
    if (three) return;
    points.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (points.size === 1) { gesture = false; start = { x: e.clientX, y: e.clientY }; }
    last = summary();
  });
  window.addEventListener("pointermove", (e) => {
    if (!points.has(e.pointerId)) return;
    points.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (points.size === 1 && !gesture && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5) return;
    gesture = true;
    const now = summary();
    view.x += now.x - last.x;
    view.y += now.y - last.y;
    touched = true;
    if (now.d && last.d) zoom(now.d / last.d, now.x, now.y);
    else applyView();
    last = now;
  });
  const release = (e) => {
    if (!points.delete(e.pointerId)) return;
    if (points.size) last = summary();
    else setTimeout(() => { gesture = false; }, 0);
  };
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);

  let width = 0;
  new ResizeObserver(() => {
    if (!stage.clientWidth || stage.clientWidth === width) return;
    width = stage.clientWidth;
    if (three) three.resize();
    else if (touched) applyView();
    else fit();
  }).observe(stage);

  const api = {
    root,
    setState(fn) { getState = fn; },
    refresh() {
      state = getState();
      const next = JSON.stringify([state.board, state.list]);
      if (next === signature) return;
      signature = next;
      paint();
    },
    select(id) { choose([id]); },
    // Frees the 3D view while the window is closed, and brings it back when it opens.
    pause() {
      three?.dispose();
      three = null;
    },
    resume() {
      if (three || !stage.classList.contains("wire-3d")) return;
      open3d();
      mark();
    },
  };
  mounted.set(host, api);
  api.refresh();
  return api;
}

let dialogScreen = null;
export function openWiringDialog(getState) {
  let dialog = document.querySelector(".wire-dialog");
  if (!dialog) {
    dialog = document.createElement("dialog");
    dialog.className = "wire-dialog";
    dialog.setAttribute("aria-label", "Wiring");
    dialog.innerHTML = '<div class="lesson-dialog-head"><h2>Wiring</h2><button type="button" class="sm wire-close">Close</button></div><div class="wire-host"></div>';
    document.body.append(dialog);
    dialog.querySelector(".wire-close").onclick = () => dialog.close();
    dialog.addEventListener("close", () => dialogScreen?.pause());
  }
  dialog.showModal();
  dialogScreen = mountWiringScreen(dialog.querySelector(".wire-host"), getState);
  dialogScreen.resume();
  return dialogScreen;
}

// Redraws the open wiring window after a pin or board change.
export function refreshWiringDialog() {
  if (document.querySelector(".wire-dialog")?.open) dialogScreen?.refresh();
}
