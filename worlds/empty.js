export default {
  id: "empty",
  name: "Empty",
  version: 1,
  background: 0xdfe9f5,
  camera: { position: [0, 120, 110], target: [0, 0, 0], minDistance: 15, maxDistance: 500, far: 1200 },
  explain: "A clear floor where you can place your own objects and draw lines.",
  editor: {
    ground: 0xe3eaf4,
    markings: "grid",
    start: { x: -40, z: 0, rotation: 90 },
    objects: [],
  },
};
