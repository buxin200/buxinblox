import { mazeWalls, camera, label } from "./build.js";

const MAP = [
  "+--+--+--+--+--+--+",
  "|        |        |",
  "+  +--+  +  +--+  +",
  "|  |     |  |     |",
  "+  +  +--+--+  +--+",
  "|  |        |     |",
  "+  +--+--+--+--+  +",
  "|                 |",
  "+--+--+--+--+--+--+",
];

export default {
  id: "maze-hard",
  name: "Maze: hard",
  version: 1,
  background: 0xbcd4ee,
  camera,
  explain: "A longer maze with more turns and a wrong way.",
  editor: {
    size: [186, 126],
    ground: 0xa098b4,
    start: { x: -75, z: 45, rotation: 90 },
    paint(c) { label(c, "START", -75, 57, 3.5); },
    objects: [...mazeWalls(MAP), { type: "finish", x: 15, z: -15 }],
  },
};