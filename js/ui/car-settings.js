import { defaultCalibration, normalizeCalibration } from "../../parts/robot-car/calibration.js";
import { CAR_POWER_WARNING } from "../../parts/robot-car/part.js";

export function setupCarSettings({ project, settings, stop, save }) {
  const panel = document.createElement("div");
  panel.className = "arm-settings car-settings";
  const conversion = project.built?.carConversion;
  panel.innerHTML = `
    <details open>
      <summary>Motor direction and speed trim</summary>
      <p>Correct your real car here. Reverse a side if its wheels turn the wrong way. Lower the speed trim of the side that runs faster. Upload the program again after changing these settings.</p>
      <div class="arm-table-scroll">
        <table class="arm-table">
          <thead><tr><th>Motors</th><th>Reverse direction</th><th>Speed trim (0–100%)</th></tr></thead>
          <tbody>
            ${["left", "right"].map((side) => `
            <tr>
              <th>${side === "left" ? "Left" : "Right"} front and rear</th>
              <td><input type="checkbox" id="car-${side}-reverse" aria-label="Reverse ${side} motors"></td>
              <td><input type="number" id="car-${side}-trim" min="0" max="100" step="1" aria-label="${side === "left" ? "Left" : "Right"} motor speed trim"></td>
            </tr>`).join("")}
          </tbody>
        </table>
      </div>
      <p class="arm-error" role="alert" hidden></p>
      <button type="button" class="sm" id="car-calibration-reset">Reset motor settings</button>
    </details>
    ${conversion ? `<details id="car-conversion">
      <summary>Changes made when this car was updated</summary>
      <p>This saved car now uses the four-wheel robot car.</p>
      <ul></ul>
    </details>` : ""}`;

  const error = panel.querySelector(".arm-error");
  const fill = () => {
    const c = settings.carCalibration;
    for (const side of ["left", "right"]) {
      panel.querySelector(`#car-${side}-reverse`).checked = c[side].reverse;
      panel.querySelector(`#car-${side}-trim`).value = c[side].trim;
    }
  };

  if (conversion) {
    const list = panel.querySelector("#car-conversion ul");
    const messages = [
      ...conversion.removed.map((name) => `Removed: ${name}. The four-wheel car does not use a caster.`),
      ...conversion.changed,
      "All other components, pins and saved program blocks were kept.",
    ];
    for (const message of messages) {
      const li = document.createElement("li");
      li.textContent = message;
      list.append(li);
    }
  }

  panel.addEventListener("change", () => {
    const next = normalizeCalibration(settings.carCalibration);
    for (const side of ["left", "right"]) {
      const input = panel.querySelector(`#car-${side}-trim`);
      const value = Number(input.value);
      if (input.value === "" || !Number.isInteger(value) || value < 0 || value > 100) {
        error.hidden = false;
        error.textContent = "Speed trim must be a whole number from 0 to 100.";
        return;
      }
      next[side] = {
        reverse: panel.querySelector(`#car-${side}-reverse`).checked,
        trim: value,
      };
    }
    error.hidden = true;
    error.textContent = "";
    stop();
    settings.carCalibration = next;
    save();
  });

  panel.querySelector("#car-calibration-reset").onclick = () => {
    stop();
    settings.carCalibration = defaultCalibration();
    error.hidden = true;
    fill();
    save();
  };

  fill();
  settings.panel.prepend(panel);

  if (project.built) {
    const warning = document.createElement("p");
    warning.className = "build-warning";
    warning.textContent = CAR_POWER_WARNING;
    settings.panel.querySelector(".build-workspace-info")?.append(warning);
  }

  return {
    load(data) {
      settings.carCalibration = normalizeCalibration(data);
      error.hidden = true;
      fill();
    },
  };
}
