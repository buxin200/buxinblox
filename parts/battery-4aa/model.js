import { component, componentBuilder } from "../component-kit.js";

export const createModel = component("4×AA battery holder", ({ add, box, lead, text, M, black, tin, THREE }) => {
  box(64, 2, 62, black, 0, 0, 0);
  for (const z of [-30, 30]) box(64, 11, 2, black, 0, 2, z);
  for (const x of [-31, 31]) box(2, 11, 58, black, x, 2, 0);
  const steel = M(0xc8ccd1, 0.7, 0.35), wrap = M(0xc87f2d, 0.1, 0.4);
  for (let i = 0; i < 4; i++) {
    const z = -21.75 + i * 14.5, side = i % 2 ? 1 : -1;
    const roll = (r, length, material, x) => { add(new THREE.CylinderGeometry(r, r, length, 24), material, x, 9.2, z).rotation.z = Math.PI / 2; };
    roll(7, 33, wrap, side * -8);
    roll(7, 16.5, steel, side * 16.75);
    roll(2.6, 1.5, tin, side * 25.7);
    text("AA 1.5 V", 3, side * -8, 16.3, z);
    text("+", 6, side * 17, 16.3, z, { color: "#b91c1c" });
  }
  lead("+", 0xd32f2f, [[32, 5, -9], [36, 4, -9], [40, 2, -10]]);
  lead("−", 0x202124, [[32, 5, 9], [36, 4, 9], [40, 2, 10]]);
});
export const build = componentBuilder(createModel);
