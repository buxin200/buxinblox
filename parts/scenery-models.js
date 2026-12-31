// Movable structures used by the guided projects. Units are centimetres.
function kit(T) {
  const materials = new Map();
  const material = (color, extra = {}) => {
    const key = color + JSON.stringify(extra);
    if (!materials.has(key)) materials.set(key, new T.MeshStandardMaterial({ color, roughness: 0.65, ...extra }));
    return materials.get(key);
  };
  const add = (parent, geometry, color, x, y, z, extra = {}) => {
    const m = new T.Mesh(geometry, material(color, extra));
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const box = (parent, w, h, d, color, x, y, z, extra) => add(parent, new T.BoxGeometry(w, h, d), color, x, y, z, extra);
  return { add, box };
}

export function createDoorModel(T) {
  const { add, box } = kit(T);
  const object = new T.Group();
  object.name = "Door";
  const width = 14, height = 24;
  box(object, 1.4, height + 1.4, 2, 0xf2eee5, -width / 2 - 0.7, (height + 1.4) / 2, 0);
  box(object, 1.4, height + 1.4, 2, 0xf2eee5, width / 2 + 0.7, (height + 1.4) / 2, 0);
  box(object, width + 2.8, 1.4, 2, 0xf2eee5, 0, height + 0.7, 0);
  box(object, width + 2, 0.3, 3, 0x77736c, 0, 0.15, 0);

  const hinge = new T.Group();
  hinge.position.set(-width / 2, 0.3, 0);
  object.add(hinge);
  box(hinge, width, height - 0.3, 1, 0x8b5a36, width / 2, (height - 0.3) / 2, 0);
  for (const y of [6, 16.5]) {
    box(hinge, width - 4, 7.5, 1.15, 0x9d6940, width / 2, y, 0);
    box(hinge, width - 5.2, 6.3, 1.25, 0x8f5d38, width / 2, y, 0);
  }
  for (const z of [-0.9, 0.9]) {
    add(hinge, new T.SphereGeometry(0.65, 16, 12), 0xd4af55, width - 1.8, 11.5, z, { metalness: 0.7, roughness: 0.3 });
  }
  for (const y of [4, 19]) {
    add(hinge, new T.CylinderGeometry(0.35, 0.35, 2.5, 12), 0x555555, 0, y, 0.55, { metalness: 0.6 });
  }
  return {
    object, hinge,
    setOpen(f) { hinge.rotation.y = -Math.max(0, Math.min(1, f)) * Math.PI / 2; },
  };
}

export function createWindowModel(T) {
  const { box } = kit(T);
  const object = new T.Group();
  object.name = "Window";
  const width = 18, height = 15;
  box(object, 1.2, height + 2.4, 1.8, 0xf4f1e8, -width / 2 - 0.6, height / 2, 0);
  box(object, 1.2, height + 2.4, 1.8, 0xf4f1e8, width / 2 + 0.6, height / 2, 0);
  box(object, width + 2.4, 1.2, 1.8, 0xf4f1e8, 0, height + 0.6, 0);
  box(object, width + 5, 1.2, 4, 0xe5dfd2, 0, -0.6, 0.8);

  const hinge = new T.Group();
  hinge.position.set(0, height, 0);
  object.add(hinge);
  box(hinge, width, 0.8, 0.9, 0x3f6f8f, 0, -0.4, 0);
  box(hinge, width, 0.8, 0.9, 0x3f6f8f, 0, -height + 0.4, 0);
  for (const x of [-width / 2 + 0.4, 0, width / 2 - 0.4])
    box(hinge, 0.8, height, 0.9, 0x3f6f8f, x, -height / 2, 0);
  box(hinge, width - 0.8, 0.7, 0.9, 0x3f6f8f, 0, -height / 2, 0);
  box(hinge, width - 1, height - 1, 0.2, 0xa9d8ef, 0, -height / 2, 0,
    { transparent: true, opacity: 0.35, roughness: 0.1, depthWrite: false });
  return {
    object, hinge,
    setOpen(f) { hinge.rotation.x = -Math.max(0, Math.min(1, f)) * Math.PI / 4; },
  };
}

export function createPlantModel(T) {
  const { add } = kit(T);
  const object = new T.Group();
  object.name = "Potted plant";
  add(object, new T.CylinderGeometry(6, 4.2, 8, 32), 0xb8663f, 0, 4, 0);
  add(object, new T.CylinderGeometry(6.6, 6.3, 1.6, 32), 0xc9784e, 0, 8, 0);
  const soilMaterial = new T.MeshStandardMaterial({ color: 0x6b4a30, roughness: 1 });
  const soil = new T.Mesh(new T.CylinderGeometry(5.9, 5.9, 0.4, 32), soilMaterial);
  soil.position.y = 8.85;
  object.add(soil);

  const plant = new T.Group();
  plant.position.y = 8.7;
  object.add(plant);
  add(plant, new T.CylinderGeometry(0.3, 0.55, 13, 12), 0x3f7d35, 0, 6.5, 0);
  const leaves = [];
  for (let i = 0; i < 10; i++) {
    const pivot = new T.Group();
    pivot.position.y = 2.5 + i * 1.05;
    pivot.rotation.y = i * 2.4;
    plant.add(pivot);
    const leaf = add(pivot, new T.SphereGeometry(1, 16, 10), i % 2 ? 0x3f9142 : 0x55a64b, 2.8, 0, 0);
    leaf.scale.set(3.2 - i * 0.1, 0.25, 1.35 - i * 0.04);
    leaves.push(pivot);
  }
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    add(plant, new T.SphereGeometry(1, 12, 8), 0xe9788f, Math.cos(a) * 1.3, 13.4, Math.sin(a) * 1.3).scale.set(1, 0.4, 1);
  }
  add(plant, new T.SphereGeometry(0.8, 12, 8), 0xf4cc45, 0, 13.7, 0);
  return {
    object, plant,
    setMoisture(v) {
      const f = Math.max(0, Math.min(1, v / 100));
      soilMaterial.color.set(0x8a6544).lerp(new T.Color(0x3d291b), f);
      leaves.forEach((leaf, i) => { leaf.rotation.z = f < 0.3 ? -0.45 : 0.25 + (i % 3) * 0.12; });
    },
  };
}
