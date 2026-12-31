// Shared detailed board model. Built in mm, scaled to 1 unit = 50 mm. USB faces -X.
import { addReflections } from "./component-light.js";
import { boardModels } from "./model-registry.js";
import { mergeStill } from "./merge-meshes.js";

export function createBoardModel(THREE, BOARD, id) {
  const res = new Set(), keep = r => (res.add(r), r);
  const M = (color, metalness = 0, roughness = 0.5) => keep(new THREE.MeshStandardMaterial({ color, metalness, roughness }));
  const black = M(0x17181b, 0.05, 0.5), tin = M(0xd4d7da, 0.95, 0.3), gold = M(0xe0b04a, 1, 0.3),
    steel = M(0xaeb3b8, 0.95, 0.38), tan = M(0x9a7748, 0.1, 0.6), red = M(0xb3261e, 0, 0.4), hole = M(0x050505, 0, 0.9);
  const object = new THREE.Group(), g = new THREE.Group(); g.scale.setScalar(0.02); object.add(g);
  const pins = [], leds = {};
  const mesh = (geo, mat, x, y, z, p = g) => {
    const m = new THREE.Mesh(keep(geo), mat); m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true; p.add(m); return m;
  };
  const box = (w, h, d, mat, x, y, z, p) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y + h / 2, z, p);
  const cyl = (r, h, mat, x, y, z, p, n = 24) => mesh(new THREE.CylinderGeometry(r, r, h, n), mat, x, y + h / 2, z, p);
  const part = name => { const p = new THREE.Group(); p.name = name; g.add(p); return p; };
  const canvasTex = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'));
    const t = keep(new THREE.CanvasTexture(c));  t.anisotropy = 16; return t;
  };
  const decal = (w, d, x, y, z, draw, p, px = 32) => {
    const m = mesh(new THREE.PlaneGeometry(w, d), keep(new THREE.MeshStandardMaterial({
      map: canvasTex(Math.round(w * px), Math.round(d * px), c => { c.scale(px, px); draw(c); }),
      transparent: true, roughness: 0.7, depthWrite: false })), x, y, z, p);
    m.rotation.x = -Math.PI / 2; m.castShadow = false; return m;
  };
  const text = (c, s, x, z, size = 1.3, rot = 0, color = '#eef4f2') => {
    c.save(); c.translate(x, z); c.rotate(rot); c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `bold 40px Arial`; c.scale(size / 40, size / 40); c.fillText(s, 0, 0); c.restore();
  };
  const addPin = (name, x, y, z) => pins.push({ id: `${name}#${pins.length}`, name, x, y, z });

  function pcb(pts, color, T, holes) {
    const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], -p[1])));
    for (const [x, z, r] of holes) s.holes.push(new THREE.Path().absarc(x, -z, r, 0, Math.PI * 2, true));
    const geo = new THREE.ExtrudeGeometry(s, { depth: 1.6, bevelEnabled: false, curveSegments: 24 }).rotateX(-Math.PI / 2);
    mesh(geo, M(color, 0.15, 0.38), 0, T, 0).name = 'pcb';
    for (const [x, z, r] of holes) {
      const ring = mesh(new THREE.RingGeometry(r, r + 0.55, 32), gold, x, T + 1.615, z); ring.rotation.x = -Math.PI / 2;
    }
  }
  // Surface-mount resistor / capacitor
  function smd(x, z, y, turn = false, mat = black) {
    const p = part('smd'); p.position.set(x, y, z); p.rotation.y = turn ? Math.PI / 2 : 0;
    box(1, 0.55, 0.8, mat, 0, 0, 0, p);
    for (const s of [-1, 1]) box(0.35, 0.6, 0.85, tin, s * 0.67, 0, 0, p);
  }
  function chip(x, z, y, w, d, h, label, sides = 4, n = 8, angle = 0) {
    const p = part('chip ' + label); p.position.set(x, y, z); p.rotation.y = angle;
    box(w, h, d, black, 0, 0.1, 0, p);
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const a = (i - (n - 1) / 2) / n;
      box((w * 0.45) / n, 0.25, 0.7, tin, a * w * 0.9, 0, s * (d / 2 + 0.3), p);
      if (sides === 4) box(0.7, 0.25, (d * 0.45) / n, tin, s * (w / 2 + 0.3), 0, a * d * 0.9, p);
    }
    decal(w, d, 0, h + 0.12, 0, c => {
      text(c, label, w / 2, d / 2, Math.min(1.4, w / label.length * 1.5), 0, '#b9bec4');
      c.fillStyle = '#777'; c.beginPath(); c.arc(0.7, d - 0.7, 0.3, 0, 7); c.fill();
    }, p);
  }
  function led(key, x, z, y, color) {
    const p = part('led'), m = M(0xd8d8cc, 0, 0.25); m.emissive.set(color); m.emissiveIntensity = 0;
    box(1.6, 0.65, 0.9, m, x, y, z, p); for (const s of [-1, 1]) box(0.3, 0.7, 0.95, tin, x + s * 0.95, y, z, p);
    if (key) leds[key] = m;
  }
  function button(x, z, y, w, cap) {
    const p = part('button');
    box(w, 1.8, w * 0.8, steel, x, y, z, p); cyl(w * 0.24, 1.1, cap, x, y + 1.8, z, p);
    for (const a of [-1, 1]) for (const b of [-1, 1]) cyl(0.28, 0.15, black, x + a * w * 0.33, y + 1.8, z + b * w * 0.26, p);
  }
  function female(names, x0, z, y) {
    const p = part('header'), n = names.length;
    box(n * 2.54, 8.5, 2.5, black, x0 + (n - 1) * 1.27, y, z, p);
    names.forEach((name, i) => {
      const x = x0 + i * 2.54;
      box(1.1, 0.03, 1.1, hole, x, y + 8.5, z, p);
      for (const s of [-1, 1]) box(0.9, 0.05, 0.15, gold, x, y + 8.52, z + s * 0.42, p);
      cyl(0.65, 0.8, tin, x, y - 2.4, z, p, 8); // solder joint under the board
      addPin(name, x, y + 8.55, z);
    });
  }
  // Male pins soldered downward; T = underside of the board
  function male(names, x0, z, T) {
    const p = part('header');
    names.forEach((name, i) => {
      const x = x0 + i * 2.54;
      box(2.45, 2.5, 2.5, black, x, T - 2.5, z, p);
      box(0.64, T + 2.4, 0.64, gold, x, 0, z, p);
      cyl(0.85, 0.12, gold, x, T + 1.6, z, p); cyl(0.6, 0.5, tin, x, T + 1.65, z, p, 12);
      addPin(name, x, T + 2.4, z);
    });
  }
  function icsp(x, z, y, alongZ, report) {
    const p = part('icsp'), names = ['MISO', '5V', 'SCK', 'MOSI', 'RESET', 'GND'];
    box(alongZ ? 5 : 7.6, 2.4, alongZ ? 7.6 : 5, black, x, y, z, p);
    names.forEach((name, i) => {
      const a = (Math.floor(i / 2) - 1) * 2.54, b = (i % 2 - 0.5) * 2.54;
      const px = x + (alongZ ? b : a), pz = z + (alongZ ? a : b);
      box(0.64, 6, 0.64, gold, px, y + 2.4, pz, p);
      if (report) addPin('ICSP ' + name, px, y + 8.4, pz);
    });
  }
  function silk(w, d, y, draw) { decal(w, d, 0, y, 0, c => { c.translate(w / 2, d / 2); draw(c); }, g, 24); }
  function traces(c, w, d, color) { // decorative copper routing
    c.strokeStyle = color; c.lineWidth = 0.3;
    for (let i = 0; i < 34; i++) {
      const x = ((i * 17.3) % (w - 14)) - w / 2 + 4, z = ((i * 7.7) % (d - 12)) - d / 2 + 6, e = 2 + (i % 5);
      c.beginPath(); c.moveTo(x, z); c.lineTo(x + e, z); c.lineTo(x + e + 2, z + (i % 2 ? 2 : -2)); c.lineTo(x + e + 6, z + (i % 2 ? 2 : -2)); c.stroke();
      c.fillStyle = color; c.beginPath(); c.arc(x, z, 0.45, 0, 7); c.fill();
    }
  }

  BOARD({ THREE, g, M, black, tin, gold, steel, tan, red, hole, pcb, smd, chip, led, button, female, male, icsp, silk, traces, text, part, box, cyl, decal });

  g.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(object), c = b.getCenter(new THREE.Vector3());
  g.position.set(-c.x, -b.min.y, -c.z);
  const outPins = pins.map(p => ({ id: p.id, name: p.name,
    position: new THREE.Vector3(p.x, p.y, p.z).multiplyScalar(0.02).add(g.position) }));
  const mount = new THREE.Object3D(); mount.name = 'mount'; object.add(mount); // centre of underside
  const set = (k, on) => { leds[k].emissiveIntensity = on ? 3 : 0; };
  const controls = { setPowerLed: on => set('power', on), setBuiltInLed: on => set('builtin', on) };
  const dispose = () => { res.forEach(r => r.dispose()); if (object.parent) object.parent.remove(object); };
  addReflections(THREE, object);
  mergeStill(THREE, object, [g]).forEach(keep);
  const model = { id, object, controls, pins: outPins, mount, dispose };
  controls.setPowerLed(true);
  object.name = id || 'board';
  boardModels.set(object, model);
  return model;
}

