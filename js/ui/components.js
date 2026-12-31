import { dropdown, statement } from "../blocks/fields.js";
import { findBoards, sensorModels, ultrasonicModels } from "../../parts/model-registry.js";
import { BOARD_PARTS } from "../core/robot.js";

export const BOARD_INFO = {
  "board-uno": { name: "Arduino Uno", led: 13, supply: "USB or 7–12 V (barrel jack or VIN)", logic: "5 V" },
  "board-nano": { name: "Arduino Nano", led: 13, supply: "USB or 7–12 V (VIN)", logic: "5 V" },
  "board-esp32": { name: "ESP32", led: 2, supply: "USB or regulated 5 V (VIN)", logic: "3.3 V" },
};

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));

export const componentDefinitions = [
  statement("bb_board_led", "turn built-in board light %1", [dropdown("V", [["on", "HIGH"], ["off", "LOW"]])], 210, {
    tooltip: "The small light on the board itself: pin 13 on Arduino Uno and Nano, pin 2 on ESP32.",
  }),
];

export function table(headers, rows) {
  return `<div class="arm-table-scroll"><table class="arm-table"><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${
    rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")
  }</tbody></table></div>`;
}

export function boardWiring(id) {
  const b = BOARD_INFO[id];
  if (!b) return [];
  return [
    ["Power", b.supply],
    ["Signal pins", b.logic],
    ["Built-in light", `Pin ${b.led} (on the board, no wire needed)`],
    ["Ground", "GND, shared with the motor or servo supply"],
  ];
}

export function createComponents({ project, settings, scene }) {
  const boardSelect = document.getElementById("board");
  const boardId = () => BOARD_PARTS[boardSelect.value] || "board-uno";
  const hasBoard = () => project.built ? project.hasBoard !== false : project.hasBoard !== false;
  const ledPin = () => BOARD_INFO[boardId()].led;
  let led = false;
  let power = true;
  let ws = null;
  let pinSystem = null;
  let switchToken = 0;

  const panel = document.createElement("div");
  panel.className = "arm-settings component-settings";
  panel.innerHTML = `
    <details id="board-components">
      <summary>Board lights and wiring</summary>
      <div class="board-wiring"></div>
      <label class="component-test"><input type="checkbox" id="board-power-test" checked> Board power (simulation)</label>
      <label class="component-test"><input type="checkbox" id="board-led-test"> Built-in board light (simulation)</label>
      <p class="component-note"></p>
    </details>
    <div class="sensor-components"></div>`;
  settings.panel.append(panel);
  const powerInput = panel.querySelector("#board-power-test");
  const ledInput = panel.querySelector("#board-led-test");

  const boards = () => findBoards(scene.scene);
  function apply() {
    for (const b of boards()) {
      b.controls.setPowerLed(power);
      b.controls.setBuiltInLed(power && led);
    }
    powerInput.checked = power;
    ledInput.checked = led;
  }
  function setLed(on) {
    led = !!on;
    apply();
  }
  powerInput.onchange = () => { power = powerInput.checked; apply(); };
  ledInput.onchange = () => setLed(ledInput.checked);

  function render() {
    const id = boardId();
    panel.querySelector("#board-components").hidden = !hasBoard();
    panel.querySelector(".board-wiring").innerHTML =
      `<p><b>${esc(BOARD_INFO[id].name)}</b></p>` + table(["Connection", "Use"], boardWiring(id));
    panel.querySelector(".component-note").textContent = project.id === "traffic-light"
      ? "The ready-made Traffic Light shows the board light here. Use Edit robot to see the board beside the traffic light."
      : "";
  }

  // Ready-made projects can change their controller on the programming page.
  async function switchModel() {
    const token = ++switchToken;
    const id = boardId();
    const current = boards()[0];
    if (!current || current.id === id) { apply(); return; }
    const mod = await import(new URL(`../../parts/${id}/model.js`, import.meta.url).href);
    if (!mod.createModel || token !== switchToken) return;
    const T = window.THREE;
    const old = current.object;
    const parent = old.parent;
    if (!parent) return;
    const next = mod.createModel(T);
    next.object.scale.copy(old.scale);
    next.object.position.copy(old.position);
    next.object.rotation.copy(old.rotation);
    next.object.visible = old.visible;

    // All ready-made controllers share the same mounting area.
    const car = project.id === "line-follower" || project.robot?.parts?.["robot-car"] || project.lesson?.car;
    if (project.id === "robot-arm") {
      next.object.scale.copy(old.scale);
    } else if (car) {
      const size = localBounds(T, next.object).getSize(new T.Vector3());
      const S = 3.6;
      next.object.scale.setScalar(Math.min(5, 1.6 * S / size.x, 1.4 * S / size.z, 0.4 * S / size.y));
    }
    parent.add(next.object);
    current.dispose();
    apply();
  }

  function conflicts() {
    if (!ws || !pinSystem) return [];
    const used = ws.getBlocksByType("bb_board_led", false).filter((b) => b.isEnabled() && b.getRootBlock().type === "start");
    if (!used.length) return [];
    const issues = [];
    for (const b of used) {
      if (!hasBoard()) {
        issues.push({ block: b, level: "error", message: "Add a board to use the built-in board light." });
        continue;
      }
      for (const g of pinSystem.groups) {
        for (const p of g.pins) {
          const v = pinSystem.pin(p.name);
          if (v !== null && v !== undefined && Number(v) === ledPin()) {
            issues.push({
              block: b, level: project.circuit ? "warning" : "error",
              message: `The built-in board light uses pin ${ledPin()}, and ${g.label} also uses that pin. Change the pin of ${g.label}.`,
            });
          }
        }
      }
    }
    return issues;
  }

  const originalWrite = scene.model.writePin;
  const originalReset = scene.model.reset;
  scene.model.writePin = (pin, on, level = 1) => {
    originalWrite?.(pin, on, level);
    if (hasBoard() && Number(pin) === ledPin()) setLed(on);
  };
  scene.model.reset = (...args) => {
    const result = originalReset?.(...args);
    led = false;
    apply();
    return result;
  };

  let hover = null;
  function setupHover() {
    const renderer = scene.view?.renderer;
    if (!renderer) return;
    const T = window.THREE;
    const canvas = renderer.domElement;
    const tip = document.createElement("div");
    tip.className = "component-tip";
    tip.hidden = true;
    document.getElementById("proj").append(tip);
    let pending = false;
    canvas.addEventListener("pointermove", (e) => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        const rect = canvas.getBoundingClientRect();
        let best = null, bestDistance = 9;
        const labelled = boards().map((b) => ({ ...b, title: BOARD_INFO[b.id]?.name || "Board" }));
        scene.scene?.traverse((o) => {
          if (ultrasonicModels.has(o)) labelled.push({ ...ultrasonicModels.get(o), title: "HC-SR04" });
          if (sensorModels.has(o)) labelled.push({ ...sensorModels.get(o), title: o.name });
        });
        for (const b of labelled) {
          let visible = true;
          for (let o = b.object; o; o = o.parent) if (!o.visible) visible = false;
          if (!visible) continue;
          b.object.updateMatrixWorld(true);
          for (const p of b.pins) {
            const v = b.object.localToWorld(p.position.clone()).project(scene.view.cam);
            const x = rect.left + (v.x + 1) / 2 * rect.width;
            const y = rect.top + (1 - v.y) / 2 * rect.height;
            const d = Math.hypot(x - e.clientX, y - e.clientY);
            if (d < bestDistance && v.z < 1) {
              bestDistance = d;
              best = `${b.title}: ${p.name}`;
            }
          }
        }
        hover = best;
        tip.hidden = !best;
        if (best) {
          tip.textContent = best;
          const host = document.getElementById("proj").getBoundingClientRect();
          tip.style.left = `${e.clientX - host.left + 12}px`;
          tip.style.top = `${e.clientY - host.top + 12}px`;
        }
      });
    });
    canvas.addEventListener("pointerleave", () => { tip.hidden = true; hover = null; });
  }

  render();
  apply();
  setupHover();

  return {
    panel,
    ledPin,
    setLed,
    apply,
    conflicts,
    get state() { return { led, power, hover }; },
    attach(workspace, pins) { ws = workspace; pinSystem = pins; },
    categories(existing) {
      if (!hasBoard()) return existing;
      return [...existing, {
        name: "Board", colour: 180,
        blocks: [
          { kind: "block", type: "bb_board_led", fields: { V: "HIGH" } },
          { kind: "block", type: "bb_board_led", fields: { V: "LOW" } },
        ],
      }];
    },
    arduino(api) {
      return {
        statement(b) {
          if (b.type !== "bb_board_led") return;
          const p = ledPin();
          api.out.add(p);
          return `digitalWrite(${p}, ${b.getFieldValue("V")});`;
        },
      };
    },
    simulate(b) {
      if (b.type === "bb_board_led") setLed(b.getFieldValue("V") !== "LOW");
    },
    async changeBoard() {
      render();
      await switchModel();
    },
    render,
  };
}

function localBounds(T, object) {
  // Measure the object itself without depending on its parents' transforms.
  const box = new T.Box3();
  object.updateMatrix();
  const walk = (o, matrix) => {
    o.updateMatrix();
    const m = o === object ? new T.Matrix4() : new T.Matrix4().multiplyMatrices(matrix, o.matrix);
    if (o.isMesh) {
      o.geometry.computeBoundingBox();
      box.union(o.geometry.boundingBox.clone().applyMatrix4(m));
    }
    for (const c of o.children) walk(c, m);
  };
  walk(object, new T.Matrix4());
  return box;
}
