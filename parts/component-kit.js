// Builds small components in the BuxinBlox component format. 1 unit = 50 mm, and `build` works in millimetres.
import { addReflections } from "./component-light.js";
import { electronicsModels } from "./model-registry.js";

export function component(name, build) {
  return function createModel(THREE) {
    const made = new Set();
    const keep = (r) => { made.add(r); return r; };
    const M = (color, metalness = 0, roughness = 0.45, extra = {}) =>
      keep(new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra }));
    const object = new THREE.Group();
    object.name = name;
    const g = new THREE.Group();
    g.scale.setScalar(0.02);
    object.add(g);
    const pins = [];
    const controls = {};
    const tin = M(0xcdd1d5, 0.9, 0.3), black = M(0x18191c), gold = M(0xdcae4c, 0.95, 0.3);

    // Boxes and cylinders are placed by the middle of their underside.
    const add = (geometry, material, x = 0, y = 0, z = 0, parent = g) => {
      const mesh = new THREE.Mesh(keep(geometry), material);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    };
    const box = (w, h, d, material, x, y, z, parent) => add(new THREE.BoxGeometry(w, h, d), material, x, y + h / 2, z, parent);
    const cyl = (r, h, material, x, y, z, parent, sides = 24) =>
      add(new THREE.CylinderGeometry(r, r, h, sides), material, x, y + h / 2, z, parent);
    const pin = (label, x, y, z) => pins.push({ name: label, x, y, z });
    const leg = (label, x, z, top, bottom = 0) => {
      box(0.6, top - bottom, 0.6, tin, x, bottom, z);
      pin(label, x, bottom, z);
    };
    // A soft insulated lead through the given points, with bare metal and a pin at its end.
    const lead = (label, color, points) => {
      const path = points.map((p) => new THREE.Vector3(...p));
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 16, 0.65, 6), M(color));
      const end = path[path.length - 1], before = path[path.length - 2];
      const tip = end.clone().add(end.clone().sub(before).setLength(3));
      const bare = add(new THREE.CylinderGeometry(0.4, 0.4, 3, 8), tin, (end.x + tip.x) / 2, (end.y + tip.y) / 2, (end.z + tip.z) / 2);
      bare.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tip.clone().sub(end).normalize());
      pin(label, tip.x, tip.y, tip.z);
    };
    const text = (s, size, x, y, z, { color = "#fff", front = false, parent = g, turn = 0 } = {}) => {
      const w = s.length * size * 0.72 + 1, h = size * 1.4;
      const c = document.createElement("canvas");
      c.width = Math.round(w * 24);
      c.height = Math.round(h * 24);
      const k = c.getContext("2d");
      k.scale(24, 24);
      k.fillStyle = color;
      k.font = `bold ${size}px Arial`;
      k.textAlign = "center";
      k.textBaseline = "middle";
      k.fillText(s, w / 2, h / 2);
      const mesh = add(new THREE.PlaneGeometry(w, h),
        keep(new THREE.MeshBasicMaterial({ map: keep(new THREE.CanvasTexture(c)), transparent: true, depthWrite: false })), x, y, z, parent);
      if (!front) mesh.rotation.set(-Math.PI / 2, 0, turn);
      return mesh;
    };

    build({ THREE, g, M, keep, add, box, cyl, pin, leg, lead, text, controls, tin, black, gold });

    g.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(object);
    const centre = bounds.getCenter(new THREE.Vector3());
    g.position.set(-centre.x, -bounds.min.y, -centre.z);
    const mount = new THREE.Object3D();
    mount.name = "mount";
    object.add(mount);
    return {
      object, controls, mount,
      pins: pins.map((p) => ({ name: p.name, position: new THREE.Vector3(p.x, p.y, p.z).multiplyScalar(0.02).add(g.position) })),
      dispose() {
        made.forEach((r) => r.dispose());
        object.parent?.remove(object);
      },
    };
  };
}

// Shows the component on its own in the Parts library, in centimetres.
export function componentBuilder(createModel) {
  return function build(ctx, instance, robot, host) {
    const T = ctx.T || window.THREE;
    const model = createModel(T);
    model.object.scale.setScalar(5);
    addReflections(T, model.object);
    electronicsModels.set(model.object, { main: model, object: model.object, dispose: model.dispose });
    (host?.root || ctx.scene).add(model.object);
    return { electronics: model };
  };
}