import { composeElectronics } from "../electronics-kit.js";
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
  const mount = new THREE.Object3D(); mount.name = 'mount'; object.add(mount);
  const dispose = () => { cleanup.forEach(f => f()); res.forEach(r => r.dispose()); if (object.parent) object.parent.remove(object); };
  return { object, controls, pins: out, mount, dispose };
}

function BUILD({ M, box, cyl, leg, addPin, text, holes, controls, black, tin, blue, green, dark }) {
  box(50, 1.6, 26, M(0x0d47a1), 0, 0, 0);
  holes([[-22, -10], [-22, 10], [22, -10], [22, 10]], 1.6);
  box(19, 15.5, 15.5, blue, 3, 1.6, 0); text('5V RELAY', 3, 17.15, -2, 2.2); text('LOW VOLTAGE ONLY', 3, 17.15, 3, 1.4);
  ['VCC', 'GND', 'IN'].forEach((n, i) => { const z = (i - 1) * 2.54; box(2.5, 2.5, 2.54, black, -22, 1.6, z); box(8, 0.64, 0.64, tin, -26.5, 2.6, z); addPin(n, -30, 2.9, z); text(n, -17.8, 1.66, z, 1.5); });
  box(8, 10, 16, green, 20, 1.6, 0);
  ['NO', 'COM', 'NC'].forEach((n, i) => { const z = (i - 1) * 5; cyl(1.8, 0.2, tin, 19, 11.6, z); box(2.6, 0.1, 0.5, dark, 19, 11.8, z); box(0.2, 3, 3, dark, 24, 3, z); addPin(n, 24.1, 4.5, z); text(n, 14.2, 1.66, z, 1.5); });
  box(5, 1.5, 4, black, -11, 1.6, 6);
  const led = M(0x551111), pwr = M(0x22ff55, 0, 0.3, { emissive: 0x11aa33 });
  box(2, 1, 1.2, led, -12, 1.6, -7); box(2, 1, 1.2, pwr, -12, 1.6, -3);
  const state = M(0xffffff, 0, 0.5); const bar = box(6, 0.3, 1, state, 3, 17.1, 6.3);
  controls.setOn = v => { led.emissive.set(v ? 0xff1111 : 0); state.color.set(v ? 0xffc400 : 0x888888); bar.rotation.y = v ? 0.4 : 0; };
  controls.setOn(false);
}

export function build(ctx, instance, robot, host) {
  const T = ctx.T || window.THREE;
  const model = composeElectronics(T, "relay", { relay: { createModel } }, instance?.colour || "red");
  const parent = host?.root || ctx.scene;
  parent.add(model.object);
  return { electronics: model };
}
