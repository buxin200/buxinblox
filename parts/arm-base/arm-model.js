/* BuxinBlox desktop servo robot arm
   Parts            Material / colour                  Size (units)
   Deck + 4 feet    powder-coated steel, rubber        radius 1.55
   Control board    green PCB, chips, pins, USB, LED   0.95 x 0.5
   Turntable        brushed aluminium bearing, yoke    radius 0.75
   Upper / forearm  anodised aluminium side plates     2.0 / 1.7
   5 servos         black plastic, label, brass horn   hinge axis = X
   Wiring           brown, red, orange silicone        flexes with joints
   Gripper          geared jaws, ribbed rubber pads    0.9
   Fasteners        steel socket-head screws */
import { mergeStill } from "../merge-meshes.js";

export function createModel(THREE) {
  const owned = new Set();
  const own = (x) => (owned.add(x), x);
  const std = (color, roughness, metalness = 0, extra = {}) =>
    own(new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra }));
  const coat = (color) => own(new THREE.MeshPhysicalMaterial({
    color, metalness: 0.55, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.25 }));
  const M = {
    deck: std(0x2b3040, 0.55, 0.6), rubber: std(0x151619, 0.95),
    case: std(0x17191d, 0.42), seam: std(0x050506, 0.7),
    steel: std(0xc4c9d1, 0.28, 1), alu: std(0xaab1bb, 0.45, 0.9),
    brass: std(0xd5a843, 0.3, 1), pcb: std(0x12704a, 0.55, 0.1),
    white: std(0xe9e6dc, 0.6), orange: coat(0xf2761f), teal: coat(0x1699ad),
    green: coat(0x2ea65a), pink: coat(0xd9447a),
    red: std(0xc92a2a, 0.5), brown: std(0x5a341c, 0.5), yellow: std(0xf29f05, 0.5),
    led: std(0x225533, 0.3, 0, { emissive: 0x35ff7a, emissiveIntensity: 2 }),
  };

  const add = (p, geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(own(geo), mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    p.add(m);
    return m;
  };
  const group = (p, x = 0, y = 0, z = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    p.add(g);
    return g;
  };
  const extrude = (shape, depth, bevel, seg = 12) => {
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: depth - bevel * 2, bevelSize: bevel, bevelOffset: -bevel,
      bevelThickness: bevel, bevelSegments: 1, curveSegments: seg });
    g.translate(0, 0, -(depth - bevel * 2) / 2);
    return g;
  };
  // Box with rounded, bevelled edges
  const box = (p, w, h, d, mat, x, y, z, r = 0.035) => {
    r = Math.min(r, w / 3, h / 3, d / 3);
    const a = w / 2, b = h / 2, s = new THREE.Shape();
    s.moveTo(-a + r, -b);
    s.absarc(a - r, -b + r, r, -Math.PI / 2, 0);
    s.absarc(a - r, b - r, r, 0, Math.PI / 2);
    s.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI);
    s.absarc(-a + r, -b + r, r, Math.PI, Math.PI * 1.5);
    return add(p, extrude(s, d, r * 0.6, 2), mat, x, y, z);
  };
  const cyl = (p, r, h, mat, x, y, z, axis = 'y', sides = 24) => {
    const m = add(p, new THREE.CylinderGeometry(r, r, h, sides), mat, x, y, z);
    if (axis === 'x') m.rotation.z = -Math.PI / 2;
    if (axis === 'z') m.rotation.x = Math.PI / 2;
    return m;
  };
  // Socket-head screw with washer and hex recess; dir points out of the surface
  const screw = (p, x, y, z, dir = [0, 1, 0], s = 1) => {
    const g = group(p, x, y, z);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir));
    cyl(g, 0.06 * s, 0.012, M.alu, 0, 0.006, 0, 'y', 10);
    cyl(g, 0.042 * s, 0.04, M.steel, 0, 0.03, 0, 'y', 10);
    cyl(g, 0.02 * s, 0.004, M.seam, 0, 0.052, 0, 'y', 6);
  };

  const label = (p, text, w, h, x, y, z) => {
    if (typeof document === 'undefined') return;
    const c = document.createElement('canvas');
    c.width = 256; c.height = Math.round(256 * h / w);
    const g = c.getContext('2d');
    g.fillStyle = '#f4f1e6'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#17191d'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 40px sans-serif';
    g.fillText(text, 128, c.height / 2, 236);
    const map = own(new THREE.CanvasTexture(c));
    if (THREE.SRGBColorSpace !== undefined) map.colorSpace = THREE.SRGBColorSpace;
    add(p, new THREE.PlaneGeometry(w, h), std(0xffffff, 0.6, 0, { map }), x, y, z);
  };

  // Side plates with lightening holes, running from y = 0 to y = length
  const link = (p, length, half, r, mat) => {
    const s = new THREE.Shape();
    s.absarc(0, 0, r, Math.PI, Math.PI * 2);
    s.absarc(0, length, r, 0, Math.PI);
    if (length > 1) for (const t of [0.32, 0.5, 0.68]) {
      const hole = new THREE.Path();
      hole.absarc(0, length * t, r * 0.45, 0, Math.PI * 2, true);
      s.holes.push(hole);
    }
    const geo = extrude(s, 0.08, 0.018);
    geo.rotateY(Math.PI / 2);
    for (const side of [-1, 1]) {
      add(p, geo, mat, side * half);
      for (const y of [length * 0.18, length * 0.84])
        screw(p, side * (half + 0.04), y, 0, [side, 0, 0]);
    }
    for (const t of length > 1 ? [0.18, 0.84] : [0.8])
      cyl(p, 0.055, half * 2, M.alu, 0, length * t, 0, 'x', 6);
  };

  // Hobby servo; its output axis passes through (0, y, 0)
  const servo = (p, w, y) => {
    const g = group(p, 0, y, 0);
    box(g, w, 0.6, 0.4, M.case, 0, -0.14, 0);
    for (const dy of [0.04, -0.33]) box(g, w + 0.006, 0.014, 0.406, M.seam, 0, dy, 0, 0.004);
    box(g, w * 0.9, 0.05, 0.6, M.case, 0, -0.02, 0, 0.012);
    for (const x of [-w * 0.3, w * 0.3])
      for (const z of [-0.25, 0.25]) screw(g, x, 0.005, z, [0, 1, 0], 0.8);
    label(g, 'BuxinBlox MG996', w * 0.85, 0.16, 0, -0.18, 0.202);
    box(g, 0.14, 0.07, 0.05, M.seam, 0, -0.38, -0.21, 0.01);
  };
  // Brass spline, horn disc and screws that turn with the joint
  const horn = (j, half) => {
    cyl(j, 0.07, half * 2, M.steel, 0, 0, 0, 'x');
    for (const side of [-1, 1]) {
      cyl(j, 0.19, 0.05, M.alu, side * half, 0, 0, 'x');
      cyl(j, 0.085, 0.08, M.brass, side * half, 0, 0, 'x', 24);
      screw(j, side * (half + 0.04), 0, 0, [side, 0, 0], 1.1);
      for (const [y, z] of [[0.13, 0], [-0.13, 0], [0, 0.13], [0, -0.13]])
        screw(j, side * (half + 0.025), y, z, [side, 0, 0], 0.6);
    }
  };

  const object = new THREE.Group();
  object.name = 'BuxinBloxRobotArm';
  const components = {};
  // Group existing geometry without changing its position or detail.
  const collect = (parent, start, key) => {
    const g = new THREE.Group();
    g.name = 'arm-' + key;
    g.userData.mount = key;
    for (const child of parent.children.slice(start)) g.add(child);
    parent.add(g);
    components[key] = g;
    return g;
  };

  // Deck, feet and control board
  cyl(object, 1.55, 0.26, M.deck, 0, 0.21, 0, 'y', 64);
  for (const y of [0.09, 0.33]) {
    const rim = add(object, new THREE.TorusGeometry(1.53, 0.022, 6, 56), M.alu, 0, y, 0);
    rim.rotation.x = Math.PI / 2;
  }
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * Math.PI / 2;
    cyl(object, 0.18, 0.08, M.rubber, Math.cos(a) * 1.2, 0.04, Math.sin(a) * 1.2);
    screw(object, Math.cos(a) * 1.34, 0.34, Math.sin(a) * 1.34, [0, 1, 0], 1.3);
  }
  const pcb = group(object, 0, 0.38, -1.13);
  box(pcb, 0.95, 0.035, 0.5, M.pcb, 0, 0, 0, 0.01);
  for (const x of [-0.43, 0.43]) for (const z of [-0.2, 0.2]) cyl(pcb, 0.03, 0.03, M.brass, x, -0.025, z);
  box(pcb, 0.2, 0.06, 0.2, M.case, 0.02, 0.045, 0.02, 0.01);
  for (let i = -3; i <= 3; i++) for (const z of [-0.095, 0.135])
    box(pcb, 0.012, 0.012, 0.05, M.steel, 0.02 + i * 0.026, 0.024, z, 0.002);
  box(pcb, 0.18, 0.11, 0.2, M.steel, -0.34, 0.07, -0.14, 0.02); // USB
  box(pcb, 0.13, 0.05, 0.01, M.seam, -0.34, 0.07, -0.245, 0.003);
  for (let i = 0; i < 5; i++) {
    box(pcb, 0.05, 0.07, 0.1, M.case, 0.16 + i * 0.065, 0.052, -0.13, 0.008);
    cyl(pcb, 0.008, 0.07, M.brass, 0.16 + i * 0.065, 0.11, -0.13);
  }
  for (const x of [-0.3, -0.19]) cyl(pcb, 0.045, 0.12, M.alu, x, 0.08, 0.13);
  for (const x of [-0.43, 0.43]) for (const z of [-0.2, 0.2]) screw(pcb, x, 0.018, z, [0, 1, 0], 0.7);
  const powerLight = cyl(pcb, 0.032, 0.04, M.led, 0.36, 0.038, 0.12);
  powerLight.userData.mount = 'power-light';
  components['power-light'] = powerLight;
  components.board = pcb;
  pcb.userData.mount = 'board';
  box(object, 0.94, 0.23, 0.08, M.alu, 0, 0.21, 1.52, 0.02);
  label(object, 'BuxinBlox', 0.88, 0.18, 0, 0.21, 1.562);

  // Fifth servo: fixed to the deck and driving the turntable through a gear.
  const baseDrive = group(object, 0.96, 0.34, 0.57);
  baseDrive.rotation.y = -0.55;
  const baseMotor = group(baseDrive, 0, 0.24, 0);
  baseMotor.scale.setScalar(0.72);
  baseMotor.rotation.z = Math.PI / 2;
  servo(baseMotor, 0.62, 0);
  cyl(baseDrive, 0.075, 0.16, M.steel, 0, 0.5, 0, 'y', 24);
  const baseGear = group(baseDrive, 0, 0.55, 0);
  cyl(baseGear, 0.19, 0.08, M.brass, 0, 0, 0, 'y', 32);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    const tooth = box(baseGear, 0.07, 0.08, 0.07, M.brass,
      Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2, 0.01);
    tooth.rotation.y = -a;
  }
  for (const x of [-0.27, 0.27]) screw(baseDrive, x, 0, 0, [0, 1, 0], 0.8);

  // Turntable
  const turntableStart = object.children.length;
  cyl(object, 0.8, 0.05, M.alu, 0, 0.365, 0, 'y', 64);
  for (let i = 0; i < 24; i++) {
    const a = i * Math.PI / 12;
    add(object, new THREE.SphereGeometry(0.035, 8, 5), M.steel,
      Math.cos(a) * 0.74, 0.415, Math.sin(a) * 0.74);
  }
  const base = group(object, 0, 0.5, 0);
  cyl(base, 0.78, 0.13, M.teal, 0, 0, 0, 'y', 64);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    screw(base, Math.cos(a) * 0.66, 0.065, Math.sin(a) * 0.66);
  }
  for (const side of [-1, 1]) {
    box(base, 0.1, 0.9, 0.46, M.teal, side * 0.58, 0.5, 0, 0.04);
    box(base, 0.26, 0.08, 0.5, M.teal, side * 0.5, 0.1, 0);
    cyl(base, 0.19, 0.04, M.alu, side * 0.645, 0.84, 0, 'x');
    screw(base, side * 0.665, 0.84, 0, [side, 0, 0], 1.6);
    for (const y of [0.25, 0.5]) screw(base, side * 0.63, y, 0, [side, 0, 0]);
  }
  const shoulderServoStart = base.children.length;
  servo(base, 0.62, 0.84);
  const shoulderServo = collect(base, shoulderServoStart, 'shoulder-servo');

  const shoulder = group(base, 0, 0.84, 0);
  horn(shoulder, 0.495);
  link(shoulder, 2, 0.42, 0.25, M.orange);
  let mark = shoulder.children.length;
  servo(shoulder, 0.4, 2);
  const elbowServo = collect(shoulder, mark, 'elbow-servo');
  const elbow = group(shoulder, 0, 2, 0);
  horn(elbow, 0.495);
  link(elbow, 1.7, 0.31, 0.22, M.green);
  mark = elbow.children.length;
  servo(elbow, 0.32, 1.7);
  const wristServo = collect(elbow, mark, 'wrist-servo');
  const wrist = group(elbow, 0, 1.7, 0);
  horn(wrist, 0.385);
  link(wrist, 0.24, 0.22, 0.17, M.pink);

  // Gripper
  const gripperStart = wrist.children.length;
  box(wrist, 0.68, 0.16, 0.34, M.pink, 0, 0.33, 0);
  box(wrist, 0.3, 0.2, 0.18, M.case, 0, 0.29, 0.24);
  label(wrist, 'SG90', 0.22, 0.09, 0, 0.27, 0.332);
  for (const x of [-0.28, 0.28]) screw(wrist, x, 0.33, 0.17, [0, 0, 1]);
  const fingers = [-1, 1].map((side) => {
    const f = group(wrist, side * 0.13, 0.45, 0);
    cyl(f, 0.11, 0.08, M.brass, 0, 0, 0.13, 'z');
    for (let i = 0; i < 14; i++) {
      const a = i * Math.PI / 7;
      const t = box(f, 0.028, 0.04, 0.08, M.brass,
        Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0.13, 0.005);
      t.rotation.z = a - Math.PI / 2;
    }
    screw(f, 0, 0, 0.17, [0, 0, 1]);
    box(f, 0.09, 0.34, 0.2, M.pink, 0, 0.14, 0);
    box(f, 0.08, 0.24, 0.22, M.alu, -side * 0.05, 0.32, 0, 0.02);
    box(f, 0.045, 0.22, 0.24, M.rubber, -side * 0.108, 0.32, 0, 0.012);
    for (let i = 0; i < 5; i++)
      box(f, 0.016, 0.018, 0.23, M.rubber, -side * 0.128, 0.24 + i * 0.04, 0, 0.004);
    return { f, side };
  });

  collect(wrist, gripperStart, 'gripper');
  shoulder.userData.mount = 'shoulder';
  elbow.userData.mount = 'elbow';
  wrist.userData.mount = 'wrist';
  base.userData.mount = 'turntable';
  components.shoulder = shoulder;
  components.elbow = elbow;
  components.wrist = wrist;
  components.turntable = collect(object, turntableStart, 'turntable');
  baseDrive.userData.mount = 'turntable';
  components.baseDrive = baseDrive;
  components.shoulderServo = shoulderServo;
  components.elbowServo = elbowServo;
  components.wristServo = wristServo;

  // Flexible three-core wires, rebuilt whenever a joint moves
  const anchor = (p, x, y, z) => group(p, x, y, z);
  const runs = [
    [anchor(object, 0.35, 0.45, -1.1), anchor(base, 0, 0.5, -0.24)],
    [anchor(base, 0, 0.5, -0.24), anchor(shoulder, 0, 1.6, -0.23)],
    [anchor(shoulder, 0, 1.6, -0.23), anchor(elbow, 0, 1.3, -0.23)],
    [anchor(elbow, 0, 1.3, -0.23), anchor(wrist, 0, 0.3, -0.19)],
  ];
  const wires = runs.flatMap(([a, b]) => [M.brown, M.red, M.yellow].map((mat, i) => ({
    a, b, dx: (i - 1) * 0.045,
    mesh: add(object, new THREE.BufferGeometry(), mat),
  })));
  for (const [a, b] of runs) for (const n of [a, b]) box(n, 0.18, 0.06, 0.07, M.case, 0, 0, 0, 0.01);
  const route = () => {
    object.updateWorldMatrix(true, true);
    for (const { a, b, dx, mesh } of wires) {
      const at = (n, z) => object.worldToLocal(n.localToWorld(new THREE.Vector3(dx, 0, z)));
      owned.delete(mesh.geometry);
      mesh.geometry.dispose();
      mesh.geometry = own(new THREE.TubeGeometry(new THREE.CubicBezierCurve3(
        at(a, 0), at(a, -0.45), at(b, -0.45), at(b, 0)), 18, 0.018, 6));
    }
  };

  // Limits keep the gripper above the deck
  const limits = { base: [-90, 90], shoulder: [-45, 45], elbow: [-30, 110],
    wrist: [-90, 90], gripper: [0, 100] };
  const defaults = { base: 0, shoulder: -10, elbow: 50, wrist: 40, gripper: 60 };
  // Several joints can move in one step, so shape the wires once at the end of it.
  let routing = false;
  const queueRoute = () => {
    if (routing) return;
    routing = true;
    Promise.resolve().then(() => { routing = false; if (owned.size) route(); });
  };
  const clamp = (k, v) => {
    const n = Number(v);
    return Math.min(limits[k][1], Math.max(limits[k][0], Number.isFinite(n) ? n : defaults[k]));
  };
  const turn = (key, part, axis) => (deg) => {
    const v = clamp(key, deg);
    const angle = THREE.MathUtils.degToRad(v);
    if (part.rotation[axis] === angle) return v;
    part.rotation[axis] = angle;
    if (key === 'base') baseGear.rotation.y = -part.rotation.y * 3;
    queueRoute();
    return v;
  };
  const controls = {
    setBase: turn('base', base, 'y'),
    setShoulder: turn('shoulder', shoulder, 'x'),
    setElbow: turn('elbow', elbow, 'x'),
    setWrist: turn('wrist', wrist, 'x'),
    setGripper(percent) {
      const v = clamp('gripper', percent);
      for (const { f, side } of fingers) f.rotation.z = -side * THREE.MathUtils.degToRad(v * 0.35);
      return v;
    },
    setLed(on) { M.led.emissiveIntensity = on ? 2 : 0; return Boolean(on); },
  };
  for (const k of Object.keys(defaults))
    controls['set' + k[0].toUpperCase() + k.slice(1)](defaults[k]);
  mergeStill(THREE, object, [...Object.values(components), shoulder, elbow, wrist, base, baseGear,
    ...fingers.map((x) => x.f), ...runs.flat(), ...wires.map((w) => w.mesh)]).forEach(own);
  route();

  object.userData = { limits, defaults };
  const dispose = () => {
    if (object.parent) object.parent.remove(object);
    owned.forEach((x) => x.dispose());
    owned.clear();
  };

  const setComponents = (present) => {
    const has = (key) => present.includes(key);
    components.board.visible = has('board') || has('power-light');
    // Keep the power light selectable even when the board is absent.
    components['power-light'].visible = has('power-light');
    for (const child of pcb.children) {
      if (child !== components['power-light']) child.visible = has('board');
    }
    components.turntable.visible = has('turntable');
    components.baseDrive.visible = has('turntable');
    components.shoulder.visible = has('shoulder');
    components.elbow.visible = has('elbow');
    components.wrist.visible = has('wrist');
    components.gripper.visible = has('gripper');
    components.shoulderServo.visible = has('shoulder');
    components.elbowServo.visible = has('elbow');
    components.wristServo.visible = has('wrist');
    const chain = ['turntable', 'shoulder', 'elbow', 'wrist'];
    wires.forEach((wire, i) => {
      const index = Math.floor(i / 3);
      wire.mesh.visible = chain.slice(0, index + 1).every(has);
    });
  };

  return { object, controls, dispose, components, joints: { base, shoulder, elbow, wrist }, setComponents };
}