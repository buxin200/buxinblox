import { component, componentBuilder } from "../component-kit.js";

export const createModel = component("Capacitor 100 µF", ({ cyl, leg, box, text, M, tin }) => {
  const sleeve = M(0x23408e, 0.1, 0.35);
  leg("+", -1.27, 0, 6);
  leg("−", 1.27, 0, 6, 1);
  cyl(3.1, 11, sleeve, 0, 6, 0);
  cyl(2.6, 0.2, tin, 0, 17, 0);
  box(0.5, 10, 2.2, M(0xd8dde6), 2.9, 6.5, 0);
  text("100 µF", 1.4, 0, 12, 3.2, { front: true });
});
export const build = componentBuilder(createModel);
