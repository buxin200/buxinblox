import { outside, camera, label } from "./build.js";

export default {
  id: "mini-city",
  name: "Mini city",
  version: 1,
  background: 0xcfe6f7,
  camera,
  explain: "Streets with buildings and traffic signs.",
  editor: {
    size: [180, 120],
    ground: 0x8cb074,
    start: { x: -74, z: 44, rotation: 90 },
    paint(c, w, d) {
      const roads = [[-88, 31, 176, 26], [-88, -57, 176, 26], [-88, -57, 28, 114], [60, -57, 28, 114], [-14, -57, 28, 114]];
      c.fillStyle = "#b4b8be";
      for (const [x, z, a, b] of roads) c.fillRect(x - 2, z - 2, a + 4, b + 4);
      c.fillStyle = "#565d68";
      for (const r of roads) c.fillRect(...r);
      c.fillStyle = "#ffffff";
      for (const z of [44, -44]) for (let x = -56; x < 58; x += 10) if (Math.abs(x + 2) > 16) c.fillRect(x, z - 0.4, 5, 0.8);
      for (const x of [-74, 0, 74]) for (let z = -26; z < 26; z += 10) c.fillRect(x - 0.4, z, 0.8, 5);
      for (let i = 0; i < 5; i++) c.fillRect(-19, 33 + i * 4.8, 3.6, 2.6);
      label(c, "START", -74, 53, 3.5, "#ffffff");
      c.fillStyle = "#3b6fb5";
      c.fillRect(38, 4, 18, 20);
      label(c, "P", 47, 14, 11, "#ffffff");
    },
    objects: [
      ...outside(180, 120),
      { type: "building", x: -46, z: 12 },
      { type: "building", x: -28, z: 14, scale: 0.9 },
      { type: "building", x: -46, z: -14, scale: 0.9 },
      { type: "building", x: -28, z: -14 },
      { type: "building", x: 26, z: -14 },
      { type: "building", x: 44, z: -14, scale: 0.9 },
      { type: "tree", x: 26, z: 8 },
      { type: "tree", x: 28, z: 20, scale: 0.8 },
      { type: "stop-sign", x: -18, z: 27, rotation: 270 },
      { type: "left-sign", x: 57, z: 27, rotation: 270 },
      { type: "park-sign", x: 34, z: 26, rotation: 270 },
      { type: "right-sign", x: 18, z: -27, rotation: 90 },
      { type: "stop-sign", x: -57, z: -27, rotation: 90 },
    ],
  },
};