import { outside, camera, tiles, label } from "./build.js";

export default {
  id: "dark-room",
  name: "Dark room with lamps",
  version: 1,
  background: 0x1b2338,
  camera,
  explain: "Move the lamps and switch them on and off.",
  editor: {
    size: [150, 100],
    ground: 0x8790a5,
    outside: 0x2b3550,
    start: { x: -56, z: 30, rotation: 90 },
    // level: light that reaches the sensor with all lamps off. view: how bright the room looks.
    light: { level: 8, view: 0.35 },
    paint(c, w, d) {
      tiles(c, w, d, 25, "#8d95aa", "#838ba0");
      c.fillStyle = "#5b6b9a";
      c.fillRect(-26, -20, 52, 36);
      c.strokeStyle = "#c7cfe6";
      c.lineWidth = 1;
      c.strokeRect(-23, -17, 46, 30);
      label(c, "START", -56, 17, 4, "#27314d");
    },
    objects: [
      ...outside(150, 100),
      { type: "sofa", x: -20, z: -40 },
      { type: "cupboard", x: 20, z: -42 },
      { type: "plant", x: -66, z: -40 },
      { type: "plant", x: 66, z: 40 },
      { type: "lamp", x: 50, z: -26 },
      { type: "lamp", x: -48, z: -20, off: true },
      { type: "lamp", x: 40, z: 34, off: true },
    ],
  },
};