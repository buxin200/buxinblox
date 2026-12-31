import { component, componentBuilder } from "../component-kit.js";

export const createModel = component("Diode 1N4007", ({ THREE, add, leg, M, tin, black }) => {
  const roll = (r, length, material, x) => { add(new THREE.CylinderGeometry(r, r, length, 20), material, x, 5, 0).rotation.z = Math.PI / 2; };
  roll(1.35, 5.2, black, 0);
  roll(1.38, 0.8, M(0xd8dde2, 0.3, 0.4), 1.7);
  roll(0.35, 8.1, tin, 0);
  leg("Anode", -3.81, 0, 5.2);
  leg("Cathode", 3.81, 0, 5.2);
});
export const build = componentBuilder(createModel);
