export default {
  id: "road",
  name: "Road",
  version: 1,
  background: 0xaedcff,
  camera: { position: [5, 6, 13], target: [0, 3.6, 0] },
  explain: "A street with grass, a road, buildings and trees.",

  build({ shapes }) {
    const { add, box: B, cylinder: C, sphere } = shapes;
    add(B(60, 0.2, 60), 0x5aa63c, 0, -0.2, 0);
    add(B(60, 0.05, 8), 0x4b5058, 0, -0.07, -6);
    for (let x = -28; x < 30; x += 4) add(B(2, 0.02, 0.2), 0xffffff, x, -0.03, -6);
    for (let i = 0; i < 14; i++) {
      const h = 3 + (i * 7) % 6;
      add(B(2.4, h, 2), [0xb8c7da, 0x8fa9c9, 0xd5dde8][i % 3], -22 + i * 3.4, h / 2, -18);
    }
    for (const x of [-9, -5, 6, 10]) {
      add(C(0.2, 0.25, 1.6), 0x7a5230, x, 0.8, -1.5);
      add(sphere(1.2, 16, 12), 0x2f7d32, x, 2.4, -1.5);
    }
  },
  editor: {
    ground: 0x5aa63c,
    markings: "road",
    start: { x: -45, z: 0, rotation: 90 },
    stationaryStart: { x: -45, z: 18, rotation: 0 },
    objects: [
      { type: "tree", x: -35, z: -25 },
      { type: "tree", x: 0, z: -27 },
      { type: "tree", x: 30, z: 25 },
      { type: "building", x: 40, z: -27 },
      { type: "building", x: -18, z: -29 },
      { type: "cone", x: 15, z: 8 },
      { type: "finish", x: 46, z: 0 },
    ],
  },
};
