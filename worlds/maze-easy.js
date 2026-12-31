import { mazeWalls, camera, label } from "./build.js";

const MAP = [
  "+--+--+--+--+--+",
  "|           |  |",
  "+  +  +--+--+  +",
  "|              |",
  "+--+--+  +--+  +",
  "|        |     |",
  "+--+--+--+--+--+",
];

export default {
  id: "maze-easy",
  name: "Maze: easy",
  version: 1,
  background: 0xbcd4ee,
  camera,
  explain: "Follow the right wall to reach the green finish zone.",
  editor: {
    size: [156, 96],
    ground: 0xaaa28c,
    start: { x: -60, z: 30, rotation: 90 },
    paint(c) { label(c, "START", -60, 42, 3.5); },
    objects: [...mazeWalls(MAP), { type: "finish", x: 60, z: -32 }],
  },
};