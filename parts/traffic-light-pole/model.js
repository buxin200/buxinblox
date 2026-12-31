// BuxinBlox traffic light, Three.js 0.128. Base on y = 0, front +Z, 5 units tall.
import { addReflections } from "../component-light.js";
import { lights } from "./lamps.js";
import { mergeStill } from "../merge-meshes.js";
import { lowGraphics } from "../../js/core/quality.js";

const SCALE = 7.8 / 5; // Match the height of the existing traffic light.

export function createModel(THREE) {
  const res = new Set(), keep = r => (res.add(r), r);
  // BuxinBlox renders without sRGB output encoding, so use the original colours.
  const col = hex => new THREE.Color(hex);
  const M = (hex, metalness, roughness, extra = {}) =>
    keep(new THREE.MeshStandardMaterial({ color: col(hex), metalness, roughness, ...extra }));
  const paint = M(0x22272b, 0.45, 0.38), matte = M(0x111315, 0.1, 0.75, { side: THREE.DoubleSide }),
    galv = M(0x9aa3a9, 0.85, 0.38), steel = M(0xd2d6da, 1, 0.25), groove = M(0x030303, 0, 0.9),
    yellow = M(0xf4c20d, 0.3, 0.35), rubber = M(0x17181a, 0, 0.9), concrete = M(0x80827f, 0, 0.95);
  const glass = keep(new THREE.MeshPhysicalMaterial({ color: col(0xdfeef2), roughness: 0.04, metalness: 0,
    clearcoat: 1, transparent: true, opacity: 0.14, depthWrite: false }));
  const object = new THREE.Group(); object.name = 'BuxinBloxTrafficLight';
  const add = (geo, mat, x = 0, y = 0, z = 0, p = object) => {
    const m = new THREE.Mesh(keep(geo), mat); m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true; p.add(m); return m;
  };
  const cyl = (rt, rb, h, n = 28) => new THREE.CylinderGeometry(rt, rb, h, n);
  const post = (r, y0, y1, mat, n) => add(cyl(r, r, y1 - y0, n), mat, 0, (y0 + y1) / 2, 0);
  const ring = (r, t, y, mat = galv) => add(new THREE.TorusGeometry(r, t, 8, 32).rotateX(Math.PI / 2), mat, 0, y, 0);

  function roundRect(path, w, h, r) {
    const x = w / 2, y = h / 2;
    path.moveTo(-x + r, -y); path.lineTo(x - r, -y); path.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
    path.lineTo(x, y - r); path.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
    path.lineTo(-x + r, y); path.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
    path.lineTo(-x, -y + r); path.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
    return path;
  }
  // Bevelled rounded slab facing Z, spanning z0..z1; optional window [w, h, r]
  function slab(w, h, r, z0, z1, y, mat, window) {
    const s = roundRect(new THREE.Shape(), w, h, r), b = Math.min(0.018, (z1 - z0) / 4);
    if (window) s.holes.push(roundRect(new THREE.Path(), ...window));
    const geo = new THREE.ExtrudeGeometry(s, { depth: z1 - z0 - 2 * b, bevelThickness: b, bevelSize: b,
      bevelOffset: -b, bevelSegments: 2, curveSegments: 8 });
    return add(geo, mat, 0, y, z0 + b);
  }
  // Screw or bolt head sitting on a surface, pointing along dir
  function screw(x, y, z, dir, r = 0.022, hex = false) {
    const g = new THREE.Group(); g.position.set(x, y, z);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir)); object.add(g);
    add(cyl(r * 1.35, r * 1.35, r * 0.3, 12), steel, 0, r * 0.15, 0, g);
    add(cyl(r * 0.9, r, r * 0.7, hex ? 6 : 12), steel, 0, r * 0.65, 0, g);
    add(new THREE.BoxGeometry(r * 1.2, r * 0.12, r * 0.25), groove, 0, r * 1.02, 0, g);
  }

  // Footing, base plate, anchor bolts, flange and gussets
  add(cyl(0.68, 0.72, 0.1, 64), concrete, 0, 0.05, 0);
  add(cyl(0.5, 0.52, 0.08, 64), galv, 0, 0.14, 0);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2, x = Math.cos(a) * 0.39, z = Math.sin(a) * 0.39;
    add(cyl(0.07, 0.07, 0.015), steel, x, 0.1875, z);
    add(cyl(0.05, 0.05, 0.05, 6), steel, x, 0.22, z);
    add(cyl(0.025, 0.025, 0.07, 16), galv, x, 0.28, z);
    const fin = new THREE.Shape(); fin.moveTo(0.14, 0); fin.lineTo(0.36, 0); fin.lineTo(0.14, 0.32);
    add(new THREE.ExtrudeGeometry(fin, { depth: 0.03, bevelEnabled: false }).translate(0, 0, -0.015), galv, 0, 0.18, 0)
      .rotation.y = i * Math.PI / 2;
  }
  post(0.17, 0.18, 0.55, galv); ring(0.17, 0.018, 0.55);

  // Pole with two bolted joints and an access hatch
  post(0.12, 0.5, 2.7, galv);
  for (const y of [1.55, 2.45]) {
    post(0.145, y - 0.08, y + 0.08, galv); ring(0.145, 0.012, y - 0.08); ring(0.145, 0.012, y + 0.08);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; screw(Math.sin(a) * 0.144, y, Math.cos(a) * 0.144, [Math.sin(a), 0, Math.cos(a)], 0.022, true); }
  }
  add(new THREE.BoxGeometry(0.11, 0.36, 0.03), paint, 0, 0.9, 0.115);
  for (const y of [0.76, 1.04]) screw(0, y, 0.13, [0, 0, 1], 0.015);
  post(0.17, 2.64, 2.8, paint); ring(0.17, 0.016, 2.65, rubber);
  for (const s of [-1, 1]) screw(s * 0.168, 2.72, 0, [s, 0, 0], 0.025, true);

  // Housing, backplate with reflective border, seams and top cap
  slab(0.82, 2.16, 0.13, -0.25, 0.25, 3.88, paint);
  slab(1.3, 2.2, 0.2, -0.16, -0.11, 3.9, matte, [0.8, 2.1, 0.12]);
  slab(1.22, 2.12, 0.17, -0.11, -0.1, 3.9, yellow, [1.13, 2.03, 0.13]);
  for (const x of [-0.52, 0.52]) for (const y of [2.95, 3.9, 4.85]) {
    screw(x, y, -0.11, [0, 0, 1]); screw(x, y, -0.16, [0, 0, -1]);
  }
  for (const y of [3.54, 4.22]) slab(0.828, 0.014, 0.004, -0.254, 0.254, y, groove);
  add(new THREE.BoxGeometry(0.46, 0.04, 0.36), paint, 0, 4.98, 0);

  // Rear service door, hinges and latches
  slab(0.66, 1.98, 0.09, -0.262, -0.248, 3.88, groove);
  slab(0.63, 1.95, 0.08, -0.29, -0.255, 3.88, paint);
  for (const y of [3.2, 3.88, 4.56]) {
    for (const dy of [-0.09, 0, 0.09]) add(cyl(0.028, 0.028, 0.084, 20), galv, 0.34, y + dy, -0.28);
    add(new THREE.BoxGeometry(0.1, 0.22, 0.012), galv, 0.285, y, -0.295);
    screw(0.27, y - 0.06, -0.3, [0, 0, -1], 0.016); screw(0.27, y + 0.06, -0.3, [0, 0, -1], 0.016);
  }
  for (const y of [3.45, 4.31]) { screw(-0.25, y, -0.29, [0, 0, -1], 0.035);
    add(new THREE.BoxGeometry(0.11, 0.035, 0.02), steel, -0.25, y, -0.335); }
  for (const x of [-0.25, 0.25]) for (const y of [2.99, 4.77]) screw(x, y, -0.29, [0, 0, -1]);

  // Lamps
  const haloMap = keep((() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,.75)'); gr.addColorStop(0.45, 'rgba(255,255,255,.28)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
  })());
  const dome = (z, depth) => new THREE.LatheGeometry(Array.from({ length: 9 }, (_, i) => {
    const r = 0.245 * (1 - i / 8); return new THREE.Vector2(r, z + depth * (1 - (r / 0.245) ** 2));
  }), 36).rotateX(Math.PI / 2);
  const makeHood = y => {
    const span = 2.35, end = a => 0.42 + 0.27 * Math.cos(a / 2) ** 2;
    const surf = f => add(new THREE.ParametricGeometry((u, v, out) => {
      const a = (u - 0.5) * 2 * span, [r, z] = f(a, v); out.set(r * Math.sin(a), r * Math.cos(a), z);
    }, 36, 2), matte, 0, y, 0);
    surf((a, v) => [0.305, 0.245 + v * (end(a) - 0.245)]);
    surf((a, v) => [0.285, 0.245 + v * (end(a) - 0.245)]);
    surf((a, v) => [0.285 + v * 0.02, end(a)]);
    for (const s of [-1, 1]) add(new THREE.ParametricGeometry((u, v, out) => {
      const a = s * span, r = 0.285 + u * 0.02; out.set(r * Math.sin(a), r * Math.cos(a), 0.245 + v * (end(a) - 0.245));
    }, 1, 1), matte, 0, y, 0);
  };
  const lamps = {};
  const lamp = (name, y, lit, dim) => {
    const before = new Set(object.children);
    const led = M(dim, 0.1, 0.25, { emissive: col(lit), emissiveIntensity: 0 }); led.toneMapped = false;
    add(new THREE.TorusGeometry(0.262, 0.024, 8, 36), rubber, 0, y, 0.252);
    add(dome(0.25, 0.035), groove, 0, y, 0);
    const ledGeo = keep(new THREE.SphereGeometry(0.019, 6, 4));
    for (let ringNo = 0; ringNo < 6; ringNo++) {
      const r = ringNo * 0.043, n = ringNo ? ringNo * 6 : 1;
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2;
        add(ledGeo, led, r * Math.cos(a), y + r * Math.sin(a), 0.254 + 0.035 * (1 - (r / 0.245) ** 2)); }
    }
    add(dome(0.268, 0.065), glass, 0, y, 0).castShadow = false;
    makeHood(y);
    for (const a of [2.5, -2.5]) screw(0.315 * Math.sin(a), y + 0.315 * Math.cos(a), 0.25, [0, 0, 1], 0.017);
    const halo = keep(new THREE.MeshBasicMaterial({ map: haloMap, color: col(lit), transparent: true,
      opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    const glow = add(new THREE.PlaneGeometry(0.74, 0.74), halo, 0, y, 0.37);
    glow.name = 'glow'; glow.castShadow = glow.receiveShadow = false;
    glow.raycast = () => {};
    const light = new THREE.PointLight(col(lit), 0, 2.2 * SCALE, 2); light.position.set(0, y, 0.55);
    if (!lowGraphics) object.add(light);
    const group = new THREE.Group(); group.name = `traffic-lamp-${name}`;
    for (const child of [...object.children]) if (!before.has(child)) group.add(child);
    object.add(group);
    const set = (on, level = 1) => {
      const amount = on ? Math.max(0, Math.min(1, level)) : 0;
      led.emissiveIntensity = 1.5 * amount;
      led.color.copy(col(dim)).lerp(col(lit), amount);
      halo.opacity = 0.8 * amount;
      light.intensity = 1.2 * amount;
    };
    lamps[name] = { group, set, attached: false };
    return set;
  };
  const red = lamp('red', 4.56, 0xff2418, 0x4a0d0a), amber = lamp('yellow', 3.88, 0xffb000, 0x4a3306), green = lamp('green', 3.2, 0x12f07a, 0x073b20);

  const controls = {
    setRed: on => red(!!on), setYellow: on => amber(!!on), setGreen: on => green(!!on),
    allOff() { red(false); amber(false); green(false); },
  };
  mergeStill(THREE, object, Object.values(lamps).map((l) => l.group)).forEach(keep);
  const dispose = () => { res.forEach(r => r.dispose()); if (object.parent) object.parent.remove(object); };
  return { object, controls, lamps, dispose };
}

export function build({ T, scene, shapes }) {
  T = T || window.THREE;
  const model = createModel(T);
  model.object.scale.setScalar(SCALE);
  addReflections(T, model.object);
  scene.add(model.object);
  lights.set(scene, model);
  return { trafficLight: model };
}
