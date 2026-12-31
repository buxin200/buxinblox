import { outside, roomWall, camera, tiles, label } from "./build.js";

export default {
  id: "night-museum",
  name: "Night museum",
  version: 1,
  background: 0x141b2e,
  camera,
  explain: "Someone is walking around the museum at night.",
  editor: {
    size: [180, 120],
    ground: 0x9aa3b8,
    outside: 0x222c46,
    start: { x: -66, z: 34, rotation: 90 },
    light: { level: 10, view: 0.42 },
    paint(c, w, d) {
      tiles(c, w, d, 20, "#a3abbe", "#8f98ae");
      c.fillStyle = "#8a2f3b";
      c.fillRect(-88, 24, 176, 20);
      c.fillStyle = "#d8b45a";
      c.fillRect(-88, 24, 176, 1);
      c.fillRect(-88, 43, 176, 1);
      label(c, "MUSEUM", 0, 34, 7, "#f3dca0");
    },
    objects: [
      ...outside(180, 120),
      ...roomWall(-30, -58, -30, -26),
      ...roomWall(34, -58, 34, -26),
      { type: "display-case", x: -62, z: -34 },
      { type: "display-case", x: 2, z: -44 },
      { type: "display-case", x: 64, z: -34 },
      { type: "statue", x: -78, z: 2 },
      { type: "statue", x: 78, z: 2 },
      { type: "statue", x: 2, z: 53, scale: 0.9 },
      { type: "person", x: -26, z: -8, rotation: 90 },
    ],
  },
};