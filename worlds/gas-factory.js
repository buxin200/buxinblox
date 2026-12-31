import { outside, camera, tiles, stripes, label } from "./build.js";

export default {
  id: "gas-factory",
  name: "Factory with gas leaks",
  version: 1,
  background: 0xdfe6ee,
  camera,
  explain: "Drive between the machines and find the pretend gas leaks.",
  editor: {
    size: [180, 120],
    ground: 0xcfd5dc,
    start: { x: -72, z: 42, rotation: 90 },
    paint(c, w, d) {
      tiles(c, w, d, 20, "#a9b3bf", "#a1abb8");
      stripes(c, -87, 26, 174, 2);
      label(c, "START", -72, 31, 4, "#1f2937");
    },
    objects: [
      ...outside(180, 120),
      { type: "tank", x: -74, z: -44 },
      { type: "tank", x: -56, z: -44 },
      { type: "machine", x: -20, z: -47 },
      { type: "machine", x: 34, z: -8, rotation: 90 },
      { type: "machine", x: -38, z: 2 },
      { type: "barrel", x: 78, z: 46 },
      { type: "barrel", x: 70, z: 49 },
      { type: "barrel", x: 79, z: 37 },
      { type: "gas-leak", x: 62, z: -36 },
      { type: "gas-leak", x: -4, z: 0 },
      { type: "gas-leak", x: 30, z: 44, off: true },
    ],
  },
};
