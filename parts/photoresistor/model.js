import { component, componentBuilder } from "../component-kit.js";

export const createModel = component("Light sensor (LDR)", ({ cyl, box, leg, M }) => {
  leg("Leg 1", -1.27, 0, 7);
  leg("Leg 2", 1.27, 0, 7);
  cyl(2.6, 1.8, M(0xe6b980), 0, 7, 0);
  cyl(2.3, 0.1, M(0xf3ddb8), 0, 8.8, 0);
  const track = M(0xb5432a);
  for (let i = 0; i < 5; i++) box(2.9, 0.1, 0.3, track, i % 2 ? 0.35 : -0.35, 8.9, -1.4 + i * 0.7);
});
export const build = componentBuilder(createModel);
