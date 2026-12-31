import { component, componentBuilder } from "../component-kit.js";

export const createModel = component("DC fan", ({ THREE, g, add, box, cyl, lead, controls, M, black }) => {
  // The 40 mm frame lies flat, so the blades are easy to see from above.
  for (const s of [-1, 1]) {
    box(40, 10, 1.6, black, 0, 0, s * 19.2);
    box(1.6, 10, 37, black, s * 19.2, 0, 0);
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) box(6, 10, 6, black, x * 16, 0, z * 16);
  box(38, 1, 2.4, black, 0, 0, 0);
  box(2.4, 1, 38, black, 0, 0, 0);
  const rotor = new THREE.Group();
  g.add(rotor);
  const blade = M(0x475569);
  cyl(7, 7, blade, 0, 2, 0, rotor);
  cyl(4, 0.2, M(0xffc41f), 0, 9, 0, rotor);
  for (let i = 0; i < 7; i++) {
    const arm = new THREE.Group();
    arm.rotation.y = i * Math.PI * 2 / 7;
    rotor.add(arm);
    box(11, 0.9, 7, i ? blade : M(0xffc41f), 12, 5, 0, arm).rotation.x = 0.5;
  }
  lead("+", 0xd32f2f, [[-4, 3, -19], [-4, 2.5, -24], [-4, 2, -28]]);
  lead("−", 0x202124, [[4, 3, -19], [4, 2.5, -24], [4, 2, -28]]);
  controls.turn = (angle) => { rotor.rotation.y = angle; };
});
export const build = componentBuilder(createModel);
