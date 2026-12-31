import { buildArmPart } from "../arm-base/part-model.js";

export function build(ctx, instance) {
  return buildArmPart(ctx, instance, "arm-power-light");
}
