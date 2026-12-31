// The supplied boards use 1 unit = 5 cm. BuxinBlox uses centimetres.
export const BOARD_SCALE = 5;

export function buildDetailedBoard(ctx, instance, host, createModel) {
  if (!instance.mountPoint || !host?.root) return {};
  const T = ctx.T || window.THREE;
  const model = createModel(T);
  const wrapper = new T.Group();
  wrapper.name = "DetailedBoard";
  model.object.scale.setScalar(BOARD_SCALE);
  wrapper.add(model.object);
  wrapper.position.set(...instance.mountPoint.position);
  host.root.add(wrapper);
  return { board: model };
}

export async function replaceArmBoard(T, arm, boardId = "board-uno") {
  const mod = await import(new URL(`./${boardId}/model.js`, import.meta.url).href);
  if (!mod.createModel) return null;
  const pcb = arm.components.board;
  const light = arm.components["power-light"];
  for (const child of [...pcb.children]) {
    if (child !== light) pcb.remove(child);
  }
  // A rear platform gives the detailed board room behind the turntable.
  pcb.position.set(0, 0.34, -1.35);
  const platform = new T.Mesh(
    new T.BoxGeometry(1.4, 0.08, 0.94),
    new T.MeshStandardMaterial({ color: 0x2b3040, roughness: 0.6, metalness: 0.3 }),
  );
  platform.position.y = -0.04;
  platform.castShadow = platform.receiveShadow = true;
  pcb.add(platform);

  const model = mod.createModel(T);
  model.object.scale.setScalar(BOARD_SCALE * 0.14);
  const holder = new T.Group();
  holder.add(model.object);
  holder.position.set(-0.06, 0, 0);
  pcb.add(holder);
  light.position.set(0.62, 0.02, 0);
  return model;
}

// Places a board uniformly inside a mounting area.
export function fitObject(T, object, parent, position, size, rotate = false) {
  const holder = new T.Group();
  holder.add(object);
  if (rotate) holder.rotation.y = Math.PI / 2;
  const outer = new T.Group();
  outer.add(holder);
  parent.add(outer);
  parent.updateMatrixWorld(true);
  // Measure in the parent's coordinates.
  const inverse = new T.Matrix4().copy(parent.matrixWorld).invert();
  const box = new T.Box3();
  outer.updateMatrixWorld(true);
  outer.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.computeBoundingBox();
    const m = new T.Matrix4().multiplyMatrices(inverse, o.matrixWorld);
    box.union(o.geometry.boundingBox.clone().applyMatrix4(m));
  });
  const dim = box.getSize(new T.Vector3());
  const centre = box.getCenter(new T.Vector3());
  const scale = Math.min(1, size[0] / dim.x, size[1] / dim.y, size[2] / dim.z);
  outer.scale.setScalar(scale);
  outer.position.set(position[0] - centre.x * scale, position[1] - box.min.y * scale, position[2] - centre.z * scale);
  return outer;
}
// Draws the board only when it is mounted on a robot. A loose board stays hidden.
export function buildBoard({ shapes }, instance, host) {
  if (!instance.mountPoint || !host?.root) return {};
  const { add, box: B, cylinder: C } = shapes;
  for (const [x, z] of [[-3, 3.6], [3, 3.6], [-3, 7.6], [3, 7.6]]) {
    add(C(0.2, 0.2, 2.4), 0xd4af37, x, 4.8, z, host.root);
  }
  add(B(6.8, 0.25, 5.3), 0x00878f, 0, 6.1, 5.6, host.root);
  add(B(1.2, 1.0, 1.5), 0xc0c0c0, -3.0, 6.7, 6.8, host.root);
  add(B(1.0, 1.0, 1.3), 0x111111, -3.0, 6.7, 4.0, host.root);
  add(B(3.2, 0.4, 0.9), 0x111111, 0.6, 6.4, 5.4, host.root);
  add(B(4.6, 0.7, 0.3), 0x111111, 0.6, 6.55, 3.2, host.root);
  add(B(4.6, 0.7, 0.3), 0x111111, 0.6, 6.55, 8.0, host.root);
  return {};
}
