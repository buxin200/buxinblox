// Optional 3D view of the wiring. It uses the same positions as the flat diagram.
import { createSideView } from "../sim/view3d.js";

const S = 0.03;

export function createWiring3d(stage, layout, { onWire } = {}) {
  const T = window.THREE;
  const scene = new T.Scene();
  scene.background = new T.Color(0xeaf2fc);
  const cam = new T.PerspectiveCamera(18, 1, 1, 900);
  const view = createSideView({ container: stage, scene, cam, update: () => orbit.update() });
  const canvas = view.canvas;
  const orbit = new T.OrbitControls(cam, canvas);
  orbit.maxPolarAngle = Math.PI * 0.48;
  scene.add(new T.HemisphereLight(0xffffff, 0x8090a0, 0.95));
  const sun = new T.DirectionalLight(0xffffff, 0.45);
  sun.position.set(-20, 40, 20);
  scene.add(sun);

  const trash = [];
  const keep = (o) => { trash.push(o); return o; };
  const cx = layout.width / 2, cy = layout.height / 2;
  const X = (x) => (x - cx) * S, Z = (y) => (y - cy) * S;
  const material = (color, extra = {}) => keep(new T.MeshStandardMaterial({ color, roughness: 0.6, ...extra }));

  const box = (b, h, color) => {
    const m = new T.Mesh(keep(new T.BoxGeometry(b.w * S, h, b.h * S)), material(color));
    m.position.set(X(b.x + b.w / 2), h / 2, Z(b.y + b.h / 2));
    scene.add(m);
    return m;
  };

  // Text lies flat on the part, facing up.
  function label(value, x, y, z, size, color, align = 0.5) {
    const c = document.createElement("canvas");
    const k = c.getContext("2d");
    const font = "bold 44px Arial";
    k.font = font;
    c.width = Math.ceil(k.measureText(value).width) + 10;
    c.height = 56;
    k.font = font;
    k.fillStyle = color;
    k.textBaseline = "middle";
    k.fillText(value, 5, 29);
    const map = keep(new T.CanvasTexture(c));
    map.anisotropy = 8;
    map.minFilter = T.LinearFilter;
    const w = size * c.width / c.height;
    const m = new T.Mesh(keep(new T.PlaneGeometry(w, size)), keep(new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x + w * (0.5 - align), y, z);
    m.renderOrder = 2;
    scene.add(m);
  }

  const pinGeometry = keep(new T.CylinderGeometry(0.11, 0.11, 0.34, 12));
  const gold = material(0xd9a520, { metalness: 0.6 });
  const pin = (x, y, h) => {
    const m = new T.Mesh(pinGeometry, gold);
    m.position.set(X(x), h + 0.12, Z(y));
    scene.add(m);
  };

  const B = 0.5, P = 0.4;
  box(layout.board, B, 0x0f766e);
  label(layout.board.name, X(layout.board.x + layout.board.w / 2), B + 0.02, Z(layout.board.y + layout.board.h / 2), 0.75, "#ffffff");
  for (const p of layout.boardPins) {
    pin(p.x, p.y, B);
    const left = p.side === "left", bottom = p.side === "bottom";
    label(p.name, X(p.x) + (bottom ? 0 : left ? 0.25 : -0.25), B + 0.02, Z(p.y) - (bottom ? 0.45 : 0), 0.42, p.used ? "#fde047" : "#b7e4d8", bottom ? 0.5 : left ? 0 : 1);
  }
  for (const b of layout.boxes) {
    box(b, P, b.small ? 0xe7cd97 : b.far ? 0xfde2e2 : 0xffffff);
    label(b.name, X(b.x + b.w / 2), P + 0.02, b.small ? Z(b.y + b.h / 2) : Z(b.y + 12), b.small ? 0.42 : 0.46, "#14265c");
    for (const p of b.pins) {
      pin(p.x, p.y, P);
      if (!b.small) label(p.name, X(p.x) + (p.side === "left" ? 0.25 : -0.25), P + 0.02, Z(p.y), 0.4, "#14265c", p.side === "left" ? 0 : 1);
    }
  }
  for (const r of layout.rails) {
    box({ x: r.x - 8, y: r.y1 - 12, w: 16, h: r.y2 - r.y1 + 24 }, 0.22, r.supply === "GND" ? 0x94a3b8 : 0xf0a0a0);
    label({ GND: "GND rail", "5V": "5 V rail", "3V3": "3.3 V rail" }[r.supply], X(r.x), 0.3, Z(r.y1 - 24), 0.42, "#14265c");
  }

  // Lengthways runs sit lower than crossways runs, so crossing wires stay apart.
  const links = new Map();
  const targets = [];
  const ball = keep(new T.SphereGeometry(0.066, 10, 8));
  const rod = keep(new T.CylinderGeometry(0.066, 0.066, 1, 10));
  const up = new T.Vector3(0, 1, 0);
  for (const r of layout.routes) {
    const mat = material(r.c.colour, { transparent: true });
    const g = new T.Group();
    const path = [];
    r.points.forEach(([x, y], i) => {
      if (!i) path.push(new T.Vector3(X(x), 0.72, Z(y)));
      const next = r.points[i + 1];
      if (!next) { path.push(new T.Vector3(X(x), 0.72, Z(y))); return; }
      const h = Math.abs(next[1] - y) < 0.1 ? 1.05 : 0.78;
      path.push(new T.Vector3(X(x), h, Z(y)), new T.Vector3(X(next[0]), h, Z(next[1])));
    });
    path.forEach((p, i) => {
      const s = new T.Mesh(ball, mat);
      s.position.copy(p);
      g.add(s);
      const q = path[i + 1];
      if (!q || p.distanceTo(q) < 0.001) return;
      const m = new T.Mesh(rod, mat);
      m.position.copy(p).lerp(q, 0.5);
      m.scale.y = p.distanceTo(q);
      m.quaternion.setFromUnitVectors(up, q.clone().sub(p).normalize());
      m.userData.wire = r.c.id;
      targets.push(m);
      g.add(m);
    });
    scene.add(g);
    links.set(r.c.id, { g, mat });
  }

  const reset = () => {
    const w = stage.clientWidth || 800, h = stage.clientHeight || 480;
    const v = T.MathUtils.degToRad(cam.fov) / 2;
    const size = Math.max(layout.height * S / 2, layout.width * S / 2 / (w / h)) * 1.08;
    orbit.target.set(0, 0, 0);
    cam.position.set(0, size / Math.tan(v) * 0.92, size / Math.tan(v) * 0.42);
    orbit.update();
  };
  const resize = () => {
    const w = stage.clientWidth || 800, h = stage.clientHeight || 480;
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    view.redraw();
  };
  resize();
  reset();

  let down = null;
  canvas.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener("click", (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const r = canvas.getBoundingClientRect();
    const ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam);
    const hit = ray.intersectObjects(targets.filter((m) => m.parent.visible))[0];
    if (hit) onWire?.(hit.object.userData.wire);
  });

  return {
    reset, resize,
    zoom(f) {
      cam.position.sub(orbit.target).multiplyScalar(1 / f).add(orbit.target);
      orbit.update();
    },
    mark({ on, shown }) {
      for (const [id, l] of links) {
        l.g.visible = shown.has(id);
        l.mat.opacity = on.size && !on.has(id) ? 0.16 : 1;
        l.mat.depthWrite = l.mat.opacity === 1;
      }
    },
    dispose() {
      view.close();
      orbit.dispose();
      trash.forEach((o) => o.dispose());
    },
  };
}
