import { createShapes } from "./shapes.js";
import { OBJECTS, makeObject } from "../../worlds/objects.js";
import { sizeOf, radians } from "../core/world-editor.js";
import { CLAP_MS } from "../core/world-signals.js";

export function disposeWorld(object) {
  object.traverse((o) => {
    o.geometry?.dispose();
    const materials = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of materials) {
      m.map?.dispose();
      m.dispose();
    }
  });
}

export function createWorldView(T, scene, template) {
  const { width: WIDTH, depth: DEPTH } = sizeOf(template.editor);
  const root = new T.Group();
  scene.add(root);
  const shapes = createShapes(T, root);
  const { add, box } = shapes;

  add(box(900, 1, 900), template.editor.outside ?? 0xd5dfeb, 0, -2, 0);
  add(box(WIDTH + 2, 2, DEPTH + 2), 0x9fb3cc, 0, -1.05, 0);

  const canvas = document.createElement("canvas");
  canvas.width = WIDTH * 10;
  canvas.height = DEPTH * 10;
  const texture = new T.CanvasTexture(canvas);
  texture.anisotropy = 4;
  const floor = new T.Mesh(
    new T.PlaneGeometry(WIDTH, DEPTH),
    new T.MeshStandardMaterial({ map: texture, roughness: 0.95 }),
  );
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);

  const objects = new T.Group();
  root.add(objects);
  const meshes = new Map();
  let signature = "";
  let chosenId = null;
  let floorSignature = "";

  function drawFloor(world) {
    const key = JSON.stringify(world.lines);
    if (key === floorSignature) return;
    floorSignature = key;
    const c = canvas.getContext("2d");
    const e = template.editor;
    c.fillStyle = "#" + new T.Color(e.ground ?? 0xf5f7fa).getHexString();
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.save();
    c.scale(10, 10);
    c.translate(WIDTH / 2, DEPTH / 2);
    c.lineCap = "round";
    c.lineJoin = "round";

    if (e.paint) {
      e.paint(c, WIDTH, DEPTH);
    } else if (e.markings === "grid") {
      c.strokeStyle = "#dce3ee";
      c.lineWidth = 0.15;
      c.beginPath();
      for (let x = -WIDTH / 2; x <= WIDTH / 2; x += 10) { c.moveTo(x, -DEPTH / 2); c.lineTo(x, DEPTH / 2); }
      for (let z = -DEPTH / 2; z <= DEPTH / 2; z += 10) { c.moveTo(-WIDTH / 2, z); c.lineTo(WIDTH / 2, z); }
      c.stroke();
    } else if (e.markings === "road") {
      c.fillStyle = "#4b5058";
      c.fillRect(-WIDTH / 2, -12, WIDTH, 24);
      c.fillStyle = "#ffffff";
      c.fillRect(-WIDTH / 2, -11.5, WIDTH, 0.4);
      c.fillRect(-WIDTH / 2, 11.1, WIDTH, 0.4);
      for (let x = -58; x < 60; x += 12) c.fillRect(x, -0.3, 6, 0.6);
    } else if (e.markings === "soccer") {
      c.fillStyle = "#58a94d";
      for (let x = -60; x < 60; x += 20) c.fillRect(x, -40, 10, 80);
      c.strokeStyle = "#ffffff";
      c.lineWidth = 0.6;
      c.strokeRect(-56, -35, 112, 70);
      c.beginPath();
      c.moveTo(0, -35); c.lineTo(0, 35);
      c.moveTo(10, 0); c.arc(0, 0, 10, 0, Math.PI * 2);
      c.stroke();
      c.strokeRect(-56, -18, 14, 36);
      c.strokeRect(42, -18, 14, 36);
    }

    c.strokeStyle = "#141414";
    c.fillStyle = "#141414";
    c.lineWidth = 3.6;
    for (const line of world.lines) {
      if (!line.points.length) continue;
      c.beginPath();
      line.points.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z)));
      if (line.closed) c.closePath();
      c.stroke();
    }
    c.restore();
    texture.needsUpdate = true;
  }

  function place(mesh, o) {
    mesh.position.set(o.x, 0, o.z);
    mesh.rotation.y = radians(o.rotation || 0);
    mesh.scale.set((o.scale || 1) * (o.scaleX || 1), o.scale || 1, o.scale || 1);
    if (mesh.userData.setOn && mesh.userData.on !== !o.off) {
      mesh.userData.on = !o.off;
      mesh.userData.setOn(!o.off);
    }
  }

  return {
    root,
    floor,
    objects,
    meshes,
    update(world, selected = null) {
      drawFloor(world);
      const key = JSON.stringify(world.objects.map((o) => [o.id, o.type]));
      if (key !== signature) {
        signature = key;
        disposeWorld(objects);
        objects.clear();
        meshes.clear();
        for (const o of world.objects) {
          if (!OBJECTS[o.type]) continue;
          const mesh = makeObject(T, shapes, o.type);
          mesh.userData.objectId = o.id;
          objects.add(mesh);
          meshes.set(o.id, mesh);
        }
      }
      for (const o of world.objects) {
        const mesh = meshes.get(o.id);
        if (mesh) place(mesh, o);
      }
      let ring = root.getObjectByName("selection-ring");
      if (!ring) {
        ring = new T.Mesh(
          new T.RingGeometry(0.88, 1, 48),
          new T.MeshBasicMaterial({ color: 0x0a73e8, side: T.DoubleSide, depthTest: false }),
        );
        ring.name = "selection-ring";
        ring.rotation.x = -Math.PI / 2;
        ring.renderOrder = 20;
        root.add(ring);
      }
      chosenId = selected;
      const chosen = world.objects.find((o) => o.id === selected);
      ring.visible = !!chosen;
      if (chosen) {
        const d = OBJECTS[chosen.type];
        const radius = Math.hypot(d.width * (chosen.scaleX || 1), d.depth) * chosen.scale / 2 + 1;
        ring.position.set(chosen.x, 0.3, chosen.z);
        ring.scale.setScalar(radius);
      }
    },
    sync(world, claps = [], now = 0) {
      for (const o of world.objects) {
        if (OBJECTS[o.type]?.fixed) continue;
        const mesh = meshes.get(o.id);
        if (!mesh) continue;
        place(mesh, o);
        if (o.id === chosenId) root.getObjectByName("selection-ring")?.position.set(o.x, 0.3, o.z);
        if (mesh.userData.clap) {
          const last = claps.filter((c) => c.id === o.id).at(-1);
          const age = last ? (now - last.time) / CLAP_MS : -1;
          mesh.userData.clap(age >= 0 && age <= 1 ? age : -1);
        }
      }
    },
  };
}

export function frameWorld(T, cam, orbit, aspect, top = false, size = null) {
  const { width: WIDTH, depth: DEPTH } = sizeOf({ size });
  const direction = (top ? new T.Vector3(0, 1, 0.001) : new T.Vector3(0, 1.15, 1)).normalize();
  cam.aspect = Math.max(aspect, 0.2);
  cam.updateProjectionMatrix();
  const corners = [];
  for (const x of [-WIDTH / 2 - 2, WIDTH / 2 + 2]) {
    for (const z of [-DEPTH / 2 - 2, DEPTH / 2 + 2]) {
      corners.push(new T.Vector3(x, 0, z), new T.Vector3(x, 12, z));
    }
  }
  let lo = 20, hi = 1000;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    cam.position.copy(direction).multiplyScalar(mid);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld(true);
    const fits = corners.every((c) => {
      const p = c.clone().project(cam);
      return Math.abs(p.x) <= 0.94 && p.y <= 0.94 && p.y >= (top ? -0.94 : -0.78); // Room for the message line.
    });
    if (fits) hi = mid;
    else lo = mid;
  }
  cam.position.copy(direction).multiplyScalar(hi);
  orbit.target.set(0, 0, 0);
  cam.lookAt(orbit.target);
  // The limit comes first: updating the controls moves the camera inside it.
  if (orbit.maxDistance < hi * 1.5) orbit.maxDistance = hi * 1.5;
  orbit.update();
}

// Shared setup for running a robot in an edited world.
export function startWorldScene({ T, scene, view }, edited) {
  const rendered = createWorldView(T, scene, edited.template);
  rendered.update(edited.data);
  // A dark room: fewer lights for the eye. The light sensor uses the level given by the world.
  const { light, size } = edited.template.editor;
  if (light) scene.traverse((o) => { if (o.isLight) o.intensity *= light.view; });
  view.cam.near = 1;
  view.cam.far = 1200;
  view.cam.updateProjectionMatrix();
  view.orbit.minDistance = 15;
  view.orbit.maxDistance = 500;

  const status = document.createElement("div");
  status.className = "world-status";
  status.setAttribute("role", "status");
  status.hidden = true;
  view.container.parentElement.append(status);

  return {
    rendered,
    event(kind, message) {
      status.textContent = (kind === "finish" ? "✓ " : "! ") + message;
      status.className = "world-status " + kind;
      status.hidden = false;
    },
    clear() {
      status.hidden = true;
      status.textContent = "";
    },
    home(top = false) {
      frameWorld(T, view.cam, view.orbit, view.cam.aspect, top, size);
    },
  };
}
