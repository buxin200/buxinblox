import { composeElectronics } from "../electronics-kit.js";
import * as led from "../led/detail.js";
import * as resistor from "../resistor/detail.js";
import { mergeStill } from "../merge-meshes.js";
// BuxinBlox component, Three.js 0.128. 1 unit = 50 mm (modelled in mm).
export function createModel(THREE) {
  const res = new Set(), keep = r => (res.add(r), r);
  const col = h => new THREE.Color(h);
  const M = (h, metalness = 0, roughness = 0.45, extra = {}) => keep(new THREE.MeshStandardMaterial({ color: col(h), metalness, roughness, ...extra }));
  const black = M(0x18191c), tin = M(0xcdd1d5, 0.9, 0.3), gold = M(0xdcae4c, 0.95, 0.3), white = M(0xeeeae0),
    blue = M(0x1565c0), green = M(0x0b6b45, 0.15, 0.4), dark = M(0x050505, 0, 0.9);
  const object = new THREE.Group(), g = new THREE.Group(); g.scale.setScalar(0.02); object.add(g);
  const pins = [];
  const add = (geo, mat, x = 0, y = 0, z = 0, p = g) => { const m = new THREE.Mesh(keep(geo), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; p.add(m); return m; };
  const box = (w, h, d, mat, x, y, z, p) => add(new THREE.BoxGeometry(w, h, d), mat, x, y + h / 2, z, p);
  const cyl = (r, h, mat, x, y, z, p, n = 32) => add(new THREE.CylinderGeometry(r, r, h, n), mat, x, y + h / 2, z, p);
  const addPin = (name, x, y, z) => pins.push({ name, x, y, z });
  const leg = (name, x, z, y0, y1, p) => { box(0.6, y1 - y0, 0.6, tin, x, y0, z, p); addPin(name, x, y0, z); };
  const canvas = (w, d, x, y, z, draw, p, px = 16) => {
    const c = document.createElement('canvas'); c.width = Math.round(w * px); c.height = Math.round(d * px);
    const tex = keep(new THREE.CanvasTexture(c)); tex.anisotropy = 8;
    const redraw = (...a) => { const k = c.getContext('2d'); k.setTransform(px, 0, 0, px, 0, 0); k.clearRect(0, 0, w, d); draw(k, ...a); tex.needsUpdate = true; };
    const m = add(new THREE.PlaneGeometry(w, d), keep(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })), x, y, z, p);
    m.rotation.x = -Math.PI / 2; m.castShadow = false; redraw(); return redraw;
  };
  const text = (s, x, y, z, size = 1.6, color = '#fff', p) => {
    const w = s.length * size * 0.75 + 1;
    canvas(w, size * 1.3, x, y, z, k => { k.fillStyle = color; k.font = `bold ${size}px Arial`; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(s, w / 2, size * 0.65); }, p, 32);
  };
  const holes = (list, y) => list.forEach(([x, z]) => { cyl(1.5, 0.05, gold, x, y, z); cyl(0.95, 0.08, dark, x, y, z); });
  const controls = {}, cleanup = [];

  BUILD({ THREE, g, M, col, keep, add, box, cyl, leg, addPin, canvas, text, holes, controls, cleanup, black, tin, gold, white, blue, green, dark });

  g.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(object), c = b.getCenter(new THREE.Vector3());
  g.position.set(-c.x, -b.min.y, -c.z);
  const out = pins.map(p => ({ name: p.name, position: new THREE.Vector3(p.x, p.y, p.z).multiplyScalar(0.02).add(g.position) }));
  mergeStill(THREE, object, [g]).forEach(keep);
  const mount = new THREE.Object3D(); mount.name = 'mount'; object.add(mount);
  const dispose = () => { cleanup.forEach(f => f()); res.forEach(r => r.dispose()); if (object.parent) object.parent.remove(object); };
  return { object, controls, pins: out, mount, dispose };
}

function BUILD({ THREE, g, add, box, addPin, text, controls, white, dark, M }) {
  box(83, 8.5, 55, white, 0, 0, 0); box(78, 0.05, 2.4, M(0xc9c5bb), 0, 8.5, 0);
  const nodes = [], glow = M(0x00e676, 0, 0.4, { emissive: 0x00a152 });
  const hole = (name, net, x, z) => { box(1.2, 0.06, 1.2, dark, x, 8.5, z); nodes.push({ name, net, x, z }); addPin(name, x, 8.56, z); };
  const rows = 'jihgfedcba';
  for (let c = 0; c < 30; c++) {
    const x = (c - 14.5) * 2.54;
    for (let r = 0; r < 10; r++) hole(rows[r] + (c + 1), (r < 5 ? 'top' : 'bottom') + (c + 1), x, r < 5 ? -13.97 + r * 2.54 : 3.81 + (r - 5) * 2.54);
    if (c % 5 === 0) text(String(c + 1), x, 8.55, -16.6, 1.5, '#444');
  }
  for (const [n, z, color] of [['top+', -24.2, '#d32f2f'], ['top-', -21.2, '#1565c0'], ['bottom+', 21.2, '#d32f2f'], ['bottom-', 24.2, '#1565c0']]) {
    box(74, 0.05, 0.4, M(color), 0, 8.5, z + (Math.abs(z) > 22 ? 1.6 : -1.6) * Math.sign(z));
    for (let i = 0; i < 25; i++) hole(`${n} ${i + 1}`, n, (i + Math.floor(i / 5) - 14) * 2.54, z);
  }
  for (let r = 0; r < 10; r++) text(rows[r], -40, 8.55, r < 5 ? -13.97 + r * 2.54 : 3.81 + (r - 5) * 2.54, 1.6, '#444');
  let lit = null;
  controls.highlight = name => {
    const hit = nodes.find(n => n.name === name);
    const joined = hit ? nodes.filter(n => n.net === hit.net) : [];
    if (lit) { lit.traverse(o => o.geometry?.dispose()); g.remove(lit); lit = null; }
    if (joined.length) {
      lit = new THREE.Group();
      joined.forEach(n => add(new THREE.BoxGeometry(1.24, 0.1, 1.24), glow, n.x, 8.55, n.z, lit));
      mergeStill(THREE, lit);
      g.add(lit);
    }
    return joined.map(n => n.name);
  };
}

export function build(ctx, instance, robot, host) {
  const T = ctx.T || window.THREE;
  const model = composeElectronics(T, "breadboard", { breadboard: { createModel }, led, resistor }, instance?.colour || "red");
  const parent = host?.root || ctx.scene;
  parent.add(model.object);
  return { electronics: model };
}
