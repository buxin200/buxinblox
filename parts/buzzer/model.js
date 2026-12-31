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

function BUILD({ THREE, M, add, cyl, leg, canvas, controls, cleanup, black, dark, text }) {
  leg('+ (positive)', -3.8, 0, 0, 5); leg('- (negative)', 3.8, 0, 1.5, 5);
  cyl(6, 9, black, 0, 5, 0); cyl(1.3, 0.1, dark, 0, 14, 0);
  let type = 'active', osc, ctx, on = false, freq = 1000, muted = false;
  const label = canvas(10, 10, 0, 14.15, 0, k => { k.fillStyle = '#fff'; k.textAlign = 'center'; k.font = 'bold 1.5px Arial';
    k.fillText(type.toUpperCase(), 5, 2.8); k.font = 'bold 2.4px Arial'; k.fillText('+', 2, 5.8); }, undefined, 32);
  const waves = M(0x29b6f6, 0, 0.5, { emissive: 0x1e88e5 });
  const rings = [8, 10, 12].map(r => { const m = add(new THREE.TorusGeometry(r, 0.25, 8, 64), waves, 0, 13, 0); m.rotation.x = Math.PI / 2; m.visible = false; return m; });
  const stop = () => { if (osc) { osc.stop(); osc.disconnect(); osc = null; } };
  const play = () => {
    stop(); rings.forEach(r => { r.visible = on; });
    const A = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!on || muted || !A) return;
    ctx = ctx || new A(); ctx.resume();
    const gain = ctx.createGain(); gain.gain.value = 0.05; gain.connect(ctx.destination);
    osc = ctx.createOscillator(); osc.type = 'square'; osc.frequency.value = type === 'active' ? 2300 : freq; osc.connect(gain); osc.start();
  };
  controls.setType = t => { type = t === 'passive' ? 'passive' : 'active'; label(); play(); };
  controls.setOn = v => { on = !!v; play(); };
  controls.setMuted = v => { muted = !!v; play(); };
  controls.setFrequency = f => { freq = Number(f) || 1000; if (on) play(); };
  cleanup.push(() => { stop(); if (ctx) ctx.close(); });
}

export function build(ctx, instance, robot, host) {
  const T = ctx.T || window.THREE;
  const model = composeElectronics(T, "buzzer", { buzzer: { createModel } }, instance?.colour || "red");
  const parent = host?.root || ctx.scene;
  parent.add(model.object);
  return { electronics: model };
}
