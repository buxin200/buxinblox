import { createModel } from "./detail.js";
import { addReflections } from "../component-light.js";
import { mergeStill } from "../merge-meshes.js";

// The same driver model on the robot car and in the Breadboard Lab.
export function build({ T }, instance, robot, host) {
  T = T || window.THREE;
  const model = createModel(T);
  addReflections(T, model.object);
  mergeStill(T, model.object);
  model.object.scale.setScalar(5);
  model.object.position.set(0, 3.875, 1);
  host.root.add(model.object);
  return {};
}