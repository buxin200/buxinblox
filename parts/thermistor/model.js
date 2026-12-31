import { component, componentBuilder } from "../component-kit.js";

export const createModel = component("Thermistor", ({ THREE, add, leg, M }) => {
  leg("Leg 1", -1.27, 0, 7);
  leg("Leg 2", 1.27, 0, 7);
  const bead = add(new THREE.SphereGeometry(2.3, 20, 14), M(0x2f6b3a, 0, 0.35), 0, 8.6, 0);
  bead.scale.z = 0.6;
});
export const build = componentBuilder(createModel);
