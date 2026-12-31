// Joins the still pieces of a model that share a material, so each material is drawn once.
// Pieces in `keep`, hidden pieces and pieces tagged for clicking stay separate, because they move or change on their own.
export function mergeStill(T, root, keep = []) {
  const stay = new Set(keep);
  const made = [];
  const queue = [root];

  const canMerge = (o) => o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !o.children.length &&
    !Array.isArray(o.material) && !o.material.transparent && !Object.hasOwn(o, "raycast") &&
    o.geometry.attributes.position && o.geometry.attributes.normal && !Object.keys(o.geometry.morphAttributes).length;

  while (queue.length) {
    const top = queue.shift();
    const buckets = new Map();
    const emptied = [];
    const walk = (parent, matrix) => {
      for (const o of parent.children) {
        if (stay.has(o) || !o.visible || o.userData.mount) { queue.push(o); continue; }
        o.updateMatrix();
        const local = new T.Matrix4().multiplyMatrices(matrix, o.matrix);
        if (canMerge(o)) {
          const key = `${o.material.uuid}:${o.renderOrder}`;
          if (!buckets.has(key)) buckets.set(key, []);
          buckets.get(key).push({ o, local });
        } else {
          walk(o, local);
          if (o.type === "Group") emptied.push(o);
        }
      }
    };
    walk(top, new T.Matrix4());

    for (const list of buckets.values()) {
      if (list.length < 2) continue;
      const first = list[0].o;
      const mesh = new T.Mesh(joinGeometry(T, list, !!first.material.map), first.material);
      mesh.renderOrder = first.renderOrder;
      mesh.castShadow = first.castShadow;
      mesh.receiveShadow = first.receiveShadow;
      // The size of each original piece, for code that measures around a model.
      mesh.userData.boxes = list.map(({ o, local }) => {
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        return o.geometry.boundingBox.clone().applyMatrix4(local);
      });
      for (const { o } of list) o.parent.remove(o);
      top.add(mesh);
      made.push(mesh.geometry);
    }
    // Inner groups were added first, so work from the inside out.
    for (const g of emptied) {
      if (!g.children.length && !Object.keys(g.userData).length) g.parent.remove(g);
    }
  }
  return made;
}

function joinGeometry(T, list, withUv) {
  let vertices = 0, indices = 0;
  for (const { o } of list) {
    const g = o.geometry;
    vertices += g.attributes.position.count;
    indices += g.index ? g.index.count : g.attributes.position.count;
  }
  const position = new Float32Array(vertices * 3), normal = new Float32Array(vertices * 3);
  const uv = withUv ? new Float32Array(vertices * 2) : null;
  const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  const p = new T.Vector3(), turn = new T.Matrix3();
  let v = 0, i = 0;
  for (const { o, local } of list) {
    const g = o.geometry, pos = g.attributes.position, nor = g.attributes.normal, tex = g.attributes.uv;
    turn.getNormalMatrix(local);
    for (let k = 0; k < pos.count; k++) {
      p.fromBufferAttribute(pos, k).applyMatrix4(local).toArray(position, (v + k) * 3);
      p.fromBufferAttribute(nor, k).applyMatrix3(turn).normalize().toArray(normal, (v + k) * 3);
      if (uv && tex) { uv[(v + k) * 2] = tex.getX(k); uv[(v + k) * 2 + 1] = tex.getY(k); }
    }
    const count = g.index ? g.index.count : pos.count;
    const at = (k) => v + (g.index ? g.index.getX(k) : k);
    const mirrored = local.determinant() < 0;
    for (let k = 0; k < count; k += 3) {
      index[i++] = at(k);
      index[i++] = at(mirrored ? k + 2 : k + 1);
      index[i++] = at(mirrored ? k + 1 : k + 2);
    }
    v += pos.count;
  }
  const out = new T.BufferGeometry();
  out.setAttribute("position", new T.BufferAttribute(position, 3));
  out.setAttribute("normal", new T.BufferAttribute(normal, 3));
  if (uv) out.setAttribute("uv", new T.BufferAttribute(uv, 2));
  out.setIndex(new T.BufferAttribute(index, 1));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}
