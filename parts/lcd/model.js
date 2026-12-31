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

function BUILD({ M, box, cyl, addPin, canvas, text, holes, controls, black, tin, blue, white }) {
  const Y = 11; box(80, 1.6, 36, M(0x0b6b45), 0, Y, 0);
  holes([[-37.5, -15.5], [37.5, -15.5], [-37.5, 15.5], [37.5, 15.5]], Y + 1.6);
  box(71.3, 7, 24.3, black, 0, Y + 1.6, 0);
  let lines = ['BuxinBlox', 'Hello!'], lit = true;
  const draw = canvas(64.5, 14.5, 0, Y + 8.65, 0, k => {
    k.fillStyle = lit ? '#1f5fe0' : '#14284f'; k.fillRect(0, 0, 64.5, 14.5);
    k.font = 'bold 5px monospace'; k.textAlign = 'center';
    for (let r = 0; r < 2; r++) for (let c = 0; c < 16; c++) { const x = 1 + c * 3.92, y = 1.2 + r * 6.3;
      k.fillStyle = 'rgba(0,0,40,.25)'; k.fillRect(x, y, 3.3, 5.6);
      k.fillStyle = lit ? '#eef6ff' : '#4a5f88'; k.fillText(lines[r][c] || '', x + 1.65, y + 4.5); }
  });
  for (let i = 0; i < 16; i++) cyl(0.9, 0.5, tin, -32 + i * 2.54, Y + 1.6, -15.5);
  box(41.5, 1.6, 19, M(0x111318), -17, 6, -7); box(39, 3.4, 2.5, black, -18, 7.6, -15.5);
  box(7.5, 1.6, 10, black, -18, 4.4, -5); box(7, 4, 7, blue, -5, 2, -4); cyl(2, 0.4, white, -5, 1.6, -4);
  box(2.5, 2.5, 10.2, black, -37, 3.5, -6);
  ['GND', 'VCC', 'SDA', 'SCL'].forEach((n, i) => { const z = -9.8 + i * 2.54; box(9, 0.64, 0.64, tin, -42, 4.4, z); addPin(n, -46.5, 4.7, z); text(n, -44, 5.1, z, 1.4, '#222'); });
  controls.print = (a = '', b = '') => { lines = [String(a).slice(0, 16), String(b).slice(0, 16)]; draw(); };
  controls.setBacklight = v => { lit = !!v; draw(); };
}

export function build(ctx, instance, robot, host) {
  const T = ctx.T || window.THREE;
  const model = composeElectronics(T, "lcd", { lcd: { createModel } }, instance?.colour || "red");
  const parent = host?.root || ctx.scene;
  parent.add(model.object);
  return { electronics: model };
}
