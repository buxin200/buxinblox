import { outside, roomWall, camera, tiles, label } from "./build.js";

export default {
  id: "training-house",
  name: "Fire training house",
  version: 1,
  background: 0xc9d6e4,
  camera,
  explain: "Search the rooms for pretend flames.",
  editor: {
    size: [180, 120],
    ground: 0xd8d2c6,
    start: { x: -72, z: 40, rotation: 90 },
    paint(c, w, d) {
      tiles(c, w, d, 15, "#aca697", "#a39c8c");
      c.fillStyle = "#8ea0b4";
      c.fillRect(20, -58, 68, 56);
      c.fillStyle = "#a59472";
      c.fillRect(-88, -58, 76, 56);
      label(c, "START", -72, 26, 4);
      label(c, "KITCHEN", 54, -12, 5);
      label(c, "LIVING ROOM", -48, -10, 5);
      label(c, "HALL", 0, 46, 5);
    },
    objects: [
      ...outside(180, 120),
      ...roomWall(-88, -1, -62, -1),
      ...roomWall(-26, -1, 34, -1),
      ...roomWall(70, -1, 88, -1),
      ...roomWall(4, -58, 4, -1),
      { type: "sofa", x: -56, z: -50 },
      { type: "cupboard", x: -82, z: -26, rotation: 90 },
      { type: "kitchen-unit", x: 46, z: -52 },
      { type: "plant", x: 80, z: 50 },
      { type: "box", x: 24, z: 48 },
      { type: "flame", x: 60, z: 34 },
      { type: "flame", x: -18, z: -42 },
      { type: "flame", x: 74, z: -44, off: true },
    ],
  },
};