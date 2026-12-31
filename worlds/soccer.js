export default {
  id: "soccer",
  name: "Soccer field",
  version: 1,
  background: 0xaedcff,
  camera: { position: [0, 120, 110], target: [0, 0, 0], minDistance: 15, maxDistance: 500, far: 1200 },
  explain: "Push the ball across the field towards a goal.",
  editor: {
    ground: 0x4f9d45,
    markings: "soccer",
    start: { x: -30, z: 0, rotation: 90 },
    objects: [
      { type: "goal", x: -56, z: 0, rotation: 90 },
      { type: "goal", x: 56, z: 0, rotation: -90 },
      { type: "ball", x: -8, z: 0 },
    ],
  },
};
