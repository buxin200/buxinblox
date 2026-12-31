export default {
  id: "maze",
  name: "Maze",
  version: 1,
  background: 0xdfe9f5,
  camera: { position: [0, 120, 110], target: [0, 0, 0], minDistance: 15, maxDistance: 500, far: 1200 },
  explain: "Find a path between the walls to reach the finish.",
  editor: {
    ground: 0xe6dcc3,
    start: { x: -45, z: 25, rotation: 90 },
    objects: [
      ...[-45, -15, 15].map((x) => ({ type: "wall", x, z: 10, scaleX: 30 / 24 })),
      ...[-15, 15, 45].map((x) => ({ type: "wall", x, z: -15, scaleX: 30 / 24 })),
      { type: "finish", x: -45, z: -28 },
    ],
  },
};
