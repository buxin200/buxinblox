import { createCar } from "./assembly.js";

export function build(ctx, instance, robot, host) {
  const car = createCar(ctx.T);
  (host?.root || ctx.scene).add(car.root);
  return { car };
}
