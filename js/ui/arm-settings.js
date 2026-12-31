import {
  JOINTS as FIRST_JOINTS, JOINT_KEYS as FIRST_KEYS, calibrationError,
  defaultSettings as firstDefaults, POWER_WARNING, ESP32_NOTE,
} from "../../projects/robot-arm/config.js";

import { SENSOR_DEFS } from "../../parts/sensor-defs.js";
import { pinLabel } from "../core/pin-blocks.js";

export function setupArmSettings({ project, settings, board, stop, save }) {
  const arm = project.arm;
  const JOINTS = arm.joints || FIRST_JOINTS;
  const JOINT_KEYS = arm.jointKeys || FIRST_KEYS;
  const defaultSettings = arm.defaultSettings || firstDefaults;
  const panel = document.createElement("div");
  panel.className = "arm-settings";
  panel.innerHTML = `
    <details open>
      <summary>Arm speed and servo calibration</summary>
      <p>Set the centre and limits for each servo on your real arm. These values are servo angles from 0° to 180°.</p>
      <label class="arm-speed">Arm speed (degrees per second)
        <input type="number" id="arm-speed" min="10" max="180" step="1">
      </label>
      <div class="arm-table-scroll">
        <table class="arm-table">
          <thead><tr><th>Part</th><th>3D range</th><th>Centre</th><th>Minimum</th><th>Maximum</th><th>Reverse</th></tr></thead>
          <tbody></tbody>
        </table>
      </div>
      <p class="arm-error" role="alert" hidden></p>
      <p>Upload the program again to send calibration changes to your board.</p>
      <button type="button" class="sm" id="arm-calibration-reset">Reset calibration</button>
    </details>
    <details open>
      <summary>Wiring diagram</summary>
      <p class="build-warning">${POWER_WARNING}</p>
      <p class="arm-board-note"></p>
      <div class="arm-wiring-diagram build-wiring"></div>
    </details>
    <details>
      <summary>Component safety</summary>
      <ul>
        <li>Keep fingers away from moving joints and the gripper.</li>
        <li>Place the arm on a flat, stable surface.</li>
        <li>Disconnect power before changing wires.</li>
        <li>Check the calibration slowly before using the full range.</li>
      </ul>
    </details>`;
  settings.panel.prepend(panel);
  if (project.safety?.length) {
    const list = panel.querySelector("ul");
    list.replaceChildren();
    for (const part of project.safety) {
      const item = document.createElement("li");
      const name = document.createElement("b");
      name.textContent = part.name + ": ";
      item.append(name, document.createTextNode(part.notes.join(" ")));
      list.append(item);
    }
  }

  const body = panel.querySelector("tbody");
  const error = panel.querySelector(".arm-error");
  const speedInput = panel.querySelector("#arm-speed");

  function fill() {
    speedInput.value = arm.settings.speed;
    body.replaceChildren();
    for (const key of JOINT_KEYS.filter((k) => arm.active.includes(k))) {
      const j = JOINTS[key];
      const c = arm.settings.calibration[key];
      const row = document.createElement("tr");
      row.dataset.joint = key;
      const name = document.createElement("th");
      name.textContent = j.label;
      const range = document.createElement("td");
      range.textContent = key === "gripper" ? "0–100%" : `${j.min}° to ${j.max}°`;
      row.append(name, range);
      for (const field of ["centre", "min", "max"]) {
        const cell = document.createElement("td");
        const input = document.createElement("input");
        input.type = "number";
        input.min = "0";
        input.max = "180";
        input.step = "1";
        input.value = c[field];
        input.dataset.field = field;
        input.setAttribute("aria-label", `${j.label} servo ${field}`);
        cell.append(input);
        row.append(cell);
      }
      const cell = document.createElement("td");
      const reverse = document.createElement("input");
      reverse.type = "checkbox";
      reverse.checked = c.reverse;
      reverse.dataset.field = "reverse";
      reverse.setAttribute("aria-label", `${j.label} reverse direction`);
      cell.append(reverse);
      row.append(cell);
      body.append(row);
    }
  }

  function commit() {
    const next = arm.save();
    const speed = Number(speedInput.value);
    let problem = "";
    if (speedInput.value === "" || !Number.isFinite(speed) || speed < 10 || speed > 180) {
      problem = "Arm speed must be from 10 to 180 degrees per second.";
    } else next.speed = speed;
    for (const row of body.children) {
      const key = row.dataset.joint;
      const c = {};
      for (const input of row.querySelectorAll("input")) {
        c[input.dataset.field] = input.type === "checkbox" ? input.checked : input.value;
      }
      const issue = calibrationError(c);
      if (issue && !problem) problem = `${JOINTS[key].label}: ${issue}`;
      next.calibration[key] = {
        centre: Number(c.centre), min: Number(c.min), max: Number(c.max), reverse: c.reverse,
      };
    }
    error.hidden = !problem;
    error.textContent = problem;
    if (problem) return;
    stop();
    arm.applySettings(next);
    save();
  }

  panel.addEventListener("change", (e) => {
    if (e.target.matches("input")) commit();
  });
  panel.querySelector("#arm-calibration-reset").onclick = () => {
    stop();
    arm.applySettings(defaultSettings());
    error.hidden = true;
    fill();
    save();
  };

  function refresh() {
    panel.querySelector(".arm-board-note").textContent =
      board.value === "esp32" ? ESP32_NOTE : "Choose Arduino Uno, Nano or classic ESP32.";
  }

  fill();
  refresh();
  return { refresh, load(data) { arm.applySettings(data || defaultSettings()); fill(); } };
}
