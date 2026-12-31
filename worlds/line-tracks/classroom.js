export function buildClassroom(T, scene, shapes, { width, depth }) {
  const { add, box: B, cylinder: C } = shapes;
  const tw = width + 30, td = depth + 30, height = 75;

  add(B(tw, 4, td), 0xc89b6d, 0, -2.2, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    add(B(5, height, 5), 0x6d7680, sx * (tw / 2 - 6), -4 - height / 2, sz * (td / 2 - 6));
  }
  add(B(900, 1, 900), 0xb9c3cf, 0, -height - 4.5, 0);
  add(B(900, 300, 2), 0xeef3f8, 0, 70, -220);
  add(B(160, 80, 1), 0xffffff, 0, 70, -218);
  add(B(166, 86, 0.5), 0x8a94a8, 0, 70, -218.8);

  // A parts tray and a few spare blocks on the table edge.
  add(B(12, 4, 18), 0x0a73e8, -width / 2 - 8, 2, -depth / 2 + 12);
  add(B(5, 3, 5), 0xffc41f, width / 2 + 8, 1.5, depth / 2 - 10);
  add(C(2.5, 2.5, 3), 0x15803d, width / 2 + 8, 1.5, depth / 2 - 18);

  const canvas = document.createElement("canvas");
  const texture = new T.CanvasTexture(canvas);
  texture.anisotropy = 4;
  const mat = new T.Mesh(new T.PlaneGeometry(width, depth), new T.MeshStandardMaterial({ map: texture, roughness: 0.9 }));
  mat.rotation.x = -Math.PI / 2;
  mat.position.y = 0;
  scene.add(mat);
  mat.material.polygonOffset = true;
  mat.material.polygonOffsetFactor = -2;
  mat.material.polygonOffsetUnits = -4;
  add(B(width + 1, 0.2, depth + 1), 0x9fb3cc, 0, -0.15, 0);

  return {
    drawTrack(track) {
      canvas.width = track.cols;
      canvas.height = track.rows;
      const ctx = canvas.getContext("2d");
      const img = ctx.createImageData(track.cols, track.rows);
      for (let i = 0; i < track.cells.length; i++) {
        const v = track.cells[i] ? 20 : 246;
        img.data.set([v, v, v, 255], i * 4);
      }
      ctx.putImageData(img, 0, 0);
      texture.needsUpdate = true;
    },
  };
}
