import {
  loadCatalogParts, loadBuilds, saveBuilds, newRobot, templateRobot, isBase,
  accepts, mountLabel, attach, detach, setBoard, changePin, assignPins,
  family, availablePins, wiring, warnings, partsList, clone, BOARD_NAMES, role,
} from "../core/builder.js";
import { registry as robotRegistry } from "../../robots/registry.js";
import { isExtraSensor } from "../../parts/sensor-defs.js";
import { envPinProblem } from "../../parts/environment-sensor-defs.js";
import { isElectronics, electronicsPinProblem, sharedI2C } from "../../parts/electronics-defs.js";
import { pinLabel } from "../core/pin-blocks.js";
import { connectionsFor } from "../core/connections.js";
import { mountWiringScreen } from "./wiring-screen.js";
import { loadRobot } from "../core/packages.js";
import { drawBuiltRobot, disposeObject } from "../sim/built-robot.js";
import { disposeAll, sharedRenderer } from "../sim/view3d.js";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));

const WIRE = {
  signal: { colour: "#0a73e8", label: "Signal" },
  input: { colour: "#7c3aed", label: "Sensor" },
  power: { colour: "#d62828", label: "Power" },
  ground: { colour: "#333333", label: "Ground" },
  motor: { colour: "#c77700", label: "Motor" },
};

export async function showBuilder(pages, requestedId) {
  const parts = await loadCatalogParts();
  const bases = Object.values(parts).filter(isBase);
  const defaultBase = bases.find((b) => b.drive) || bases[0];
  const data = loadBuilds(parts);
  let robot = data.robots.find((r) => r.id === requestedId)
    || data.robots.find((r) => r.id === data.current)
    || data.robots[0];

  const templates = await Promise.all(robotRegistry.map((id) => loadRobot(id)));
  let undo = [], redo = [];
  let selected = null;
  let message = "";
  let messageKind = "";

  const persist = () => {
    if (robot) {
      const index = data.robots.findIndex((r) => r.id === robot.id);
      // Preserve block definitions recorded when the robot was programmed.
      if (index >= 0) {
        robot.blockHistory = { ...(data.robots[index].blockHistory || {}), ...(robot.blockHistory || {}) };
        data.robots[index] = robot;
      } else data.robots.push(robot);
      data.current = robot.id;
    }
    const ok = saveBuilds(data);
    const status = pages.querySelector("#build-saved");
    if (status) status.textContent = ok ? "Saved automatically in this browser." : "Could not save. This browser's storage is full or blocked.";
  };

  if (!robot && bases.length) {
    robot = newRobot(parts, defaultBase.id);
    persist();
  }
  if (!robot) {
    pages.innerHTML = `<section class="panel"><h1>Build</h1><p>Add a chassis or another base to the parts library to start building.</p></section>`;
    return;
  }
  assignPins(robot, parts);

  pages.innerHTML = `
    <section class="panel build-panel">
      <div class="build-top">
        <div>
          <h1>Build a robot</h1>
          <p id="build-saved" class="build-muted">Saved automatically in this browser.</p>
        </div>
        <div class="build-options">
          <a id="build-world" class="big">Choose a world</a>
          <a id="build-program" class="big gold">Program my robot →</a>
        </div>
      </div>
      <div class="build-toolbar">
        <label>My robots <select id="build-robots"></select></label>
        <label>Name <input id="build-name" maxlength="40"></label>
        <button id="build-undo" class="sm">↶ Undo</button>
        <button id="build-redo" class="sm">↷ Redo</button>
        <details class="build-more">
          <summary>More</summary>
          <div>
            <button id="build-new" class="sm">New robot</button>
            <button id="build-copy" class="sm">Make a copy</button>
            <button id="build-download" class="sm">Download robot file</button>
            <button id="build-delete" class="sm">Delete robot</button>
          </div>
        </details>
      </div>
      <div class="build-templates">
        <button id="build-new-visible" class="sm">+ New robot</button>
        <span class="build-muted">Or start with a copy:</span>
        ${templates.map((t) => `<button class="sm" data-template="${esc(t.id)}">${esc(t.name)}</button>`).join("")}
      </div>

      <div class="build-choices">
        <div><b>1. Choose a base</b><div id="build-bases" class="build-options"></div></div>
        <div><b>2. Choose a board</b>
          <select id="build-board" aria-label="Robot board">
            ${Object.entries(BOARD_NAMES).map(([id, name]) => `<option value="${id}">${name}</option>`).join("")}
          </select>
        </div>
      </div>

      <h2>3. Add parts</h2>
      <p class="build-muted">Click a mounting point, then choose a part. You can also drag a part onto a mounting point.</p>
      <p id="build-message" class="build-message" role="status" hidden></p>
      <div class="build-layout">
        <div>
          <div id="build-view" aria-label="3D view of your robot"></div>
          <p id="build-view-note" class="build-muted">Drag to turn. Click a yellow circle or a part to select it.</p>
        </div>
        <div>
          <div id="build-mounts" class="build-mounts"></div>
        </div>
      </div>
      <div id="build-selection" class="build-selection"></div>
      <h3>Parts you can add</h3>
      <div id="build-palette" class="build-palette"></div>
    </section>

    <section class="panel">
      <h2>Check your robot</h2>
      <div id="build-warnings"></div>
      <h2>Wiring diagram</h2>
      <div id="build-wiring"></div>
      <details class="build-pins">
        <summary>Change pins</summary>
        <div id="build-pins"></div>
      </details>
      <h2>Parts list</h2>
      <div id="build-list"></div>
    </section>`;

  const $ = (id) => pages.querySelector("#" + id);
  const view = createView($("build-view"), (mount) => {
    selected = mount;
    message = "";
    render();
  }, (mount, partId) => addPart(mount, partId));

  function notify(text, kind = "error") {
    message = text;
    messageKind = kind;
  }

  function commit(next, text = "") {
    undo.push(clone(robot));
    if (undo.length > 100) undo.shift();
    redo = [];
    robot = next;
    notify(text, "ok");
    persist();
    render();
  }

  function fail(error) {
    notify(error, "error");
    render(false);
  }

  function addPart(mountId, partId) {
    const result = attach(robot, parts, mountId, partId);
    if (result.error) return fail(result.error);
    selected = mountId;
    commit(result.robot, `${parts[partId].name} added to ${mountLabel(parts[robot.base].mounts.find((m) => m.id === mountId))}.`);
  }

  function openRobot(next) {
    robot = next;
    undo = []; redo = []; selected = null; message = "";
    assignPins(robot, parts);
    persist();
    const url = new URL(location.href);
    url.search = `?page=build&robot=${encodeURIComponent(robot.id)}`;
    history.replaceState(null, "", url);
    render();
  }

  function render(redraw = true) {
    const base = parts[robot.base];
    $("build-robots").innerHTML = data.robots.map((r) => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join("");
    $("build-robots").value = robot.id;
    if (document.activeElement !== $("build-name")) $("build-name").value = robot.name;
    $("build-program").href = `index.html?build=${encodeURIComponent(robot.id)}`;
    $("build-world").href = `index.html?page=worlds&robot=${encodeURIComponent(robot.id)}`;
    $("build-undo").disabled = !undo.length;
    $("build-redo").disabled = !redo.length;
    $("build-board").value = robot.board;

    $("build-bases").innerHTML = bases.map((b) => `
      <button class="sm ${b.id === robot.base ? "blue" : ""}" data-base="${esc(b.id)}" aria-pressed="${b.id === robot.base}">${esc(b.name)}</button>`).join("");

    $("build-mounts").innerHTML = base.mounts.map((m) => {
      const a = robot.parts.find((p) => p.mount === m.id);
      return `<button class="build-mount ${selected === m.id ? "on" : ""}" data-mount="${esc(m.id)}" aria-pressed="${selected === m.id}">
        <b>${esc(mountLabel(m))}</b>
        <span>${a ? esc(parts[a.part]?.name || a.part) : "+ Empty"}</span>
      </button>`;
    }).join("");

    const mount = base.mounts.find((m) => m.id === selected);
    if (mount) {
      const a = robot.parts.find((p) => p.mount === mount.id);
      if (a) {
        const part = parts[a.part];
        $("build-selection").innerHTML = `
          <div><b>${esc(mountLabel(mount))}: ${esc(part.name)}</b><p>${esc(part.explain || "")}</p></div>
          <div class="build-options">
            ${part.colours ? `<label>Colour <select id="build-colour">${Object.keys(part.colours).map((c) => `<option ${c === a.colour ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label>` : ""}
            <a class="sm build-link" href="index.html?page=parts&part=${encodeURIComponent(part.id)}">Part details</a>
            <button id="build-remove" class="sm">Remove part</button>
          </div>`;
      } else {
        const choices = Object.values(parts).filter((p) => accepts(mount, p));
        $("build-selection").innerHTML = `
          <div><b>${esc(mountLabel(mount))}</b><p>Choose a part for this mounting point.</p></div>
          <div class="build-options">${choices.map((p) => `<button class="sm blue" data-add="${esc(p.id)}">Add ${esc(p.name)}</button>`).join("") || "No matching parts."}</div>`;
      }
    } else {
      $("build-selection").innerHTML = `<p>Select a mounting point to add or remove a part.</p>`;
    }

    const palette = Object.values(parts).filter((p) => !isBase(p) && role(p) !== "board" && base.mounts.some((m) => accepts(m, p)));
    $("build-palette").innerHTML = palette.map((p) => {
      const free = base.mounts.some((m) => accepts(m, p) && !robot.parts.some((a) => a.mount === m.id));
      return `<button class="build-part" draggable="true" data-part="${esc(p.id)}">
        <b>${esc(p.name)}</b><small>${free ? "Add or drag" : "No empty mounting point"}</small>
      </button>`;
    }).join("");

    const msg = $("build-message");
    msg.hidden = !message;
    msg.textContent = message;
    msg.className = "build-message " + messageKind;

    const notes = warnings(robot, parts);
    $("build-warnings").innerHTML = notes.length
      ? `<ul class="build-warnings">${notes.map((n) => `<li><b>Check:</b> ${esc(n)}</li>`).join("")}</ul>`
      : `<p class="build-ok">✓ All parts are connected.</p>`;

    const wires = wiring(robot, parts);
    const shown = robot;
    connectionsFor({ id: "built", built: shown, catalog: parts, config: { pins: [] } }, shown.board).then((list) => {
      if (shown === robot && $("build-wiring")) mountWiringScreen($("build-wiring"), () => ({ board: shown.board, list, title: shown.name }));
    });
    const available = availablePins(robot, parts);
    const signalWires = wires.filter((w) => w.key);
    $("build-pins").innerHTML = signalWires.length ? `
      <div class="build-pin-grid">${signalWires.map((w) => `
        <label>${esc(w.from)} · ${esc(w.fromPin)}
          <select data-pin="${esc(w.key)}">
            ${available.filter((p) => {
              const item = robot.parts.find((a) => a.mount === w.fromPart);
              if (isElectronics(item)) {
                return (!p.inputOnly || item.part === "pot" || (robot.board !== "esp32" && ["lcd", "button", "switch"].includes(item.part)))
                  && !electronicsPinProblem(robot.board, p.pin, item.part, w.key.slice(w.fromPart.length + 1));
              }
              return (w.kind !== "pwm" || p.pwm) && (!p.inputOnly ||
              (w.type === "input" && isExtraSensor(item?.part)))
              && !envPinProblem(robot.board, p.pin, item?.part, w.fromPin);
            }).map((p) => {
              const bus = (wire) => ({ part: robot.parts.find((a) => a.mount === wire.fromPart)?.part, pinName: wire.fromPin });
              const used = signalWires.find((o) => o.key !== w.key && o.pin === p.pin
                && !((bus(o).part === "lcd" || bus(w).part === "lcd") && sharedI2C(bus(o), bus(w))));
              return `<option value="${p.pin}" ${p.pin === w.pin ? "selected" : ""}>${pinLabel(robot.board, p.pin)}${used ? " — used" : ""}</option>`;
            }).join("")}
          </select>
        </label>`).join("")}
      </div>
      <button id="build-auto" class="sm">Assign pins automatically</button>` : `<p>No pins are assigned yet.</p>`;

    $("build-list").innerHTML = `
      <table class="build-table">
        <thead><tr><th>Part</th><th>Quantity</th></tr></thead>
        <tbody>${partsList(robot, parts).map((p) => `<tr><td>${esc(p.name)}</td><td>${p.count}</td></tr>`).join("")}</tbody>
      </table>`;

    if (redraw) view.show(robot, selected);
    else view.select(selected);
  }

  pages.addEventListener("click", (e) => {
    const baseButton = e.target.closest("[data-base]");
    if (baseButton) {
      const id = baseButton.dataset.base;
      if (id === robot.base) return;
      const next = newRobot(parts, id, robot.name, robot.board);
      next.id = robot.id;
      next.blockHistory = robot.blockHistory || {};
      selected = null;
      commit(next, `Changed to ${parts[id].name}. Press Undo to get your previous robot back.`);
      return;
    }
    const mountButton = e.target.closest("[data-mount]");
    if (mountButton) {
      selected = mountButton.dataset.mount;
      message = "";
      render(false);
      return;
    }
    const addButton = e.target.closest("[data-add]");
    if (addButton) return addPart(selected, addButton.dataset.add);

    const paletteButton = e.target.closest("[data-part]");
    if (paletteButton) {
      const part = parts[paletteButton.dataset.part];
      const mounts = parts[robot.base].mounts;
      const current = mounts.find((m) => m.id === selected);
      const free = (m) => !robot.parts.some((a) => a.mount === m.id);
      const target = current && accepts(current, part) && free(current)
        ? current
        : mounts.find((m) => accepts(m, part) && free(m));
      if (!target) return fail(`There is no empty mounting point for ${part.name}. Remove a part or choose another base.`);
      return addPart(target.id, part.id);
    }

    const template = e.target.closest("[data-template]");
    if (template) {
      const source = templates.find((t) => t.id === template.dataset.template);
      openRobot(templateRobot(parts, source, robot.board));
      pages.querySelector(".build-more").open = false;
    }
  });

  // Delegated controls are recreated on each render.
  pages.addEventListener("click", (e) => {
    if (e.target.id === "build-remove" && selected) {
      commit(detach(robot, parts, selected), "Part removed. Press Undo to put it back.");
    }
    if (e.target.id === "build-auto") {
      const next = clone(robot);
      next.pins[family(next.board)] = {};
      const error = assignPins(next, parts);
      if (error) fail(error);
      else commit(next, "Pins assigned automatically.");
    }
  });

  pages.addEventListener("change", (e) => {
    if (e.target.matches("[data-pin]")) {
      const result = changePin(robot, parts, e.target.dataset.pin, e.target.value);
      if (result.error) fail(result.error);
      else commit(result.robot, "Pin changed.");
    }
    if (e.target.id === "build-colour" && selected) {
      const next = clone(robot);
      next.parts.find((p) => p.mount === selected).colour = e.target.value;
      commit(next);
    }
  });

  pages.addEventListener("dragstart", (e) => {
    const part = e.target.closest("[data-part]");
    if (!part) return;
    e.dataTransfer.setData("text/plain", part.dataset.part);
    e.dataTransfer.effectAllowed = "copy";
  });
  $("build-mounts").addEventListener("dragover", (e) => {
    const target = e.target.closest("[data-mount]");
    if (target) {
      e.preventDefault();
      target.classList.add("drag");
    }
  });
  $("build-mounts").addEventListener("dragleave", (e) => e.target.closest("[data-mount]")?.classList.remove("drag"));
  $("build-mounts").addEventListener("drop", (e) => {
    const target = e.target.closest("[data-mount]");
    if (!target) return;
    e.preventDefault();
    target.classList.remove("drag");
    const partId = e.dataTransfer.getData("text/plain");
    if (parts[partId]) addPart(target.dataset.mount, partId);
  });

  $("build-board").onchange = (e) => {
    const result = setBoard(robot, parts, e.target.value);
    if (result.error) fail(result.error);
    else commit(result.robot, `Using ${BOARD_NAMES[e.target.value]}. Check the wiring diagram.`);
  };
  $("build-robots").onchange = (e) => openRobot(data.robots.find((r) => r.id === e.target.value));
  $("build-name").onchange = (e) => {
    const name = e.target.value.trim() || "My robot";
    if (name === robot.name) { e.target.value = name; return; }
    const next = clone(robot);
    next.name = name;
    commit(next);
  };

  const doUndo = () => {
    if (!undo.length) return;
    redo.push(clone(robot));
    robot = undo.pop();
    message = "";
    persist(); render();
  };
  const doRedo = () => {
    if (!redo.length) return;
    undo.push(clone(robot));
    robot = redo.pop();
    message = "";
    persist(); render();
  };
  $("build-undo").onclick = doUndo;
  $("build-redo").onclick = doRedo;
  document.addEventListener("keydown", (e) => {
    if (e.target.matches("input, select, textarea")) return;
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key === "z" && !e.shiftKey) { e.preventDefault(); doUndo(); }
    if (key === "y" || (key === "z" && e.shiftKey)) { e.preventDefault(); doRedo(); }
  });

  const closeMore = () => { pages.querySelector(".build-more").open = false; };
  $("build-new").onclick = () => {
    closeMore();
    openRobot(newRobot(parts, defaultBase.id, `My robot ${data.robots.length + 1}`));
  };
  $("build-new-visible").onclick = () => $("build-new").click();
  $("build-copy").onclick = () => {
    closeMore();
    const copy = clone(robot);
    copy.id = newRobot(parts, robot.base).id;
    copy.name = (robot.name + " copy").slice(0, 40);
    openRobot(copy);
  };
  $("build-delete").onclick = () => {
    closeMore();
    if (!confirm(`Delete “${robot.name}” and its program?`)) return;
    data.robots = data.robots.filter((r) => r.id !== robot.id);
    try { localStorage.removeItem(`bb2-built-${robot.id}`); } catch (e) {}
    openRobot(data.robots[0] || newRobot(parts, defaultBase.id));
  };
  $("build-download").onclick = () => {
    closeMore();
    const file = { ...clone(robot) };
    delete file.blockHistory;
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = (robot.name.replace(/[^\w-]+/g, "-") || "robot") + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  render();
}

function createView(container, onSelect, onDrop) {
  const T = window.THREE;
  let renderer;
  try {
    if (!T) throw new Error("No Three.js");
    renderer = sharedRenderer();
  } catch (e) {
    container.textContent = "3D could not load. You can still add parts using the mounting point list.";
    return { show() {}, select() {} };
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  container.append(renderer.domElement);
  window.addEventListener("pagehide", () => { renderer.setAnimationLoop(null); disposeAll(scene); });
  const scene = new T.Scene();
  scene.background = new T.Color(0xf5f8fe);
  const cam = new T.PerspectiveCamera(40, 1, 0.1, 500);
  const orbit = new T.OrbitControls(cam, renderer.domElement);
  orbit.enableDamping = true;
  scene.add(new T.HemisphereLight(0xffffff, 0x557744, 0.95));
  const sun = new T.DirectionalLight(0xffffff, 0.55);
  sun.position.set(5, 10, 8);
  scene.add(sun);

  let content = null, markers = null, token = 0, framedBase = null;
  const resize = () => {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(container);
  resize();
  renderer.setAnimationLoop(() => {
    orbit.update();
    renderer.render(scene, cam);
  });

  function select(id) {
    if (!markers) return;
    for (const m of markers.children) {
      const on = m.userData.mount === id;
      m.material.color.setHex(on ? 0x0a73e8 : 0xffc41f);
      m.scale.setScalar(on ? 1.5 : 1);
    }
  }

  function pick(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    const point = new T.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    const ray = new T.Raycaster();
    ray.setFromCamera(point, cam);
    if (markers) {
      const hit = ray.intersectObjects(markers.children, true)[0];
      if (hit) return hit.object.userData.mount;
    }
    if (content) {
      const hit = ray.intersectObject(content, true)[0];
      let o = hit?.object;
      while (o) {
        if (o.userData.mount && o.userData.mount !== "base") return o.userData.mount;
        o = o.parent;
      }
    }
    return null;
  }

  let down = null;
  renderer.domElement.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener("pointerup", (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]);
    down = null;
    if (moved > 5) return;
    const id = pick(e);
    if (id) onSelect(id);
  });
  renderer.domElement.addEventListener("dragover", (e) => e.preventDefault());
  renderer.domElement.addEventListener("drop", (e) => {
    e.preventDefault();
    const part = e.dataTransfer.getData("text/plain");
    const id = pick(e);
    if (part && id) onDrop(id, part);
  });

  return {
    async show(robot, selected) {
      const mine = ++token;
      const parts = await loadCatalogParts();
      const drawn = await drawBuiltRobot(T, clone(robot), parts);
      if (mine !== token) { disposeObject(drawn.root); return; }
      if (content) { scene.remove(content); disposeObject(content); }
      if (markers) scene.remove(markers);
      content = drawn.root;
      scene.add(content);
      markers = new T.Group();
      for (const m of parts[robot.base].mounts) {
        const occupied = robot.parts.some((p) => p.mount === m.id);
        if (occupied) continue;
        const marker = new T.Mesh(
          new T.SphereGeometry(0.55, 16, 12),
          new T.MeshBasicMaterial({ color: 0xffc41f, depthTest: false }),
        );
        marker.position.set(m.position[0], m.position[1] + 0.4, m.position[2]);
        marker.renderOrder = 10;
        marker.userData.mount = m.id;
        markers.add(marker);
      }
      scene.add(markers);
      select(selected);
      const note = document.getElementById("build-view-note");
      if (note) note.textContent = drawn.notes.join(" ") || "Drag to turn. Click a yellow circle or a part to select it.";

      if (framedBase !== robot.base) {
        framedBase = robot.base;
        // Frame the whole base, including its mounting points, so the camera stays steady.
        const box = new T.Box3().setFromObject(content);
        for (const m of parts[robot.base].mounts) box.expandByPoint(new T.Vector3(...m.position));
        const sphere = box.getBoundingSphere(new T.Sphere());
        const radius = Math.max(sphere.radius * 1.05, 4);
        const vertical = T.MathUtils.degToRad(cam.fov);
        const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * cam.aspect);
        const distance = radius / Math.sin(Math.min(vertical, horizontal) / 2);
        cam.position.copy(sphere.center).addScaledVector(new T.Vector3(1.1, 1.1, 1.6).normalize(), distance);
        orbit.target.copy(sphere.center);
        orbit.update();
      }
    },
    select,
  };
}
