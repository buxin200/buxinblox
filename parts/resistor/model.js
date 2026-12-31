import { composeElectronics } from "../electronics-kit.js";
import * as led from "../led/detail.js";
import * as resistor from "./detail.js";

export function build({ T, scene }, instance, robot, host) {
  const model = composeElectronics(T, "resistor", { led, resistor });
  if (instance?.mountPoint?.position) model.object.position.set(...instance.mountPoint.position);
  (host?.root || scene).add(model.object);
  return { electronics: model };
}
