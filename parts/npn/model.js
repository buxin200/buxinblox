import { component, componentBuilder } from "../component-kit.js";

export const createModel = component("NPN transistor 2N2222", ({ THREE, add, leg, box, text, M }) => {
  const body = M(0x1f2937);
  ["Emitter", "Base", "Collector"].forEach((name, i) => leg(name, (i - 1) * 2.54, 0, 6));
  // A rounded back and a flat front, as on a TO-92 case.
  add(new THREE.CylinderGeometry(3.6, 3.6, 5, 24, 1, false, Math.PI / 2, Math.PI), body, 0, 8.5, 0.6);
  box(7.2, 5, 0.3, body, 0, 6, 0.6);
  text("2N2222", 1.3, 0, 8.6, 0.85, { front: true });
});
export const build = componentBuilder(createModel);
