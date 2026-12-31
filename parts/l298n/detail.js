// L298N motor driver with its real connections. The ENA and ENB jumpers are fitted, so both motor channels are on.
import { component } from "../component-kit.js";

export const createModel = component("L298N motor driver", ({ box, cyl, pin, text, M, black, gold, tin }) => {
  const board = M(0xc62828), blue = M(0x1e88e5), dark = M(0x0b1a30);
  box(43, 2.5, 43, board, 0, 0, 0);
  box(24, 22, 6, black, 0, 2.5, -9);
  for (let i = 0; i < 6; i++) box(1.4, 22, 3, black, -11.3 + i * 4.5, 2.5, -13);
  box(18, 14, 4, black, 0, 2.5, -4);
  text("L298N", 3.2, 0, 10, -1.9, { front: true });
  for (const x of [-7, 7]) cyl(3.6, 8, tin, x, 2.5, 5);

  const screw = (name, x, z, side) => {
    cyl(1.8, 0.2, tin, x, 11.5, z);
    box(side ? 0.3 : 3, 3, side ? 3 : 0.3, dark, x + side * 4.1, 4, z + (side ? 0 : 4.1));
    pin(name, x + side * 4.4, 5.5, z + (side ? 0 : 4.4));
  };
  box(8, 9, 11, blue, -17, 2.5, 3);
  screw("OUT1", -17, 0.5, -1);
  screw("OUT2", -17, 5.5, -1);
  box(8, 9, 11, blue, 17, 2.5, 3);
  screw("OUT3", 17, 5.5, 1);
  screw("OUT4", 17, 0.5, 1);
  box(16, 9, 8, blue, -10, 2.5, 17);
  ["12V", "GND", "5V"].forEach((name, i) => {
    const x = -15 + i * 5;
    screw(name, x, 17, 0);
    text(name, 1.6, x, 2.6, 11.6);
  });
  ["ENA", "IN1", "IN2", "IN3", "IN4", "ENB"].forEach((name, i) => {
    const x = 5 + i * 2.54, jumper = name.startsWith("EN");
    box(2.5, 2.5, 2.5, black, x, 2.5, 18);
    box(0.64, 6, 0.64, gold, x, 5, 18);
    if (jumper) box(2.4, 6, 2.6, dark, x, 5.2, 18);
    pin(name, x, 11, 18);
    text(name, 1.1, x, 2.6, jumper ? 14.4 : 15.9);
  });
});