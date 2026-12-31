export function createShapes(T, scene) {
  const add = (geometry, color, x, y, z, parent = scene) => {
    const mesh = new T.Mesh(geometry, new T.MeshStandardMaterial({ color }));
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  return {
    add,
    box: (w, h, d) => new T.BoxGeometry(w, h, d),
    cylinder: (top, bottom, h) => new T.CylinderGeometry(top, bottom, h, 24),
    sphere: (radius, widthSegments, heightSegments) => new T.SphereGeometry(radius, widthSegments, heightSegments),
  };
}
