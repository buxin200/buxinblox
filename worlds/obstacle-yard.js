import { outside, camera, label } from "./build.js";

export default {
  id: "obstacle-yard",
  name: "Obstacle yard",
  version: 1,
  background: 0xd9ecf7,
  camera,
  explain: "Drive between boxes, cones and trees.",
  editor: {
    size: [180, 120],
    ground: 0x86b06b,
    start: { x: -70, z: 36, rotation: 90 },
    paint(c, w, d) {
      c.fillStyle = "#7da562";
      for (let x = -w / 2; x < w / 2; x += 24) c.fillRect(x, -d / 2, 12, d);
      c.strokeStyle = "#b3a072";
      c.lineWidth = 22;
      c.lineJoin = "round";
      c.beginPath();
      c.moveTo(-88, 36); c.lineTo(-10, 36); c.lineTo(20, 0); c.lineTo(60, 0); c.lineTo(60, -58);
      c.stroke();
      label(c, "START", -70, 23, 4, "#3f6b2f");
    },
    objects: [
      ...outside(180, 120),
      { type: "box", x: -14, z: 34, scale: 1.3 },
      { type: "box", x: 32, z: 6 },
      { type: "box", x: 40, z: 6 },
      { type: "box", x: -60, z: -30, scale: 1.5 },
      { type: "cone", x: -34, z: 4, scale: 1.4 },
      { type: "cone", x: 4, z: -8, scale: 1.4 },
      { type: "cone", x: 62, z: -22, scale: 1.4 },
      { type: "tree", x: -26, z: -40 },
      { type: "tree", x: 20, z: -44 },
      { type: "tree", x: 74, z: 44 },
      { type: "barrel", x: 38, z: 42 },
      { type: "wall", x: -66, z: 4 },
    ],
  },
};