import {
  loadWorldTemplates, loadWorlds, saveWorlds, newWorld, validateWorld,
  clone, uid, limit, pose, robotHit, worldRunUrl, presetLine, WIDTH, DEPTH,
} from "../core/world-editor.js";
import { createWorldView, frameWorld } from "../sim/world-view.js";
import { OBJECTS } from "../../worlds/object-sizes.js";
import { TRACKS } from "../../worlds/line-tracks/tracks.js";
import { loadCatalogParts, loadBuilds, templateRobot } from "../core/builder.js";
import { loadRobot } from "../core/packages.js";
import { drawBuiltRobot, disposeObject } from "../sim/built-robot.js";
import { disposeAll, sharedRenderer } from "../sim/view3d.js";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));
const round = (v) => Math.round(v * 10) / 10;
const angle = (v) => ((v % 360) + 360) % 360;

export async function showWorldEditor(pages, requestedId) {
  const [templates, parts, originalLine, originalLight] = await Promise.all([
    loadWorldTemplates(), loadCatalogParts(), loadRobot("line-follower"), loadRobot("traffic-light"),
  ]);
  const data = loadWorlds(templates);
  const builds = loadBuilds(parts);
  const robots = new Map([
    ["project:line-follower", { name: "Line Follower Robot", robot: templateRobot(parts, originalLine) }],
    ["project:traffic-light", { name: "Traffic Light", robot: templateRobot(parts, originalLight) }],
    ...builds.robots.map((r) => [`build:${r.id}`, { name: r.name, robot: r }]),
  ]);

  let world = data.worlds.find((w) => w.id === requestedId)
    || data.worlds.find((w) => w.id === data.current)
    || data.worlds[0];
  let selected = null;
  let undo = [], redo = [];
  let drawing = false;
  let message = data.error || "";
  let error = !!data.error;

  const persist = () => {
    const i = data.worlds.findIndex((w) => w.id === world.id);
    if (i >= 0) data.worlds[i] = world;
    else data.worlds.push(world);
    data.current = world.id;
    const ok = saveWorlds(data);
    const status = pages.querySelector("#world-saved");
    if (status) status.textContent = ok
      ? "Saved automatically in this browser."
      : "Could not save. This browser's storage is full or blocked. Download the world file to keep it.";
  };

  if (!world) {
    const first = templates.empty || Object.values(templates)[0];
    world = newWorld(first);
    persist();
  }

  const requestedRobot = new URLSearchParams(location.search).get("robot");
  if (requestedRobot && robots.has(`build:${requestedRobot}`)) {
    world.robot = `build:${requestedRobot}`;
    persist();
    const url = new URL(location.href);
    url.search = `?page=worlds&world=${encodeURIComponent(world.id)}`;
    history.replaceState(null, "", url);
  }

  pages.innerHTML = `
    <section class="panel world-panel">
      <div class="build-top">
        <div><h1>Worlds</h1><p id="world-saved" class="build-muted">Saved automatically in this browser.</p></div>
        <a id="world-run" class="big gold">Use this world →</a>
      </div>
      <div class="build-toolbar">
        <label>My worlds <select id="world-list"></select></label>
        <label>Name <input id="world-name" maxlength="40"></label>
        <button id="world-undo" class="sm">↶ Undo</button>
        <button id="world-redo" class="sm">↷ Redo</button>
        <details class="build-more">
          <summary>More</summary>
          <div>
            <button id="world-copy" class="sm">Make a copy</button>
            <button id="world-download" class="sm">Download world file</button>
            <label class="sm world-import">Open world file<input id="world-import" type="file" accept=".json,application/json"></label>
            <button id="world-delete" class="sm">Delete world</button>
          </div>
        </details>
      </div>

      <h2>1. Start a new world</h2>
      <div class="build-options" id="world-templates">
        ${Object.values(templates).map((t) => `<button class="sm" data-world-template="${esc(t.id)}" title="${esc(t.explain || "")}">+ ${esc(t.name)}</button>`).join("")}
      </div>
      <p class="build-muted world-small">Each choice creates a new world. Your other worlds stay saved.</p>

      <h2>2. Arrange your world</h2>
      <div class="world-tools">
        <label>Robot <select id="world-robot"></select></label>
        <button id="world-select" class="sm blue" aria-pressed="true">Move objects</button>
        <button id="world-draw" class="sm" aria-pressed="false">Draw black line</button>
        <button id="world-camera" class="sm" aria-pressed="false">Top view</button>
        <label class="world-check"><input id="world-snap" type="checkbox" checked> Snap to grid</label>
      </div>
      <p id="world-message" class="build-message" role="status" hidden></p>
      <div class="world-layout">
        <div>
          <div id="world-view" aria-label="3D world editor"></div>
          <p id="world-help" class="build-muted world-small"></p>
        </div>
        <div class="world-side">
          <h3>Add an object</h3>
          <div class="world-palette">
            ${Object.entries(OBJECTS).map(([id, o]) => `<button class="sm" draggable="true" data-world-add="${esc(id)}">${esc(o.name)}</button>`).join("")}
          </div>
          <div id="world-selection" class="world-selection"></div>
        </div>
      </div>

      <div class="world-bottom">
        <div>
          <h3>Objects in this world</h3>
          <div id="world-objects" class="world-objects"></div>
        </div>
        <div>
          <h3>Black lines</h3>
          <p class="build-muted world-small">Line sensors follow black lines. Choose <b>Draw black line</b> to draw your own.</p>
          <div class="build-options">
            <select id="world-line" aria-label="Ready-made line">
              ${TRACKS.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("")}
            </select>
            <button id="world-add-line" class="sm">Add ready-made line</button>
            <button id="world-remove-line" class="sm">Remove last line</button>
            <button id="world-clear-lines" class="sm">Clear all lines</button>
          </div>
          <p id="world-line-count" class="build-muted world-small"></p>
        </div>
      </div>
    </section>`;

  const $ = (id) => pages.querySelector("#" + id);
  const view = createView();

  function notify(text, isError = false) {
    message = text;
    error = isError;
  }

  function remember(snapshot = world) {
    undo.push(clone(snapshot));
    if (undo.length > 100) undo.shift();
    redo = [];
  }

  function change(fn, text = "") {
    const next = clone(world);
    const result = fn(next);
    if (result === false) { render(); return; }
    remember();
    world = next;
    notify(text);
    persist();
    render();
  }

  function chosen() {
    if (selected === "start") return world.robots[0];
    return world.objects.find((o) => o.id === selected) || null;
  }

  function snap(v) {
    return $("world-snap").checked ? Math.round(v / 2) * 2 : round(v);
  }

  function isStationary() {
    const r = robots.get(world.robot)?.robot;
    return !!r && !parts[r.base]?.drive;
  }

  function addObject(type, point = null) {
    if (!Object.hasOwn(OBJECTS, type)) return;
    if (world.objects.length >= 200) {
      notify("This world has 200 objects. Delete an object before adding another.", true);
      render();
      return;
    }
    const d = OBJECTS[type];
    const item = { id: uid(), type, x: 0, z: 0, rotation: 0, scale: 1 };
    if (point) {
      Object.assign(item, limit(snap(point.x), snap(point.z)));
    } else {
      const candidates = [];
      for (let z = -30; z <= 30; z += 10) for (let x = -50; x <= 50; x += 10) candidates.push({ x, z });
      candidates.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
      const start = world.robots[0];
      const free = candidates.find((c) =>
        Math.hypot(c.x - start.x, c.z - start.z) > 16 + Math.max(d.width, d.depth) / 2 &&
        world.objects.every((o) => {
          const other = OBJECTS[o.type];
          return Math.hypot(c.x - o.x, c.z - o.z) >
            (Math.max(d.width, d.depth) + Math.max(other.width, other.depth) * o.scale) / 2;
        }));
      if (!free) {
        notify("There is no clear space to add this object. Drag it from the list onto the world, or move another object.", true);
        render();
        return;
      }
      Object.assign(item, free);
    }
    selected = item.id;
    drawing = false;
    change((w) => { w.objects.push(item); }, `${d.name} added. Drag it to move it.`);
  }

  function openWorld(next) {
    world = next;
    selected = null;
    undo = []; redo = [];
    drawing = false;
    notify("");
    persist();
    const url = new URL(location.href);
    url.search = `?page=worlds&world=${encodeURIComponent(world.id)}`;
    history.replaceState(null, "", url);
    pages.querySelector(".build-more").open = false;
    render();
  }

  function render() {
    if (!robots.has(world.robot)) {
      world.robot = "project:line-follower";
      notify("The robot chosen for this world is no longer available. The Line Follower Robot is selected instead.", true);
      persist();
    }
    if (selected && !chosen()) selected = null;
    $("world-list").innerHTML = data.worlds.map((w) => `<option value="${esc(w.id)}">${esc(w.name)}</option>`).join("");
    $("world-list").value = world.id;
    if (document.activeElement !== $("world-name")) $("world-name").value = world.name;
    $("world-robot").innerHTML = [...robots].map(([id, r]) => `<option value="${esc(id)}">${esc(r.name)}</option>`).join("");
    $("world-robot").value = world.robot;
    $("world-run").href = worldRunUrl(world);
    $("world-undo").disabled = !undo.length;
    $("world-redo").disabled = !redo.length;
    $("world-select").classList.toggle("blue", !drawing);
    $("world-select").setAttribute("aria-pressed", String(!drawing));
    $("world-draw").classList.toggle("blue", drawing);
    $("world-draw").setAttribute("aria-pressed", String(drawing));
    $("world-help").textContent = drawing
      ? "Drag across the floor to draw a black line. Use Top view to make drawing easier."
      : "Drag an object or the robot to move it. Drag empty floor to turn the view.";

    const item = chosen();
    if (item) {
      const start = selected === "start";
      const name = start ? "Robot starting position" : OBJECTS[item.type].name;
      $("world-selection").innerHTML = `
        <b>${esc(name)}</b>
        <div class="world-fields">
          <label>Left / right (cm)<input type="number" data-field="x" min="${-WIDTH / 2}" max="${WIDTH / 2}" step="1" value="${round(item.x)}"></label>
          <label>Back / front (cm)<input type="number" data-field="z" min="${-DEPTH / 2}" max="${DEPTH / 2}" step="1" value="${round(item.z)}"></label>
          <label>Turn (degrees)<input type="number" data-field="rotation" step="15" value="${round(item.rotation)}"></label>
          ${start ? "" : `<label>Size<select data-field="scale">
            ${[["0.5", "Small"], ["1", "Normal"], ["1.5", "Large"], ["2", "Very large"]].map(([v, l]) => `<option value="${v}" ${Number(v) === item.scale ? "selected" : ""}>${l}</option>`).join("")}
            ${[0.5, 1, 1.5, 2].includes(item.scale) ? "" : `<option selected value="${item.scale}">Custom</option>`}
          </select></label>`}
        </div>
        <div class="build-options">
          <button class="sm" data-move="-2,0" aria-label="Move left">← Left</button>
          <button class="sm" data-move="2,0" aria-label="Move right">Right →</button>
          <button class="sm" data-move="0,-2" aria-label="Move back">↑ Back</button>
          <button class="sm" data-move="0,2" aria-label="Move forward">↓ Front</button>
          <button class="sm" data-action="rotate-left">↶ Turn left</button>
          <button class="sm" data-action="rotate-right">↷ Turn right</button>
          ${start ? "" : `<button class="sm" data-action="duplicate">Duplicate</button><button class="sm world-delete" data-action="delete">Delete</button>`}
        </div>`;
    } else {
      $("world-selection").innerHTML = `<p class="build-muted">Select an object or the robot to move or turn it.</p>`;
    }

    $("world-objects").innerHTML = `
      <button class="sm ${selected === "start" ? "blue" : ""}" data-world-select="start" aria-pressed="${selected === "start"}">Robot start</button>
      ${world.objects.map((o, i) => `<button class="sm ${selected === o.id ? "blue" : ""}" data-world-select="${esc(o.id)}" aria-pressed="${selected === o.id}">${i + 1}. ${esc(OBJECTS[o.type].name)}</button>`).join("")}`;
    $("world-line-count").textContent = `${world.lines.length} ${world.lines.length === 1 ? "line" : "lines"} in this world.`;
    $("world-remove-line").disabled = !world.lines.length;
    $("world-clear-lines").disabled = !world.lines.length;

    let text = message, bad = error;
    if (!isStationary()) {
      const hit = robotHit(world, pose(world));
      if (hit) {
        text = `Check: the robot starts too close to ${hit.name}. Move the robot or the object before running.`;
        bad = true;
      }
    }
    const msg = $("world-message");
    msg.hidden = !text;
    msg.textContent = text;
    msg.className = "build-message" + (bad ? " error" : "");
    view.update();
  }

  function removeSelected() {
    if (!selected || selected === "start") return;
    const id = selected;
    selected = null;
    change((w) => { w.objects = w.objects.filter((o) => o.id !== id); }, "Object deleted. Press Undo to put it back.");
  }

  pages.addEventListener("click", (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.dataset.worldTemplate) {
      const template = templates[t.dataset.worldTemplate];
      const next = newWorld(template, world.robot);
      if (isStationary() && template.editor.stationaryStart) {
        next.robots[0] = { id: "start", ...template.editor.stationaryStart };
      }
      openWorld(next);
    } else if (t.dataset.worldAdd) {
      addObject(t.dataset.worldAdd);
    } else if (t.dataset.worldSelect) {
      selected = t.dataset.worldSelect;
      drawing = false;
      notify("");
      render();
    } else if (t.dataset.move) {
      const [dx, dz] = t.dataset.move.split(",").map(Number);
      editSelected((item) => Object.assign(item, limit(item.x + dx, item.z + dz)));
    } else if (t.dataset.action) {
      const action = t.dataset.action;
      if (action === "delete") return removeSelected();
      if (action === "duplicate") {
        const source = chosen();
        if (world.objects.length >= 200) {
          notify("This world has 200 objects. Delete an object before adding another.", true);
          render(); return;
        }
        const copy = { ...clone(source), id: uid() };
        Object.assign(copy, limit(source.x + 10, source.z + 10));
        selected = copy.id;
        change((w) => w.objects.push(copy), "Object duplicated.");
        return;
      }
      const delta = action === "rotate-left" ? 45 : -45;
      editSelected((item) => { item.rotation = angle(item.rotation + delta); });
    }
  });

  // Change the selected item while keeping one undo step.
  function editSelected(fn) {
    change((w) => {
      const item = selected === "start" ? w.robots[0] : w.objects.find((o) => o.id === selected);
      if (item) return fn(item);
      return false;
    });
  }

  $("world-selection").addEventListener("change", (e) => {
    const field = e.target.dataset.field;
    if (!field) return;
    const value = Number(e.target.value);
    if (e.target.value === "" || !Number.isFinite(value)) {
      notify("Enter a number to change this position.", true);
      render(); return;
    }
    if ((field === "x" && Math.abs(value) > WIDTH / 2) || (field === "z" && Math.abs(value) > DEPTH / 2)) {
      notify(`Keep objects inside the world: left / right from -60 to 60, back / front from -40 to 40.`, true);
      render(); return;
    }
    editSelected((item) => { item[field] = field === "rotation" ? angle(value) : value; });
  });

  $("world-list").onchange = (e) => openWorld(data.worlds.find((w) => w.id === e.target.value));
  $("world-name").onchange = (e) => {
    const name = e.target.value.trim() || "My world";
    if (name !== world.name) change((w) => { w.name = name; });
    e.target.value = world.name;
  };
  $("world-robot").onchange = (e) => change((w) => {
    const previousStationary = isStationary();
    w.robot = e.target.value;
    const r = robots.get(w.robot)?.robot;
    const stationary = !!r && !parts[r.base]?.drive;
    const template = templates[w.template].editor;
    if (stationary !== previousStationary && template.stationaryStart) {
      const from = previousStationary ? template.stationaryStart : template.start;
      const to = stationary ? template.stationaryStart : template.start;
      const current = w.robots[0];
      if (current.x === from.x && current.z === from.z && current.rotation === from.rotation) {
        w.robots[0] = { id: "start", ...to };
      }
    }
  });
  $("world-select").onclick = () => { drawing = false; notify(""); render(); };
  $("world-draw").onclick = () => { drawing = true; selected = null; notify(""); render(); };
  $("world-camera").onclick = () => {
    const top = view.toggleTop();
    $("world-camera").textContent = top ? "Angled view" : "Top view";
    $("world-camera").setAttribute("aria-pressed", String(top));
  };

  $("world-add-line").onclick = () => {
    if (world.lines.length >= 50) {
      notify("This world has 50 lines. Remove a line before adding another.", true);
      render(); return;
    }
    const p = presetLine($("world-line").value);
    change((w) => {
      w.lines.push(p.line);
      w.robots[0] = p.start;
    }, "Line added and robot moved to its start.");
  };
  $("world-remove-line").onclick = () => change((w) => { w.lines.pop(); }, "Last line removed.");
  $("world-clear-lines").onclick = () => change((w) => { w.lines = []; }, "Lines cleared. Press Undo to put them back.");

  const doUndo = () => {
    if (!undo.length) return;
    redo.push(clone(world));
    world = undo.pop();
    notify(""); persist(); render();
  };
  const doRedo = () => {
    if (!redo.length) return;
    undo.push(clone(world));
    world = redo.pop();
    notify(""); persist(); render();
  };
  $("world-undo").onclick = doUndo;
  $("world-redo").onclick = doRedo;
  document.addEventListener("keydown", (e) => {
    if (e.target.closest?.("input, select, textarea, [contenteditable]")) return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (key === "z" && !e.shiftKey) { e.preventDefault(); doUndo(); }
      if (key === "y" || (key === "z" && e.shiftKey)) { e.preventDefault(); doRedo(); }
    } else if (key === "Delete" || key === "Backspace") {
      if (selected && selected !== "start") { e.preventDefault(); removeSelected(); }
    } else if (key === "Escape") {
      drawing = false; selected = null; notify(""); render();
    }
  });

  $("world-copy").onclick = () => {
    const copy = clone(world);
    copy.id = uid("w");
    copy.name = (world.name + " copy").slice(0, 40);
    openWorld(copy);
  };
  $("world-delete").onclick = () => {
    if (!confirm(`Delete “${world.name}”?`)) return;
    data.worlds = data.worlds.filter((w) => w.id !== world.id);
    openWorld(data.worlds[0] || newWorld(templates.empty || Object.values(templates)[0]));
  };
  $("world-download").onclick = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(world, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = (world.name.replace(/[^\w-]+/g, "-") || "world") + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    pages.querySelector(".build-more").open = false;
  };
  $("world-import").onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      if (file.size > 2_000_000) throw new Error("This file is too large to open as a world.");
      const imported = validateWorld(JSON.parse(await file.text()), templates);
      imported.id = uid("w");
      openWorld(imported);
      notify("World file opened as a new world.");
      render();
    } catch (err) {
      notify(err instanceof SyntaxError ? "This file could not be read. Choose a world file downloaded from BuxinBlox." : err.message, true);
      render();
    }
  };

  pages.querySelector(".world-palette").addEventListener("dragstart", (e) => {
    const b = e.target.closest("[data-world-add]");
    if (!b) return;
    e.dataTransfer.setData("text/plain", b.dataset.worldAdd);
    e.dataTransfer.effectAllowed = "copy";
  });

  function createView() {
    const container = $("world-view");
    const T = window.THREE;
    let renderer;
    try {
      if (!T) throw new Error("No Three.js");
      renderer = sharedRenderer();
    } catch (e) {
      container.textContent = "3D could not load. You can still add, move and turn objects using the lists and buttons.";
      return { update() {}, toggleTop() { return false; } };
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    container.append(renderer.domElement);
    window.addEventListener("pagehide", () => { renderer.setAnimationLoop(null); disposeAll(scene); });
    const scene = new T.Scene();
    const cam = new T.PerspectiveCamera(40, 1, 1, 1200);
    const orbit = new T.OrbitControls(cam, renderer.domElement);
    orbit.maxPolarAngle = 1.45;
    orbit.minDistance = 25;
    orbit.maxDistance = 600;
    scene.add(new T.HemisphereLight(0xffffff, 0x667755, 0.95));
    const sun = new T.DirectionalLight(0xffffff, 0.6);
    sun.position.set(40, 100, 60);
    scene.add(sun);

    let current = null, currentTemplate = null;
    let robotRoot = null, robotKey = null, token = 0;
    let top = false;
    let drag = null;

    const resize = () => {
      const w = container.clientWidth, h = container.clientHeight;
      if (!w || !h) return;
      const changed = Math.abs(cam.aspect - w / h) > 0.001;
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      if (changed) frameWorld(T, cam, orbit, cam.aspect, top);
    };
    new ResizeObserver(resize).observe(container);
    resize();
    renderer.setAnimationLoop(() => { orbit.update(); renderer.render(scene, cam); });

    const plane = new T.Plane(new T.Vector3(0, 1, 0), 0);
    function ray(e) {
      const rect = renderer.domElement.getBoundingClientRect();
      const r = new T.Raycaster();
      r.setFromCamera(new T.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      ), cam);
      return r;
    }
    function floorPoint(e) {
      return ray(e).ray.intersectPlane(plane, new T.Vector3());
    }

    function pick(e) {
      if (!current) return null;
      const targets = [...current.objects.children];
      if (robotRoot) targets.push(robotRoot);
      const hit = ray(e).intersectObjects(targets, true)[0];
      let o = hit?.object;
      while (o) {
        if (o.userData.objectId) return o.userData.objectId;
        if (o === robotRoot) return "start";
        o = o.parent;
      }
      return null;
    }

    function placeRobot() {
      if (!robotRoot) return;
      const p = pose(world);
      robotRoot.position.set(p.x, 0, p.z);
      robotRoot.rotation.y = p.heading;
    }

    const canvas = renderer.domElement;
    container.addEventListener("pointerdown", (e) => {
      if (e.target !== canvas || e.button !== 0 || drag) return;
      const p = floorPoint(e);
      if (drawing) {
        e.stopPropagation();
        e.preventDefault();
        if (!p || Math.abs(p.x) > WIDTH / 2 || Math.abs(p.z) > DEPTH / 2) return;
        if (world.lines.length >= 50) {
          notify("This world has 50 lines. Remove a line before adding another.", true);
          render(); return;
        }
        const line = { id: uid("l"), points: [[round(p.x), round(p.z)]], closed: false };
        drag = { kind: "draw", before: clone(world), line, pointer: e.pointerId };
        world.lines.push(line);
      } else {
        const id = pick(e);
        if (!id) {
          if (selected) {
            selected = null;
            notify("");
            render();
          }
          return;
        }
        e.stopPropagation();
        selected = id;
        const item = chosen();
        drag = {
          kind: "move", before: clone(world), pointer: e.pointerId,
          dx: p ? item.x - p.x : 0, dz: p ? item.z - p.z : 0,
          x: e.clientX, y: e.clientY, moved: false,
        };
        notify("");
        render();
      }
      orbit.enabled = false;
      canvas.setPointerCapture(e.pointerId);
    }, true);

    canvas.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.pointer) return;
      const p = floorPoint(e);
      if (!p) return;
      if (drag.kind === "draw") {
        const q = limit(round(p.x), round(p.z));
        const pts = drag.line.points;
        const last = pts[pts.length - 1];
        if (Math.hypot(q.x - last[0], q.z - last[1]) >= 1.5 && pts.length < 2000) {
          pts.push([q.x, q.z]);
          current?.update(world, selected);
        }
      } else {
        if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
        drag.moved = true;
        const item = chosen();
        if (!item) return;
        Object.assign(item, limit(snap(p.x + drag.dx), snap(p.z + drag.dz)));
        current?.update(world, selected);
        placeRobot();
      }
    });

    const finish = (e) => {
      if (!drag || (e.pointerId !== undefined && e.pointerId !== drag.pointer)) return;
      const d = drag;
      drag = null;
      orbit.enabled = true;
      if (d.kind === "draw" && d.line.points.length < 2) {
        world = d.before;
        notify("Drag across the floor to draw a longer line.", true);
      } else if (JSON.stringify(d.before) !== JSON.stringify(world)) {
        remember(d.before);
        notify(d.kind === "draw" ? "Black line added." : "");
        persist();
      }
      render();
    };
    canvas.addEventListener("pointerup", finish);
    canvas.addEventListener("pointercancel", finish);
    canvas.addEventListener("lostpointercapture", finish);

    container.addEventListener("dragover", (e) => e.preventDefault());
    container.addEventListener("drop", (e) => {
      e.preventDefault();
      const type = e.dataTransfer.getData("text/plain");
      const p = floorPoint(e);
      if (!Object.hasOwn(OBJECTS, type)) return;
      if (!p || Math.abs(p.x) > WIDTH / 2 || Math.abs(p.z) > DEPTH / 2) {
        notify("Drop the object onto the floor inside the world.", true);
        render(); return;
      }
      addObject(type, p);
    });

    return {
      update() {
        if (currentTemplate !== world.template) {
          if (current) {
            scene.remove(current.root);
            current.root.traverse((o) => {
              o.geometry?.dispose();
              if (o.material) {
                o.material.map?.dispose();
                o.material.dispose();
              }
            });
          }
          currentTemplate = world.template;
          current = createWorldView(T, scene, templates[world.template]);
          scene.background = new T.Color(templates[world.template].background);
        }
        current.update(world, selected);
        canvas.style.cursor = drawing ? "crosshair" : "";
        if (robotKey !== world.robot) {
          robotKey = world.robot;
          const mine = ++token;
          if (robotRoot) { scene.remove(robotRoot); disposeObject(robotRoot); robotRoot = null; }
          const entry = robots.get(world.robot);
          if (entry) {
            drawBuiltRobot(T, entry.robot, parts).then((d) => {
              if (mine !== token) { disposeObject(d.root); return; }
              robotRoot = new T.Group();
              robotRoot.add(d.root);
              const stationary = !parts[entry.robot.base]?.drive;
              if (stationary) d.root.scale.setScalar(2);
              else {
                // An arrow shows which way the robot faces.
                const arrow = new T.Mesh(
                  new T.ConeGeometry(1.8, 4, 3),
                  new T.MeshBasicMaterial({ color: 0x0a73e8 }),
                );
                arrow.rotation.x = Math.PI / 2;
                arrow.position.set(0, 1, 13);
                robotRoot.add(arrow);
              }
              scene.add(robotRoot);
              placeRobot();
            }).catch(() => {
              notify("The robot model could not be shown. You can still edit this world.", true);
            });
          }
        }
        placeRobot();
      },
      toggleTop() {
        top = !top;
        frameWorld(T, cam, orbit, cam.aspect, top);
        return top;
      },
    };
  }

  render();
}
