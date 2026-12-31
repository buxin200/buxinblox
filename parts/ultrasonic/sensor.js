// HC-SR04 simulation and Arduino code. Distances are in centimetres.
export const spec = { minCm: 2, maxCm: 400, halfAngleDeg: 7.5, maxIncidenceDeg: 45 };

export function measure(T, origin, targets, unitsToCm = 1) {
  origin.updateWorldMatrix(true, false);
  const o = new T.Vector3().setFromMatrixPosition(origin.matrixWorld);
  const q = origin.getWorldQuaternion(new T.Quaternion());
  const ray = new T.Raycaster(o, new T.Vector3(0, 0, 1), 0, spec.maxCm / unitsToCm);
  let best = Infinity;
  const cosMax = Math.cos(spec.maxIncidenceDeg * Math.PI / 180);
  for (const [deg, n] of [[0, 1], [2.5, 8], [5, 12], [7.5, 16]]) {
    const a = deg * Math.PI / 180;
    for (let i = 0; i < n; i++) {
      const t = i / n * Math.PI * 2;
      ray.ray.direction.set(Math.sin(a) * Math.cos(t), Math.sin(a) * Math.sin(t), Math.cos(a)).applyQuaternion(q);
      const hit = ray.intersectObjects(targets, false)[0];
      if (!hit || !hit.face) continue;
      const normal = hit.face.normal.clone().applyNormalMatrix(new T.Matrix3().getNormalMatrix(hit.object.matrixWorld));
      if (Math.abs(normal.dot(ray.ray.direction)) < cosMax) continue;
      best = Math.min(best, hit.distance);
    }
  }
  const cm = best * unitsToCm;
  return cm >= spec.minCm && cm <= spec.maxCm ? cm : -1;
}

// Range display in world coordinates, so robot scaling does not change its length.
export function createRangeView(T, scene) {
  const R = 30, r = R * Math.tan(spec.halfAngleDeg * Math.PI / 180), v = [];
  const ring = (t) => [Math.cos(t) * r, Math.sin(t) * r, R];
  for (let i = 0; i < 32; i++) {
    const a = i / 32 * Math.PI * 2;
    v.push(...ring(a), ...ring((i + 1) / 32 * Math.PI * 2));
    if (i % 4 === 0) v.push(0, 0, 0, ...ring(a));
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(v, 3));
  const m = new T.LineBasicMaterial({ color: 0x0d9488, transparent: true, opacity: 0.65 });
  const bg = new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3(0, 0, 1)]);
  const bm = new T.LineBasicMaterial({ color: 0xf59e0b });
  const object = new T.Group();
  object.name = "UltrasonicRange";
  const beam = new T.Line(bg, bm);
  object.add(new T.LineSegments(g, m), beam);
  object.visible = false;
  scene.add(object);
  return {
    object,
    update(origin, cm, unitsToCm = 1) {
      if (!object.visible || !origin) return;
      origin.updateWorldMatrix(true, false);
      origin.getWorldPosition(object.position);
      origin.getWorldQuaternion(object.quaternion);
      object.scale.setScalar(1 / unitsToCm);
      beam.visible = cm >= 0;
      beam.scale.z = cm > 0 ? cm : 1;
    },
  };
}

export function distanceFunction(name, trig, echo, legacy = false) {
  return `float ${name}() {
  digitalWrite(${trig}, LOW);
  delayMicroseconds(2);
  digitalWrite(${trig}, HIGH);
  delayMicroseconds(10);
  digitalWrite(${trig}, LOW);
  unsigned long time = pulseIn(${echo}, HIGH, 30000UL);
${legacy ? `  if (time == 0) return 200;
  return time * 0.0343 / 2;` : `  if (time == 0) return -1;
  float cm = time * 0.0343 / 2.0;
  return (cm >= 2 && cm <= 400) ? cm : -1;`}
}

`;
}

export function closerFunction(name, distanceName) {
  return `bool ${name}(float limitCm) {
  float cm = ${distanceName}();
  return cm >= 0 && cm < limitCm;
}

`;
}
