import { createModel } from "./arm-model.js";

const partMounts = {
  "arm-turntable": "turntable",
  "arm-upper": "shoulder",
  "arm-forearm": "elbow",
  "arm-wrist": "wrist",
  "arm-gripper": "gripper",
  "arm-power-light": "power-light",
};

export function addPowerSupply(T, parent, position = [-2.5, 0, -0.5]) {
  const g = new T.Group();
  g.position.set(...position);
  const material = (color, metalness = 0) => new T.MeshStandardMaterial({ color, roughness: 0.5, metalness });
  const add = (geometry, mat, x, y, z) => {
    const mesh = new T.Mesh(geometry, mat);
    mesh.position.set(x, y, z);
    g.add(mesh);
    return mesh;
  };
  add(new T.BoxGeometry(1.1, 0.65, 1.5), material(0x26364f), 0, 0.325, 0);
  add(new T.BoxGeometry(0.8, 0.02, 0.9), material(0xf4f1e6), 0, 0.66, 0.1);
  add(new T.CylinderGeometry(0.1, 0.1, 0.15, 16), material(0xc92a2a), -0.25, 0.72, -0.55);
  add(new T.CylinderGeometry(0.1, 0.1, 0.15, 16), material(0x151619), 0.25, 0.72, -0.55);
  const canvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (canvas) {
    canvas.width = 256;
    canvas.height = 256;
    const c = canvas.getContext("2d");
    c.fillStyle = "#f4f1e6";
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = "#14265c";
    c.textAlign = "center";
    c.font = "bold 48px sans-serif";
    c.fillText("5–6 V", 128, 110);
    c.fillText("5 A+", 128, 175);
    const label = add(new T.PlaneGeometry(0.8, 0.8), new T.MeshStandardMaterial({ map: new T.CanvasTexture(canvas) }), 0, 0.675, 0.1);
    label.rotation.x = -Math.PI / 2;
  }
  parent.add(g);
  return g;
}

// Standalone preview for the parts library.
export async function buildArmPart(ctx, instance, id) {
  const T = ctx.T;
  if (id === "servo-power") {
    addPowerSupply(T, ctx.scene, [0, 0, 0]);
    return {};
  }
  const model = createModel(T);
  const { replaceArmBoard } = await import("../board-shape.js");
  await replaceArmBoard(T, model, "board-uno");
  if (id !== "arm-base") {
    const mount = partMounts[id];
    const all = ["board", "turntable", "shoulder", "elbow", "wrist", "gripper", "power-light"];
    model.setComponents(all);
    const target = model.components[mount];
    // Show only this component, keeping its parent transforms.
    const keep = new Set();
    target.traverse((o) => keep.add(o));
    model.object.traverse((o) => {
      if (o.isMesh && !keep.has(o)) o.visible = false;
    });
    if (mount === "turntable") model.components.baseDrive.traverse((o) => { if (o.isMesh) o.visible = true; });
    const nested = { turntable: ["shoulder"], shoulder: ["elbow"], elbow: ["wrist"], wrist: ["gripper"] };
    for (const child of nested[mount] || []) model.components[child].visible = false;
    const ownServo = { shoulder: "shoulderServo", elbow: "elbowServo", wrist: "wristServo" }[mount];
    if (ownServo) model.components[ownServo].traverse((o) => { if (o.isMesh) o.visible = true; });
  }
  ctx.scene.add(model.object);
  return { arm: model };
}
