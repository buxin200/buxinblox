// Moves and switches the things in a world while a program runs: gas, lamps, flames, people and furniture.
import { OBJECTS } from "../../worlds/object-sizes.js";
import { canDrag, hasSwitch, kindOf, isOn } from "../core/world-signals.js";
import { sizeOf, clone } from "../core/world-editor.js";
import { say } from "./toast.js";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));
const SWITCH = { gas: "Gas", light: "Lamp", flame: "Flame", person: "Person" };

// "Lamp 1", "Lamp 2", ... Things that sensors notice come first.
function names(objects) {
  const total = {}, seen = {};
  for (const o of objects) total[o.type] = (total[o.type] || 0) + 1;
  return objects.map((o) => {
    seen[o.type] = (seen[o.type] || 0) + 1;
    return { id: o.id, kind: kindOf(o), name: OBJECTS[o.type].name + (total[o.type] > 1 ? ` ${seen[o.type]}` : "") };
  }).sort((a, b) => !!b.kind - !!a.kind);
}

export function createWorldControls({ scene, edited, host, save, layout = {} }) {
  const data = edited.data;
  const original = edited.original || clone(data);
  const model = scene.model;
  const items = names(data.objects.filter(canDrag));
  const find = (id) => data.objects.find((o) => o.id === id);
  let worldId = edited.template.id;
  let selected = items[0]?.id || null;

  const box = document.createElement("div");
  box.className = "world-controls";
  host.append(box);
  if (items.length) {
    box.innerHTML = `
      ${items.some((i) => i.kind === "sound") ? `<button type="button" class="lesson-button" data-world="clap">Clap!</button>` : ""}
      <label>Object <select aria-label="Object in the world">${items.map((i) => `<option value="${esc(i.id)}">${esc(i.name)}</option>`).join("")}</select></label>
      <button type="button" class="lesson-button secondary" data-move="-5,0" aria-label="Move left">←</button>
      <button type="button" class="lesson-button secondary" data-move="0,-5" aria-label="Move away">↑</button>
      <button type="button" class="lesson-button secondary" data-move="0,5" aria-label="Move closer">↓</button>
      <button type="button" class="lesson-button secondary" data-move="5,0" aria-label="Move right">→</button>
      <button type="button" class="lesson-button" data-world="switch"></button>
      <button type="button" class="lesson-button secondary" data-world="back">Put everything back</button>
      <p class="world-controls-tip">You can also drag things in the 3D view, even while the program runs.</p>`;
  }
  const select = box.querySelector("select");
  const toggle = box.querySelector('[data-world="switch"]');

  function render() {
    if (!select) return;
    select.value = selected;
    const o = find(selected);
    toggle.hidden = !hasSwitch(o);
    toggle.textContent = `${SWITCH[kindOf(o)]}: ${isOn(o) ? "on" : "off"}`;
    toggle.setAttribute("aria-pressed", String(isOn(o)));
  }
  function choose(id, ring = true) {
    selected = id;
    render();
    model.selectObject?.(ring ? id : null);
  }
  function change(id, values) {
    const done = model.changeObject(id, values);
    model.selectObject?.(selected);
    render();
    return done;
  }
  // Keeps a whole object inside the world.
  function place(id, x, z) {
    const o = find(id), d = OBJECTS[o.type], size = sizeOf(data);
    const a = (o.rotation || 0) * Math.PI / 180, s = o.scale || 1, w = d.width * s * (o.scaleX || 1), l = d.depth * s;
    const hx = (Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * l) / 2;
    const hz = (Math.abs(Math.sin(a)) * w + Math.abs(Math.cos(a)) * l) / 2;
    const fit = (v, half) => Math.max(-half, Math.min(half, v));
    return change(id, { x: fit(x, size.width / 2 - hx), z: fit(z, size.depth / 2 - hz) });
  }

  if (select) select.onchange = () => choose(select.value);
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.move) {
      const [dx, dz] = b.dataset.move.split(",").map(Number);
      // A walking person moves on from where it is now.
      const o = model.liveWorld().objects.find((x) => x.id === selected);
      if (!place(selected, o.x + dx, o.z + dz)) say("The car is in the way.");
      save();
    } else if (b.dataset.world === "clap") {
      for (const i of items) if (i.kind === "sound") model.clap(i.id);
    } else if (b.dataset.world === "switch") {
      change(selected, { off: isOn(find(selected)) });
      save();
    } else if (b.dataset.world === "back") {
      let blocked = false;
      for (const o of original.objects) {
        const now = find(o.id);
        if (!now || !canDrag(o)) continue;
        if ((now.x !== o.x || now.z !== o.z || !!now.off !== !!o.off) && !model.changeObject(o.id, { x: o.x, z: o.z, off: !!o.off })) blocked = true;
      }
      choose(selected, false);
      save();
      if (blocked) say("The car is in the way of one object. Press Reset above the 3D view, then try again.");
    }
  });

  // Dragging in the 3D view.
  const T = window.THREE;
  const { cam, renderer, orbit } = scene.view;
  const area = renderer.domElement.parentElement;
  const ray = (e) => {
    const r = renderer.domElement.getBoundingClientRect();
    const caster = new T.Raycaster();
    caster.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam);
    return caster;
  };
  const floor = (e) => ray(e).ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3());
  function pick(e) {
    const targets = [];
    scene.scene.traverseVisible((o) => { if (o.userData.objectId || o.userData.sensorRobot) targets.push(o); });
    for (const hit of ray(e).intersectObjects(targets, true)) {
      for (let o = hit.object; o; o = o.parent) {
        if (o.userData.sensorRobot) return null;
        if (o.userData.objectId) {
          const id = o.userData.objectId;
          if (items.some((i) => i.id === id)) return id;
          break; // A wall. Things behind it can still be chosen.
        }
      }
    }
    return null;
  }
  let drag = null;
  area.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target !== renderer.domElement) return;
    const id = pick(e), start = id && floor(e);
    if (!start) return;
    const o = model.liveWorld().objects.find((x) => x.id === id);
    drag = { id, start, x: o.x, z: o.z, px: e.clientX, py: e.clientY, moved: false, orbit: orbit.enabled, pointer: e.pointerId };
    orbit.enabled = false;
    choose(id);
  }, true);
  window.addEventListener("pointermove", (e) => {
    if (!drag || drag.pointer !== e.pointerId) return;
    if (Math.hypot(e.clientX - drag.px, e.clientY - drag.py) > 5) drag.moved = true;
    const p = drag.moved && floor(e);
    if (p) place(drag.id, drag.x + p.x - drag.start.x, drag.z + p.z - drag.start.z);
  });
  const end = (e) => {
    if (!drag || drag.pointer !== e.pointerId) return;
    const d = drag;
    drag = null;
    orbit.enabled = d.orbit;
    if (d.moved) save();
    else if (kindOf(find(d.id)) === "sound" && e.type === "pointerup") model.clap(d.id);
  };
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
  render();

  return {
    element: box, items,
    choose(id) { worldId = id; },
    // Only the things that differ from the ready-made world.
    save() {
      const moved = {};
      for (const o of original.objects) {
        const now = find(o.id);
        if (now && (now.x !== o.x || now.z !== o.z || !!now.off !== !!o.off)) moved[o.id] = { x: now.x, z: now.z, ...(now.off ? { off: true } : {}) };
      }
      return { world: worldId, layout: { ...layout, [edited.template.id]: moved } };
    },
  };
}

// The same controls for a student's own robot. Changes are saved with the robot.
export function setupRobotWorld({ scene, edited, robotId }) {
  if (!edited.data.objects.some((o) => kindOf(o))) return;
  const panel = document.createElement("section");
  panel.className = "lesson-controls";
  panel.setAttribute("aria-label", "Things in the environment");
  panel.innerHTML = `<div class="lesson-controls-head"><b>Environment</b></div>`;
  document.getElementById("proj").after(panel);
  createWorldControls({
    scene, edited, host: panel,
    save() {
      try {
        const store = JSON.parse(localStorage.getItem("bb2-built-robots"));
        const robot = store.robots.find((r) => r.id === robotId);
        if (!robot?.world || robot.world.id !== edited.data.id) return;
        robot.world.objects = clone(edited.data.objects);
        localStorage.setItem("bb2-built-robots", JSON.stringify(store));
      } catch (e) {
        say("Could not save the environment.");
      }
    },
  });
  for (const id of ["t1", "t2"]) {
    document.getElementById(id).addEventListener("click", () => { panel.hidden = document.getElementById("proj").hidden; });
  }
}
