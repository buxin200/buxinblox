// BuxinBlox four-wheel robot body. Front = +Z, left = +X, ground = y 0.
import { mergeStill } from "../merge-meshes.js";
import { gearMotor } from "../dc-motor/gear-motor.js";

export function createModel(THREE) {
  const geos = new Set(), mats = new Set();
  const G = g => (geos.add(g), g);
  const M = (color, metalness, roughness) => {
    const m = new THREE.MeshStandardMaterial({ color, metalness, roughness });
    mats.add(m); return m;
  };
  const deck = M(0x1b4f8a, 0.55, 0.34), alu = M(0xbfc5cc, 0.9, 0.32),
    steel = M(0x8b9098, 1, 0.28), brass = M(0xc9a24e, 0.95, 0.3),
    rubber = M(0x17181a, 0, 0.92), plastic = M(0xf2b51d, 0, 0.42),
    black = M(0x23252a, 0.1, 0.55), dark = M(0x0c0d0f, 0.3, 0.6);
  const object = new THREE.Group(); object.name = 'BuxinBloxBody';

  const add = (geo, mat, x = 0, y = 0, z = 0, parent = object, name = '') => {
    const m = new THREE.Mesh(G(geo), mat);
    m.position.set(x, y, z); m.name = name;
    m.castShadow = m.receiveShadow = true;
    parent.add(m); return m;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cyl = (r, h, n = 18) => new THREE.CylinderGeometry(r, r, h, n);
  const alongX = g => g.rotateZ(Math.PI / 2);
  const alongZ = g => g.rotateX(Math.PI / 2);

  function rounded(path, cx, cy, w, h, r) {
    const l = cx - w / 2, R = cx + w / 2, b = cy - h / 2, t = cy + h / 2;
    path.moveTo(l + r, b);
    path.lineTo(R - r, b); path.absarc(R - r, b + r, r, -Math.PI / 2, 0, false);
    path.lineTo(R, t - r); path.absarc(R - r, t - r, r, 0, Math.PI / 2, false);
    path.lineTo(l + r, t); path.absarc(l + r, t - r, r, Math.PI / 2, Math.PI, false);
    path.lineTo(l, b + r); path.absarc(l + r, b + r, r, Math.PI, Math.PI * 1.5, false);
    return path;
  }
  // Flat bevelled plate in XZ. y = its underside. slots: [x, z, width, length]
  function plate(w, len, t, r, y, mat, slots = [], holes = [], name = '') {
    const s = rounded(new THREE.Shape(), 0, 0, w, len, r), b = Math.min(0.025, t / 4);
    for (const [x, z, sw, sl] of slots)
      s.holes.push(rounded(new THREE.Path(), x, -z, sw, sl, Math.min(sw, sl) / 2 - 0.001));
    for (const [x, z] of holes)
      s.holes.push(new THREE.Path().absarc(x, -z, 0.065, 0, Math.PI * 2, true));
    const g = new THREE.ExtrudeGeometry(s, { depth: t - 2 * b, bevelThickness: b,
      bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments: 6 });
    g.rotateX(-Math.PI / 2).translate(0, b, 0);
    return add(g, mat, 0, y, 0, object, name);
  }
  // Pan-head screw with hex socket; dir = direction the head faces.
  function screw(x, y, z, dir = [0, 1, 0], parent = object) {
    const s = new THREE.Group(); s.position.set(x, y, z);
    s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir));
    parent.add(s);
    add(cyl(0.07, 0.015, 12), steel, 0, 0.0075, 0, s);
    add(new THREE.CylinderGeometry(0.045, 0.06, 0.03, 12), steel, 0, 0.03, 0, s);
    add(cyl(0.025, 0.006, 6), dark, 0, 0.046, 0, s);
  }
  const each = (xs, zs, fn) => xs.forEach(x => zs.forEach(z => fn(x, z)));
  const pairs = (xs, zs) => xs.flatMap(x => zs.map(z => [x, z]));

  // Decks
  plate(2.4, 4.4, 0.1, 0.32, 0.92, deck,
    [...pairs([-0.95, 0.95], [-0.65, 0, 0.65]).map(p => [...p, 0.1, 0.45]),
     ...pairs([-0.25, 0.25], [-0.9, 0.9]).map(p => [...p, 0.1, 0.5]),
     [0, -1.45, 0.7, 0.1], [0, 1.45, 0.7, 0.1]],
    pairs([-0.6, -0.3, 0.3, 0.6], [-1.95, 1.95]), 'lowerDeck');
  plate(2.3, 3.8, 0.1, 0.3, 1.92, deck,
    [...pairs([-0.82, 0.82], [-0.9, 0, 0.9]).map(p => [...p, 0.1, 0.5]),
     [0, -0.45, 0.6, 0.14], [0, 0.5, 0.6, 0.14]],
    pairs([-0.5, 0, 0.5], [-1.2, 1.35]), 'upperDeck');

  // Hex brass spacers with washers and screws
  each([-0.98, 0.98], [-1.74, 1.74], (x, z) => {
    add(cyl(0.085, 0.9, 6), brass, x, 1.47, z);
    for (const y of [1.035, 1.905]) add(cyl(0.12, 0.03), alu, x, y, z);
    screw(x, 2.02, z); screw(x, 0.92, z, [0, -1, 0]);
  });

  // Gear motors, brackets and axles
  const motors = { left: new THREE.Group(), right: new THREE.Group() };
  motors.left.name = 'motors_left'; motors.right.name = 'motors_right';
  object.add(motors.left, motors.right);
  each([-1, 1], [-1, 1], (sx, sz) => {
    const first = object.children.length;
    const wz = 1.45 * sz, gz = wz - 0.1 * sz;
    gearMotor({ add, box, cyl, alongX, alongZ, plastic, black, steel, brass }, sx, sz, object);
    add(box(0.04, 0.44, 0.56), alu, 0.53 * sx, 0.7, gz);                // bracket
    add(box(0.16, 0.025, 0.56), alu, 0.47 * sx, 0.9075, gz);            // flange
    for (const dz of [-0.17, 0.17]) {
      screw(0.51 * sx, 0.68, gz + dz, [-sx, 0, 0]);
      screw(0.72 * sx, 1.02, gz + dz);
      screw(1.15 * sx, 0.56, gz + dz * 1.4, [sx, 0, 0]);
    }
    const motorGroup = sx > 0 ? motors.left : motors.right;
    for (const child of object.children.slice(first)) motorGroup.add(child);
  });

  // Bumpers
  for (const s of [-1, 1]) {
    plate(2.6, 0.12, 0.26, 0.05, 0.84, alu).position.z = 2.38 * s;
    plate(2.4, 0.07, 0.16, 0.03, 0.89, rubber).position.z = 2.465 * s;
    for (const x of [-0.75, 0.75]) {
      add(box(0.18, 0.08, 0.3), alu, x, 0.88, 2.19 * s);
      screw(x, 0.97, 2.29 * s, [0, 1, 0]);
      add(box(0.14, 0.012, 0.1), alu, x, 0.964, 2.28 * s);
    }
  }

  // Wheels
  const tyreGeo = G(alongX(new THREE.LatheGeometry(
    [[.46, -.22], [.58, -.25], [.65, -.23], [.67, -.17], [.67, .17], [.65, .23], [.58, .25], [.46, .22], [.46, -.22]]
      .map(p => new THREE.Vector2(...p)), 40)));
  const treadGeo = G(box(0.19, 0.04, 0.095));
  const left = [], right = [];
  each([-1, 1], [-1, 1], (s, sz) => {
    const w = new THREE.Group(); w.position.set(1.65 * s, 0.7, 1.45 * sz);
    w.name = `wheel_${sz > 0 ? 'front' : 'rear'}_${s > 0 ? 'left' : 'right'}`;
    object.add(w); (s > 0 ? left : right).push(w);
    add(tyreGeo, rubber, 0, 0, 0, w);
    for (let i = 0; i < 32; i++) for (const side of [-1, 1]) {   // chevron tread
      const a = Math.PI / 2 + (i + (side > 0 ? 0.5 : 0)) * Math.PI / 16;
      const t = add(treadGeo, rubber, side * 0.092, 0.677 * Math.sin(a), 0.677 * Math.cos(a), w);
      t.rotation.set(Math.PI / 2 - a, side * 0.28, 0, 'XYZ');
    }
    const barrel = alongX(new THREE.CylinderGeometry(0.465, 0.465, 0.42, 32, 1, true));
    const inner = M(0x5a5f68, 0.9, 0.4); inner.side = THREE.DoubleSide;
    add(barrel, inner, 0, 0, 0, w);
    add(alongX(cyl(0.465, 0.04, 32)), dark, -0.04 * s, 0, 0, w);
    for (const x of [-0.215, 0.215])
      add(new THREE.TorusGeometry(0.455, 0.028, 6, 40).rotateY(Math.PI / 2), alu, x, 0, 0, w);
    for (let i = 0; i < 5; i++) {
      const spoke = new THREE.Group(); spoke.rotation.x = i * Math.PI * 0.4; w.add(spoke);
      for (const dz of [-0.055, 0.055]) {
        const bar = add(box(0.07, 0.34, 0.06), alu, 0.16 * s, 0.29, dz * 1.1, spoke);
        bar.rotation.x = dz * 2;
      }
      const a = i * Math.PI * 0.4 + 0.63;
      screw(0.22 * s, 0.09 * Math.cos(a), 0.09 * Math.sin(a), [s, 0, 0], w);
    }
    add(alongX(cyl(0.15, 0.3, 20)), alu, 0.07 * s, 0, 0, w, 'hub');
    add(alongX(cyl(0.045, 0.07, 6)), brass, 0.245 * s, 0, 0, w);
  });

  // Mounting points. position = mounting face; userData = reserved space.
  const mounts = {};
  const mount = (key, pos, size, offset) => {
    const o = new THREE.Object3D(); o.name = 'mount_' + key;
    o.position.set(...pos); o.userData = { size, offset };
    object.add(o); mounts[key] = o;
  };
  const top = (key, pos, size) => mount(key, pos, size, [0, size[1] / 2, 0]);
  const under = (key, pos, size) => mount(key, pos, size, [0, -size[1] / 2, 0]);
  top('ultrasonicFront', [0, 1.02, 2.0], [1.2, 0.55, 0.3]);
  top('rearSensor', [0, 1.02, -2.0], [1.2, 0.55, 0.3]);
  top('battery', [0, 1.02, -0.55], [1.3, 0.6, 1.5]);
  top('motorDriver', [0, 1.02, 0.85], [1.1, 0.45, 0.9]);
  top('controller', [0, 2.02, -0.35], [1.4, 0.35, 1.6]);
  top('lidar', [0, 2.02, 1.02], [1.0, 0.7, 1.0]);
  top('camera', [0, 2.02, 1.73], [0.5, 0.4, 0.25]);
  under('radar', [0, 1.92, 1.73], [0.7, 0.3, 0.2]);
  under('lineLeft', [0.45, 0.92, 2.0], [0.35, 0.55, 0.26]);
  under('lineRight', [-0.45, 0.92, 2.0], [0.35, 0.55, 0.26]);

  const clamp = v => Math.max(-1, Math.min(1, Number(v) || 0));
  let goalL = 0, goalR = 0, curL = 0, curR = 0;
  const controls = {
    setLeftWheels: v => { goalL = clamp(v); },
    setRightWheels: v => { goalR = clamp(v); },
    update(dt) {
      const k = 1 - Math.exp(-6 * dt), rate = 9 * dt; // 9 rad/s at full speed
      curL += (goalL - curL) * k; curR += (goalR - curR) * k;
      left.forEach(w => { w.rotation.x = (w.rotation.x + curL * rate) % (Math.PI * 2); });
      right.forEach(w => { w.rotation.x = (w.rotation.x + curR * rate) % (Math.PI * 2); });
    },
  };
  mergeStill(THREE, object, [motors.left, motors.right, ...left, ...right]).forEach(G);
  const dispose = () => {
    geos.forEach(g => g.dispose()); mats.forEach(m => m.dispose());
    if (object.parent) object.parent.remove(object);
  };
  return { object, controls, mounts, motors, wheels: { left, right }, dispose };
}
