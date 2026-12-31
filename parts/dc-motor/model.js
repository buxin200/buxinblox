import { createCar } from "../robot-car/assembly.js";

// Standalone preview of the motors and wheels on one side of the shared car.
export function build(ctx, instance, robot, host) {
  const car = createCar(ctx.T);
  const side = instance.side === "right" ? "right" : "left";
  const keep = new Set();
  for (const group of [car.motors[side], ...car.wheels[side]]) {
    group.traverse((o) => keep.add(o));
  }
  car.object.traverse((o) => {
    if (o.isMesh && !keep.has(o)) o.visible = false;
  });
  (host?.root || ctx.scene).add(car.root);
  return { wheel: car.wheels[side][0], side };
}
