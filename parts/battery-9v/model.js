import { component, componentBuilder } from "../component-kit.js";

export const createModel = component("9 V battery", ({ box, cyl, lead, text, M, black, tin, THREE, add }) => {
  const copper = M(0xc87f2d, 0.1, 0.4);
  box(26.5, 17.5, 31, black, 0, 0, 9);
  box(26.5, 17.5, 15, copper, 0, 0, -14);
  text("9 V", 9, 0, 17.6, 9);
  for (const x of [-6.35, 6.35]) {
    const stud = add(new THREE.CylinderGeometry(3, 3, 2, 20), tin, x, 8.75, -22.5);
    stud.rotation.x = Math.PI / 2;
  }
  box(24, 13, 3, black, 0, 2.2, -25);
  lead("+", 0xd32f2f, [[-6, 8, -26.5], [-5, 5, -30], [-2.54, 2, -34]]);
  lead("−", 0x202124, [[6, 8, -26.5], [5, 5, -30], [2.54, 2, -34]]);
});
export const build = componentBuilder(createModel);
