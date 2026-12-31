import { connectionsFor } from "../core/connections.js";
import { mountWiringScreen } from "./wiring-screen.js";
import { table } from "./components.js";
import { BOARD_NAMES } from "../core/builder.js";
import { ELECTRONICS } from "../../parts/electronics-defs.js";
import { SENSOR_DEFS } from "../../parts/sensor-defs.js";
import { pinLabel } from "../core/pin-blocks.js";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));

export async function setupLesson({ project, scene, pinSystem, save, stop, sensors }) {
  const lesson = project.lesson;
  const k = project.lessonScene;
  const board = document.getElementById("board");
  document.body.classList.add("lesson-workspace");

  const values = Object.fromEntries(lesson.controls.map((c) => [c.id, c.value]));
  {
    const saved = project.savedLesson || {};
    for (const c of lesson.controls) {
      const v = saved[c.id];
      if (c.type === "press" || typeof v !== "number" || !Number.isFinite(v)) continue;
      const lo = c.type === "toggle" ? 0 : c.min;
      const hi = c.type === "toggle" ? 1 : c.max;
      if (v >= lo && v <= hi) values[c.id] = v;
    }
  }

  const panel = document.createElement("section");
  panel.className = "lesson-controls";
  panel.setAttribute("aria-label", "Test this project");
  panel.innerHTML = `<div class="lesson-controls-head"><b>Try it</b><div class="lesson-status" aria-live="off"></div></div><div class="lesson-control-grid"></div>`;
  document.getElementById("proj").after(panel);
  const grid = panel.querySelector(".lesson-control-grid");
  const inputs = new Map();

  function apply(c, v, persist = true) {
    values[c.id] = v;
    if (k) k.state[c.id] = v;
    if (c.sensor) {
      const s = project.extraSensors.find((x) => x.part === c.sensor);
      if (s) {
        s.mode = "test";
        s.envValues[c.key] = v;
        const el = document.querySelector(`[data-extra-sensor="${s.id}"]`);
        if (el) {
          const mode = el.querySelector(".sensor-mode");
          if (mode) mode.value = "test";
          const box = el.querySelector(".sensor-test-values");
          if (box) box.hidden = false;
          const input = el.querySelector(`[data-env="${c.key}"]`);
          if (input) {
            input.value = String(v);
            const out = input.parentElement.querySelector("output");
            if (out) out.textContent = String(v);
          }
        }
      }
    }
    if (c.distance) {
      const s = project.ultrasonic.sensors.find((x) => !x.world);
      if (s) {
        s.mode = "test";
        s.value = v;
        const el = document.querySelector(`[data-sensor="${s.id}"]`);
        if (el) {
          el.querySelector(".sensor-mode").value = "test";
          el.querySelector(".sensor-value").hidden = false;
          el.querySelectorAll(".sensor-value input").forEach((i) => { i.value = String(v); });
        }
      }
    }
    if (c.input) {
      const item = project.electronics.find((x) => x.part === c.input);
      const select = document.querySelector(`[data-electronics="${c.input}"] [data-control="input"]`);
      if (select) {
        select.value = v ? "1" : "0";
        select.dispatchEvent(new Event("change"));
      } else if (item) item.state.input = v ? 1 : 0;
    }
    k?.changed?.(c.id, v);
    renderControl(c);
    if (persist) save();
  }

  function renderControl(c) {
    const el = inputs.get(c.id);
    if (!el) return;
    const v = values[c.id];
    if (c.type === "press") {
      el.textContent = v ? `${c.label}: pressed` : c.label;
      el.setAttribute("aria-pressed", String(!!v));
    } else if (c.type === "toggle") {
      el.textContent = `${c.label}: ${v ? c.on : c.off}`;
      el.setAttribute("aria-pressed", String(!!v));
    } else {
      if (document.activeElement !== el || Number(el.value) !== v) el.value = String(v);
      el.closest("label").querySelector("output").textContent = String(v);
    }
  }

  function set(id, v, persist = true) {
    const c = lesson.controls.find((x) => x.id === id);
    if (!c) return;
    if (c.type !== "press" && c.type !== "toggle") v = Math.max(c.min, Math.min(c.max, Math.round(v)));
    apply(c, v, persist);
  }

  for (const c of lesson.controls) {
    let el;
    if (c.type === "press" || c.type === "toggle") {
      el = document.createElement("button");
      el.type = "button";
      el.className = "lesson-button";
      if (c.type === "toggle") {
        el.onclick = () => set(c.id, values[c.id] ? 0 : 1);
      } else {
        let timer = null, since = 0;
        const down = () => {
          clearTimeout(timer);
          since = performance.now();
          set(c.id, 1, false);
        };
        const up = () => {
          if (!values[c.id]) return;
          clearTimeout(timer);
          timer = setTimeout(() => set(c.id, 0, false), Math.max(0, 700 - (performance.now() - since)));
        };
        el.addEventListener("pointerdown", (e) => {
          try { el.setPointerCapture?.(e.pointerId); } catch (err) { /* Synthetic pointer events may not be capturable. */ }
          down();
        });
        el.addEventListener("pointerup", up);
        el.addEventListener("pointercancel", up);
        el.addEventListener("keydown", (e) => {
          if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); down(); }
        });
        el.addEventListener("keyup", (e) => {
          if (e.key === " " || e.key === "Enter") { e.preventDefault(); up(); }
        });
        el.addEventListener("click", (e) => {
          if (e.detail === 0 && !values[c.id]) { down(); up(); }
        });
        c.press = () => { down(); up(); };
      }
      grid.append(el);
    } else {
      const label = document.createElement("label");
      label.className = "lesson-range";
      label.innerHTML = `<span>${esc(c.label)} <output></output></span><input type="range" min="${c.min}" max="${c.max}" step="1" aria-label="${esc(c.label)}">`;
      el = label.querySelector("input");
      el.oninput = () => set(c.id, Number(el.value));
      grid.append(label);
    }
    el.dataset.lessonControl = c.id;
    inputs.set(c.id, el);
  }
  for (const a of lesson.actions || []) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "lesson-button secondary";
    b.textContent = a.label;
    b.dataset.lessonAction = a.id;
    b.onclick = () => {
      if (a.set) for (const [id, v] of Object.entries(a.set)) set(id, v);
      k?.action?.(a.id);
    };
    grid.append(b);
  }

  // Car projects have a whole world: choose a level, move things and switch them.
  let world = null;
  if (project.editedWorld) {
    if (lesson.worlds) {
      const label = document.createElement("label");
      label.className = "lesson-level-choice";
      label.innerHTML = `Level <select aria-label="Level">${lesson.worlds.map((w) => `<option value="${esc(w.id)}">${esc(w.label)}</option>`).join("")}</select>`;
      const select = label.querySelector("select");
      select.value = project.editedWorld.template.id;
      select.onchange = () => {
        stop();
        world.choose(select.value);
        save();
        location.reload();
      };
      grid.append(label);
    }
    const { createWorldControls } = await import("./world-controls.js");
    world = createWorldControls({ scene, edited: project.editedWorld, host: grid, save, layout: project.savedLesson?.layout });
    for (const s of sensors.extra.sensors) {
      if (lesson.camera && s.part === "esp32-cam") sensors.extra.showCamera(s);
      if (lesson.map && s.part === "rplidar-a1") sensors.extra.setMap(s, true);
    }
  }

  // Clicking the physical button or switch in the scene also operates it.
  if (k) {
    k.set = set;
    k.onClick = (ray) => {
      for (const c of lesson.controls.filter((x) => x.input)) {
        const holder = k.items[c.input]?.holder;
        if (!holder || !ray.intersectObject(holder, true).length) continue;
        if (c.type === "press") c.press();
        else set(c.id, values[c.id] ? 0 : 1);
      }
    };
  }

  const dialog = document.createElement("dialog");
  dialog.className = "lesson-dialog";
  dialog.innerHTML = `<div class="lesson-dialog-head"><h2>${esc(lesson.title)}</h2><button type="button" class="sm lesson-close">Close</button></div><div class="lesson-guide"></div>`;
  document.body.append(dialog);
  dialog.querySelector(".lesson-close").onclick = () => dialog.close();
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });

  const guideButton = document.createElement("button");
  guideButton.type = "button";
  guideButton.className = "sm blue";
  guideButton.id = "lesson-guide-open";
  guideButton.textContent = "Build guide";
  const reset = document.getElementById("pick");
  document.getElementById("saved-state").after(guideButton, reset);
  reset.hidden = false;

  const back = document.getElementById("edit-robot");
  back.textContent = "← Projects";
  back.onclick = () => {
    stop();
    save();
    location.href = "index.html?page=projects";
  };

  const challenge = document.createElement("div");
  challenge.className = "lesson-challenge";
  challenge.innerHTML = `<b>Small challenge</b><p>${esc(lesson.challenge)}</p>`;
  panel.append(challenge);

  // What a real robot needs, and what exists only in the simulation.
  const real = lesson.needs ? `<p><b>Board:</b> ${esc(lesson.boards)}</p>
    <ul>${lesson.needs.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
    <p><b>Simulation only:</b></p><ul>${lesson.simOnly.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : "";
  if (real) {
    const box = document.createElement("details");
    box.className = "lesson-real";
    box.innerHTML = `<summary>For a real robot</summary>${real}`;
    panel.append(box);
  }

  let signature = "";
  function refresh(force = false) {
    project.syncLesson(board.value, pinSystem);
    const list = project.connections || [];
    const next = JSON.stringify([board.value, list]);
    if (!force && next === signature) return;
    signature = next;
    const safety = [
      "Disconnect USB and batteries before changing any wires.",
      "Use only low-voltage power. Never connect this project to mains electricity.",
      "Connect all grounds together.",
    ];
    if (board.value === "esp32") safety.push("ESP32 pins accept 3.3 V at most. Follow the ESP32 column and add every level shifter or voltage divider shown.");
    for (const p of [...lesson.parts, ...Object.values(lesson.more || {})]) {
      const d = ELECTRONICS[p] || SENSOR_DEFS[p];
      if (d?.safety) safety.push(`${d.short}: ${d.safety}`);
      else if (p === "ultrasonic") safety.push(...project.catalog.ultrasonic.safety);
    }
    if (lesson.parts.includes("traffic-light-pole")) safety.push("Put a separate 220 Ω resistor in series with each traffic light LED.");
    if (lesson.car) safety.push(...project.catalog["robot-car"].safety, ...project.catalog.l298n.safety, ...project.catalog["battery-pack"].safety,
      "Power the controller from USB or its own regulated supply. Keep the motor driver's 5 V output disconnected from the controller.",
      "Lift the wheels off the table for the first test.");
    safety.push(...(lesson.safety || []));
    const html = `
      <p><b>Goal:</b> ${esc(lesson.goal)}</p>
      <div class="lesson-challenge"><b>Small challenge</b><p>${esc(lesson.challenge)}</p></div>
      ${real ? `<h3>For a real robot</h3>${real}` : ""}
      <h3>Parts list</h3>
      ${table(["Part", "Quantity"], project.lessonParts().map((p) => [p.name, p.count]))}
      <h3>Wiring and pin table: ${esc(BOARD_NAMES[board.value])}</h3>
      <div class="lesson-wire-host"></div>
      <h3>Safety notes</h3>
      <ul>${[...new Set(safety)].map((s) => `<li>${esc(s)}</li>`).join("")}</ul>
      <h3>Build steps</h3>
      <ol>${lesson.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>`;
    dialog.querySelector(".lesson-guide").innerHTML = html;
    settingsGuide.innerHTML = html;
    const state = () => ({ board: project.connectionBoard || board.value, list: project.connections || [], title: lesson.title });
    dialog.querySelectorAll(".lesson-wire-host").forEach((host) => mountWiringScreen(host, state));
    settingsGuide.querySelectorAll(".lesson-wire-host").forEach((host) => mountWiringScreen(host, state));
  }

  const settingsGuide = document.createElement("section");
  settingsGuide.className = "lesson-guide lesson-settings";
  document.getElementById("cust").prepend(settingsGuide);

  guideButton.onclick = () => {
    refresh(true);
    dialog.showModal();
  };

  for (const c of lesson.controls) apply(c, values[c.id], false);

  const status = panel.querySelector(".lesson-status");
  function updateStatus() {
    const lines = [];
    for (const c of project.electronics || []) {
      const s = c.state;
      if (!s) continue;
      const name = ELECTRONICS[c.part].short;
      if (c.part === "led") lines.push(`${name}: ${s.on ? "on" : "off"}`);
      if (c.part === "buzzer") lines.push(`${name}: ${s.on ? "beeping" : "silent"}`);
      if (c.part === "lcd") lines.push(`LCD: ${s.lines.map((l) => l || "—").join(" / ")}`);
      if (c.part === "servo") lines.push(`${name}: ${Math.round(s.angle)}°`);
    }
    if (k?.status) lines.push(...k.status());
    if (world) lines.push(...sensorStatus());
    const text = lines.join(" · ");
    if (status.textContent !== text) status.textContent = text;
  }
  function sensorStatus() {
    const lines = [];
    for (const s of sensors.sensors) {
      const cm = sensors.read(s);
      lines.push(`Distance: ${cm < 0 ? "no echo" : cm + " cm"}`);
    }
    for (const s of sensors.extra.sensors) {
      const d = SENSOR_DEFS[s.part];
      if (s.part === "esp32-cam") continue;
      if (s.part === "mpu6050") {
        lines.push(`Tilt: ${Math.round(Math.max(Math.abs(sensors.extra.read(s, "pitch")), Math.abs(sensors.extra.read(s, "roll"))))}°`);
        continue;
      }
      const v = sensors.extra.read(s, d.blocks[0].id);
      const name = s.label === d.name ? d.short : s.label;
      lines.push(`${name}: ${typeof v === "boolean" ? (v ? "yes" : "no") : v < 0 ? "nothing" : `${Math.round(v)} ${d.blocks[0].unit || "cm"}`}`);
    }
    return lines;
  }
  const timer = setInterval(() => { if (!document.hidden) updateStatus(); }, 150);
  window.addEventListener("pagehide", () => clearInterval(timer), { once: true });

  const syncPanel = () => { panel.hidden = document.getElementById("proj").hidden; };
  for (const id of ["t1", "t2"]) document.getElementById(id).addEventListener("click", syncPanel);

  refresh(true);
  // Expose the lesson to make its state available to the scene and controls.
  window.buxinLesson = { project, scene, set, values, world, sensors };

  return {
    refresh,
    save: () => ({
      ...Object.fromEntries(lesson.controls.filter((c) => c.type !== "press").map((c) => [c.id, values[c.id]])),
      ...world?.save(),
    }),
  };
}
