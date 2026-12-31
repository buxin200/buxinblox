import { component, componentBuilder } from "../component-kit.js";

export const createModel = component("Mini water pump", ({ THREE, g, add, box, cyl, lead, text, controls, M, black }) => {
  const shell = M(0xe8ecef, 0, 0.35), blue = M(0x1e6fb8);
  add(new THREE.CylinderGeometry(12, 12, 28, 28), shell, 0, 12, 0).rotation.x = Math.PI / 2;
  add(new THREE.CylinderGeometry(12.4, 12.4, 8, 28), blue, 0, 12, 14).rotation.x = Math.PI / 2;
  cyl(3.7, 14, blue, 8, 16, 14);
  box(14, 1.4, 26, blue, 0, 0, 0);
  text("PUMP", 5, 0, 24.1, -2, { color: "#14265c" });
  const wheel = new THREE.Group();
  wheel.position.set(0, 12, 18.4);
  g.add(wheel);
  for (let i = 0; i < 2; i++) add(new THREE.BoxGeometry(14, 2.4, 0.8), black, 0, 0, 0, wheel).rotation.z = i * Math.PI / 2;
  // Drops show at the outlet while the pump works.
  const water = M(0x29b6f6, 0, 0.2, { transparent: true, opacity: 0.8 });
  const drops = new THREE.Group();
  g.add(drops);
  for (let i = 0; i < 3; i++) add(new THREE.SphereGeometry(1.8 - i * 0.3, 14, 10), water, 8, 33 + i * 4.5, 14, drops);
  lead("+", 0xd32f2f, [[-4, 6, -14], [-4, 3.5, -19], [-4, 2, -23]]);
  lead("−", 0x202124, [[4, 6, -14], [4, 3.5, -19], [4, 2, -23]]);
  controls.turn = (angle) => { wheel.rotation.z = angle; };
  controls.setOn = (on) => { drops.visible = !!on; };
  controls.setOn(false);
});
export const build = componentBuilder(createModel);
