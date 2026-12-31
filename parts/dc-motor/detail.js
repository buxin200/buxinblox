// One gear motor on its own, with its two terminals. The shape comes from the robot car's motors.
import { gearMotor } from "./gear-motor.js";

export function createModel(THREE) {
  const made = new Set();
  const keep = (r) => { made.add(r); return r; };
  const M = (color, metalness, roughness) => keep(new THREE.MeshStandardMaterial({ color, metalness, roughness }));
  const object = new THREE.Group();
  object.name = "Gear motor";
  const g = new THREE.Group();
  object.add(g);
  const add = (geometry, material, x = 0, y = 0, z = 0, parent = g, name = "") => {
    const mesh = new THREE.Mesh(keep(geometry), material);
    mesh.position.set(x, y, z);
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cyl = (r, h, n = 18) => new THREE.CylinderGeometry(r, r, h, n);
  const { terminals, axle } = gearMotor({
    add, box, cyl,
    alongX: (q) => q.rotateZ(Math.PI / 2),
    alongZ: (q) => q.rotateX(Math.PI / 2),
    plastic: M(0xf2b51d, 0, 0.42), black: M(0x23252a, 0.1, 0.55), steel: M(0x8b9098, 1, 0.28), brass: M(0xc9a24e, 0.95, 0.3),
  }, 1, 1, g);
  // A cross on the shaft shows the turning.
  const hub = new THREE.Group();
  hub.position.set(axle[0] + 0.2, axle[1], axle[2]);
  g.add(hub);
  const white = M(0xf4f6f8, 0, 0.4), red = M(0xe0352b, 0, 0.4);
  add(box(0.05, 0.62, 0.1), white, 0, 0, 0, hub);
  add(box(0.05, 0.1, 0.62), white, 0, 0, 0, hub);
  add(box(0.06, 0.12, 0.11), red, 0, 0.27, 0, hub);

  g.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(object);
  const c = bounds.getCenter(new THREE.Vector3());
  g.position.set(-c.x, -bounds.min.y, -c.z);
  const mount = new THREE.Object3D();
  mount.name = "mount";
  object.add(mount);
  return {
    object, mount,
    controls: { turn(angle) { hub.rotation.x = angle; } },
    pins: ["Terminal +", "Terminal −"].map((name, i) => ({ name, position: new THREE.Vector3(...terminals[i]).add(g.position) })),
    dispose() {
      made.forEach((r) => r.dispose());
      object.parent?.remove(object);
    },
  };
}