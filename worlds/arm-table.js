export default {
  id: "arm-table",
  forBase: "arm-base",
  name: "Robot arm table",
  version: 1,
  background: 0xe8f6ff,
  camera: { position: [7, 5, 8], target: [0, 2.2, 0], minDistance: 3, maxDistance: 40 },
  explain: "A clear table for moving the robot arm and opening its gripper.",

  build({ T, scene }) {
    const floor = new T.Mesh(
      new T.CircleGeometry(5, 64),
      new T.MeshStandardMaterial({ color: 0xcdeac0 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.005;
    floor.receiveShadow = true;
    scene.add(floor);

    const sun = new T.DirectionalLight(0xffffff, 0.65);
    sun.position.set(4, 8, 6);
    scene.add(sun);
  },
  editor: {
    ground: 0xcdeac0,
    markings: "grid",
    start: { x: 0, z: 0, rotation: 0 },
    stationaryStart: { x: 0, z: 0, rotation: 0 },
    objects: [],
  },
};
