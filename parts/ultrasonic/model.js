/* HC-SR04 model. Three.js r128. 1 unit = 50 mm. +Z is forward, +Y up.
   Origin = bottom centre of the mounting foot. */
import { addReflections } from "../component-light.js";
import { ultrasonicModels } from "../model-registry.js";
import { mergeStill } from "../merge-meshes.js";

export function createModel(THREE) {
    const mm = v => v / 50, object = new THREE.Group(), junk = [];
    object.name = 'HC-SR04';
    const keep = x => (junk.push(x), x);
    const mat = (color, metalness = 0.1, roughness = 0.6) =>
      keep(new THREE.MeshStandardMaterial({ color, metalness, roughness }));
    const blue = mat(0x1557a6), silver = mat(0xc4c8cc, 0.85, 0.3),
      black = mat(0x151515), gold = mat(0xd4af37, 0.9, 0.3), grey = mat(0x3a3f45);
    function add(geo, m, x, y, z, parent = object) {
      const mesh = new THREE.Mesh(keep(geo), m);
      mesh.position.set(mm(x), mm(y), mm(z));
      parent.add(mesh);
      return mesh;
    }
    const box = (w, h, d, m, x, y, z) =>
      add(new THREE.BoxGeometry(mm(w), mm(h), mm(d)), m, x, y, z);
    const cyl = (r, len, m, x, y, z, open) => {
      const c = add(new THREE.CylinderGeometry(mm(r), mm(r), mm(len), 32, 1, !!open), m, x, y, z);
      c.rotation.x = Math.PI / 2;
      return c;
    };
    function label(text, w, h, x, y, z) {
      if (typeof document === 'undefined') return;
      const c = document.createElement('canvas');
      c.width = 256; c.height = Math.round(256 * h / w);
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = 'bold ' + Math.min(c.height * 0.8, 400 / text.length) + 'px sans-serif';
      g.fillText(text, 128, c.height / 2);
      const map = keep(new THREE.CanvasTexture(c));
      add(new THREE.PlaneGeometry(mm(w), mm(h)),
        keep(new THREE.MeshBasicMaterial({ map, transparent: true })), x, y, z);
    }

    // Mounting foot with two screw heads, and upright bracket
    box(30, 2, 14, grey, 0, 1, -3);
    [-11, 11].forEach(x => add(new THREE.CylinderGeometry(mm(1.8), mm(1.8), mm(1), 16), silver, x, 2.5, -6));
    box(20, 8, 2, grey, 0, 6, -1.8);
    // 45 x 20 x 1.6 mm PCB
    const cy = 18; // board centre height
    box(45, 20, 1.6, blue, 0, cy, 0);
    [-20.5, 20.5].forEach(x => [-8, 8].forEach(y => cyl(1.1, 1.8, silver, x, cy + y, 0)));
    // Two 16 mm transducers, 26 mm apart
    [-13, 13].forEach(x => {
      cyl(8, 12, silver, x, cy, 6.8, true).material.side = THREE.DoubleSide;
      add(new THREE.TorusGeometry(mm(7.3), mm(0.7), 8, 32), silver, x, cy, 12.8);
      cyl(6.8, 1, black, x, cy, 8);
      for (let r = 2; r <= 6; r += 2)
        add(new THREE.TorusGeometry(mm(r), mm(0.18), 4, 32), grey, x, cy, 8.6);
    });
    box(4, 9, 3.5, silver, 0, cy + 3, 2.5); // crystal
    label('HC-SR04', 9, 3, 0, cy - 3.5, 0.9);
    label('T', 3, 3, -3.5, cy + 8, 0.9);
    label('R', 3, 3, 3.5, cy + 8, 0.9);

    // Right-angle header, 2.54 mm pitch: VCC, Trig, Echo, GND (seen from the front)
    const pins = ['VCC', 'Trig', 'Echo', 'GND'].map((name, i) => {
      const x = (i - 1.5) * 2.54;
      box(2.5, 2.5, 2.5, black, x, cy - 10, -2);
      box(0.64, 0.64, 7, gold, x, cy - 10, -6.5);
      return { name, position: new THREE.Vector3(mm(x), mm(cy - 10), mm(-10)) };
    });
    label('VCC Trig Echo GND', 22, 2.6, 0, cy - 7.8, 0.9);

    // Sensing origin and highlight
    const sensorOrigin = new THREE.Object3D();
    sensorOrigin.position.set(0, mm(cy), mm(13));
    object.add(sensorOrigin);
    const body = new THREE.Group();
    object.children.filter(n => n !== sensorOrigin).forEach(n => body.add(n));
    object.add(body);
    const outline = new THREE.BoxHelper(body, 0xffc83d);
    outline.visible = false;
    junk.push(outline.geometry, outline.material);

    const mount = {
      footprint: { width: mm(45), height: mm(28), depth: mm(23) },
      sensorOrigin,
      /* Sits just ahead of the car's front-most point (+Z), so it cannot
         overlap the body. The car is not edited, only given one child. */
      attachToCar(car, opts = {}) {
        const p = car.position.clone(), q = car.quaternion.clone(), s = car.scale.clone();
        const parent = car.parent;
        if (parent) parent.remove(car);
        car.position.set(0, 0, 0); car.quaternion.identity(); car.scale.set(1, 1, 1);
        if (object.parent) object.parent.remove(object);
        car.updateMatrixWorld(true);
        const b = new THREE.Box3().setFromObject(car);
        car.position.copy(p); car.quaternion.copy(q); car.scale.copy(s);
        if (parent) parent.add(car);
        object.position.set(
          opts.x !== undefined ? opts.x : (b.min.x + b.max.x) / 2,
          opts.y !== undefined ? opts.y : (b.min.y + b.max.y) / 2,
          b.max.z + mm(12));
        car.add(object);
      }
    };
    addReflections(THREE, object);
    mergeStill(THREE, object, [body]).forEach(keep);
    const controls = {
      setSelected(on) { outline.update(); outline.visible = on; },
      outline // add to the scene (not the car) to show selection
    };
    function dispose() {
      if (object.parent) object.parent.remove(object);
      if (outline.parent) outline.parent.remove(outline);
      junk.forEach(x => x.dispose());
    }
    return { object, controls, pins, mount, dispose };
  }

export function build({ T }, instance, robot, host) {
  T = T || window.THREE;
  const model = createModel(T);
  const wrapper = new T.Group();
  wrapper.name = "UltrasonicSensor";
  model.object.scale.setScalar(5); // 50 mm units to centimetres
  wrapper.add(model.object);
  const p = instance.mountPoint?.position || [0, 0, 0];
  wrapper.position.set(...p);
  if (instance.mountPoint?.facing === "back") wrapper.rotation.y = Math.PI;
  (host?.root || robot?.root).add(wrapper);
  ultrasonicModels.set(model.object, model);
  return { ultrasonic: model };
}
