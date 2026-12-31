import { component, componentBuilder } from "../component-kit.js";

export const createModel = component("Vibration motor", ({ THREE, g, add, box, lead, controls, M, black }) => {
  const steel = M(0xb8bec6, 0.8, 0.3);
  add(new THREE.CylinderGeometry(3.5, 3.5, 13, 24), steel, 0, 4.5, 0).rotation.x = Math.PI / 2;
  add(new THREE.CylinderGeometry(3.2, 3.2, 0.8, 24), black, 0, 4.5, -6.8).rotation.x = Math.PI / 2;
  box(6, 1, 10, black, 0, 0, 0);
  // The off-centre weight turns in front of the motor.
  const weight = new THREE.Group();
  weight.position.set(0, 4.5, 9);
  g.add(weight);
  const half = add(new THREE.CylinderGeometry(3.6, 3.6, 3.6, 20, 1, false, 0, Math.PI), M(0xd4a94a, 0.6, 0.4), 0, 0, 0, weight);
  half.rotation.x = Math.PI / 2;
  add(new THREE.CylinderGeometry(0.6, 0.6, 5, 10), steel, 0, 0, -1, weight).rotation.x = Math.PI / 2;
  lead("+", 0xd32f2f, [[-1.5, 4, -7], [-2, 2.5, -12], [-2.54, 1.5, -16]]);
  lead("−", 0x1e5fd0, [[1.5, 4, -7], [2, 2.5, -12], [2.54, 1.5, -16]]);
  controls.turn = (angle) => { weight.rotation.z = angle; };
});
export const build = componentBuilder(createModel);
