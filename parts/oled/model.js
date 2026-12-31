import { component, componentBuilder } from "../component-kit.js";

export const createModel = component("OLED display 0.96\"", ({ box, cyl, pin, text, controls, M, black, gold }) => {
  // The display faces up and its header points to the back.
  const board = M(0x0d47a1), glass = M(0x050608, 0.2, 0.15);
  box(27, 1.4, 27, board, 0, 4, 0);
  box(26.5, 1.4, 16, glass, 0, 5.4, 2);
  const lit = M(0x0a1020);
  box(22, 0.1, 11, lit, 0, 6.8, 1.2);
  for (const x of [-11.5, 11.5]) for (const z of [-11.5, 11.5]) cyl(1.5, 0.1, gold, x, 5.4, z);
  ["GND", "VCC", "SCL", "SDA"].forEach((name, i) => {
    const x = (i - 1.5) * 2.54;
    box(2.5, 2.5, 2.5, black, x, 1.5, -12);
    box(0.64, 0.64, 8, gold, x, 2.4, -16.5);
    pin(name, x, 2.7, -20.5);
    text(name, 1.1, x, 5.45, -9.6);
  });
  // The lab shows power on this display. It has no picture data.
  controls.setPower = (on) => { lit.color.set(on ? 0x17386b : 0x0a1020); lit.emissive.set(on ? 0x2f7fe0 : 0); };
  controls.setPower(false);
});
export const build = componentBuilder(createModel);
