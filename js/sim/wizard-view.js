import { drawBuiltRobot, disposeObject } from "./built-robot.js";
import { createWorldView, disposeWorld, frameWorld } from "./world-view.js";
import { radians } from "../core/world-editor.js";
import { lineDistance } from "../core/lines.js";
import { prepareObjects } from "../../worlds/objects.js";
import { createMainView, sharedRenderer, takePicture } from "./view3d.js";
import { cursorZoom } from "./cursor-zoom.js";
import { hasRobotPicture, pictureDirection, saveRobotPicture } from "./pictures.js";

export function createWizardView(container, parts, templates, events) {
  const T = window.THREE;
  try {
    if (!T) throw new Error("No Three.js");
    sharedRenderer();
  } catch (e) {
    container.textContent = "3D could not load. Use the buttons to add and move items.";
    return { show() {}, destroy() {} };
  }
  // Each view listens on its own surface, because the canvas inside it is shared.
  const canvas = document.createElement("div");
  canvas.style.cssText = "width:100%;height:100%";
  container.append(canvas);
  const overlay = document.createElement("div");
  overlay.className = "wz-markers";
  container.append(overlay);

  const scene = new T.Scene();
  scene.background = new T.Color(0xf5f8fe);
  const cam = new T.PerspectiveCamera(40, 1, 0.1, 1500);
  const orbit = new T.OrbitControls(cam, canvas);
  orbit.maxPolarAngle = 1.5;
  cursorZoom(T, scene, cam, orbit, canvas);
  scene.add(new T.HemisphereLight(0xffffff, 0x667788, 0.95));
  const sun = new T.DirectionalLight(0xffffff, 0.6);
  sun.position.set(5, 10, 8);
  scene.add(sun);

  let robot = null, drawn = null, worldView = null, mode = null;
  let signature = "", token = 0, markers = [], state = null, destroyed = false;
  let highlight = null;

  let framedRadius = 0;
  const frame = (keepAngle = false) => {
    if (!robot || !drawn) return;
    const aspect = Math.max((container.clientWidth || 1) / (container.clientHeight || 1), 0.2);
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    if (mode === "environment") {
      cam.near = 1;
      cam.updateProjectionMatrix();
      frameWorld(T, cam, orbit, aspect, false, templates[robot.world.template].editor.size);
      orbit.minDistance = 20;
    } else {
      cam.near = 0.1;
      cam.updateProjectionMatrix();
      const box = new T.Box3().setFromObject(drawn.root);
      // The car fills the view. Other robots leave room for all their mounting points.
      const car = robot.base === "robot-car";
      if (!car) for (const m of parts[robot.base].mounts) box.expandByPoint(new T.Vector3(...m.position));
      const sphere = box.getBoundingSphere(new T.Sphere());
      framedRadius = sphere.radius;
      const radius = Math.max(sphere.radius * (car ? 0.85 : 1.05), 4);
      const vertical = T.MathUtils.degToRad(cam.fov);
      const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * aspect);
      const distance = radius / Math.sin(Math.min(vertical, horizontal) / 2);
      const direction = robot.base === "traffic-light-pole" ? new T.Vector3(0.45, 0.45, 1.6)
        : robot.base === "arm-base" ? new T.Vector3(0.85, 0.45, 1)
        : new T.Vector3(1.1, 1.2, 1.6);
      if (keepAngle) direction.copy(cam.position).sub(orbit.target);
      cam.position.copy(sphere.center).addScaledVector(direction.normalize(), distance);
      orbit.target.copy(sphere.center);
      orbit.minDistance = 3;
      orbit.maxDistance = 150;
      orbit.update();
    }
  };

  let lastSize = "";
  const onResize = (w, h) => {
    const size = `${w}:${h}`;
    if (size !== lastSize) { lastSize = size; frame(); }
  };

  function positionMarkers() {
    for (const m of markers) {
      const p = new T.Vector3(...m.position).project(cam);
      m.el.style.left = `${(p.x + 1) * 50}%`;
      m.el.style.top = `${(1 - p.y) * 50}%`;
      m.el.hidden = p.z > 1 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05;
    }
  }

  const main = createMainView({
    container, host: canvas, scene, cam, onResize,
    update() {
      orbit.update();
      cam.updateMatrixWorld();
      positionMarkers();
    },
  });

  // Keeps a small picture of the student's robot for the My robots page.
  let pictureTimer = 0;
  const savePicture = () => {
    clearTimeout(pictureTimer);
    pictureTimer = 0;
    if (!drawn || !robot || hasRobotPicture(robot)) return;
    try { saveRobotPicture(robot, takePicture(drawn.root, pictureDirection(robot))); } catch (e) { console.warn(e); }
  };
  const queuePicture = () => {
    clearTimeout(pictureTimer);
    pictureTimer = setTimeout(savePicture, 1200);
  };

  function ray(e) {
    const rect = canvas.getBoundingClientRect();
    const point = new T.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    const r = new T.Raycaster();
    r.setFromCamera(point, cam);
    return r;
  }

  function nearestMarker(e) {
    const rect = canvas.getBoundingClientRect();
    let best = null, distance = Infinity;
    for (const m of markers) {
      const p = new T.Vector3(...m.position).project(cam);
      const d = Math.hypot((p.x + 1) / 2 * rect.width + rect.left - e.clientX, (1 - p.y) / 2 * rect.height + rect.top - e.clientY);
      if (d < distance) { distance = d; best = m.el.dataset.place; }
    }
    return best;
  }

  function floor(e) {
    const p = new T.Vector3();
    return ray(e).ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), p) ? p : null;
  }

  function pick(e) {
    const r = ray(e);
    if (mode === "robot") {
      if (!drawn) return null;
      const hit = r.intersectObject(drawn.root, true)[0];
      let o = hit?.object;
      while (o) {
        if (o.userData.mount && o.userData.mount !== "base") return o.userData.mount;
        o = o.parent;
      }
      return null;
    }
    if (!worldView) return null;
    const targets = [...worldView.view.meshes.values()];
    if (drawn) targets.push(drawn.root);
    const hit = r.intersectObjects(targets, true)[0];
    let o = hit?.object;
    while (o) {
      if (o.userData.objectId) return o.userData.objectId;
      if (drawn && o === drawn.root) return "start";
      o = o.parent;
    }
    const p = floor(e);
    if (!p) return null;
    let best = null, distance = 3.5;
    for (const line of robot.world.lines) {
      const d = lineDistance(line, p.x, p.z);
      if (d < distance) { distance = d; best = line.id; }
    }
    return best;
  }

  let drag = null;
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !robot) return;
    const id = pick(e);
    drag = { id, x: e.clientX, y: e.clientY, start: floor(e), moved: false, pointer: e.pointerId };
    if (mode === "environment" && id) {
      orbit.enabled = false;
      canvas.setPointerCapture(e.pointerId);
      events.select(id);
    }
  }, true);

  canvas.addEventListener("pointermove", (e) => {
    if (!drag || drag.pointer !== e.pointerId) return;
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) drag.moved = true;
    if (mode !== "environment" || !drag.id || !drag.moved || !drag.start) return;
    const p = floor(e);
    if (!p) return;
    if (!drag.began) {
      drag.began = true;
      events.beginDrag(drag.id);
    }
    events.drag(drag.id, p.x - drag.start.x, p.z - drag.start.z);
  });

  const end = (e) => {
    if (!drag || drag.pointer !== e.pointerId) return;
    const d = drag;
    drag = null;
    orbit.enabled = true;
    if (d.began) events.endDrag();
    else if (e.type === "pointerup" && !d.moved) events.select(d.id);
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);

  canvas.addEventListener("dragover", (e) => e.preventDefault());
  canvas.addEventListener("drop", (e) => {
    e.preventDefault();
    const data = e.dataTransfer.getData("text/plain");
    if (data) events.drop(data, pick(e), floor(e), nearestMarker(e));
  });

  function drawHighlight() {
    if (highlight) {
      scene.remove(highlight);
      disposeObject(highlight);
      highlight = null;
    }
    if (!state?.selected || !robot) return;
    const selected = state.selected;
    if (mode === "robot") {
      // A blue frame around the selected part.
      const box = new T.Box3();
      drawn?.root.traverse((o) => { if (o.userData.mount === selected) box.expandByObject(o); });
      if (box.isEmpty()) return;
      highlight = new T.Box3Helper(box.expandByScalar(0.2), 0x0a73e8);
      scene.add(highlight);
      return;
    }
    const line = robot.world.lines.find((l) => l.id === selected);
    if (line) {
      const pts = line.points.map(([x, z]) => new T.Vector3(x, 0.25, z));
      if (line.closed) pts.push(pts[0].clone());
      const path = new T.CurvePath();
      for (let i = 0; i < pts.length - 1; i++) {
        if (pts[i].distanceTo(pts[i + 1]) > 0.001) path.add(new T.LineCurve3(pts[i], pts[i + 1]));
      }
      if (path.curves.length) {
        highlight = new T.Mesh(
          new T.TubeGeometry(path, Math.min(400, pts.length * 3), 0.45, 6, false),
          new T.MeshBasicMaterial({ color: 0x0a73e8 }),
        );
      }
    } else if (selected === "start") {
      highlight = new T.Mesh(
        new T.RingGeometry(11, 12, 48),
        new T.MeshBasicMaterial({ color: 0x0a73e8, side: T.DoubleSide }),
      );
      highlight.rotation.x = -Math.PI / 2;
      highlight.position.set(robot.world.robots[0].x, 0.3, robot.world.robots[0].z);
    }
    if (highlight) scene.add(highlight);
  }

  function updateScene() {
    if (!robot) return;
    const template = templates[robot.world.template];
    if (worldView && worldView.template !== robot.world.template) {
      scene.remove(worldView.view.root);
      disposeWorld(worldView.view.root);
      worldView = null;
    }
    if (!worldView) worldView = { template: robot.world.template, view: createWorldView(T, scene, template) };
    worldView.view.root.visible = mode === "environment";
    if (mode === "environment") worldView.view.update(robot.world, state.selected);

    if (drawn) {
      if (mode === "environment") {
        const p = robot.world.robots[0];
        drawn.root.position.set(p.x, 0, p.z);
        drawn.root.rotation.y = radians(p.rotation);
        drawn.root.scale.setScalar(parts[robot.base].drive ? 1 : 2);
      } else {
        drawn.root.position.set(0, 0, 0);
        drawn.root.rotation.y = 0;
        drawn.root.scale.setScalar(1);
      }
    }
    overlay.replaceChildren();
    markers = [];
    if (mode === "robot") {
      for (const m of parts[robot.base].mounts) {
        if (!state.targets?.includes(m.id)) continue;
        const el = document.createElement("button");
        el.type = "button";
        el.className = "wz-marker";
        el.title = m.label || m.id;
        el.setAttribute("aria-label", `Place on ${m.label || m.id}`);
        el.dataset.place = m.id;
        el.textContent = "+";
        el.onclick = () => events.place(m.id);
        el.addEventListener("dragover", (e) => e.preventDefault());
        el.addEventListener("drop", (e) => {
          e.preventDefault();
          e.stopPropagation();
          events.drop(e.dataTransfer.getData("text/plain"), m.id, null);
        });
        overlay.append(el);
        markers.push({ el, position: [m.position[0], m.position[1] + 0.6, m.position[2]] });
      }
    }
    drawHighlight();
  }

  return {
    async show(next, options) {
      const previousMode = mode;
      const previousBase = robot?.base;
      robot = next;
      state = options;
      mode = options.mode;
      const key = JSON.stringify([robot.base, robot.parts]);
      let changed = false;
      if (key !== signature || !drawn) {
        signature = key;
        const mine = ++token;
        const nextDrawn = await drawBuiltRobot(T, JSON.parse(JSON.stringify(robot)), parts);
        if (mine !== token || destroyed) { disposeObject(nextDrawn.root); return; }
        if (drawn) { scene.remove(drawn.root); disposeObject(drawn.root); }
        drawn = nextDrawn;
        scene.add(drawn.root);
        changed = true;
      }
      if (mode === "environment") await prepareObjects(robot.world.objects.map((o) => o.type)).catch((e) => console.warn(e));
      if (destroyed) return;
      updateScene();
      if (changed) queuePicture();
      if (previousMode !== mode || previousBase !== robot.base || (changed && !previousMode) || options.reframe) frame();
      else if (changed && !this.framed) frame();
      else if (changed && mode === "robot" && robot.base === "robot-car") {
        // Move back when a tall or wide part no longer fits.
        const radius = new T.Box3().setFromObject(drawn.root).getBoundingSphere(new T.Sphere()).radius;
        if (radius > framedRadius * 1.05) frame(true);
      }
      this.framed = true;
    },
    destroy() {
      if (pictureTimer) savePicture();
      destroyed = true;
      main.close();
      orbit.dispose();
      if (drawn) disposeObject(drawn.root);
      if (worldView) disposeWorld(worldView.view.root);
      canvas.remove();
      overlay.remove();
    },
  };
}
