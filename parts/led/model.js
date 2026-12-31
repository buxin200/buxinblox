import { attachTrafficLamp } from "../traffic-light-pole/lamps.js";
import { composeElectronics } from "../electronics-kit.js";
import * as led from "./detail.js";
import * as resistor from "../resistor/detail.js";
import { isElectronicsMount } from "../electronics-defs.js";

// Draws one traffic-light lamp. The pole provides the mount position.
export function build({ T, scene, shapes }, instance, robot, host) {
  if (isElectronicsMount(instance?.mountPoint?.id) || instance?.detailed) {
    const model = composeElectronics(T, "led", { led, resistor }, instance.colour || "red");
    model.object.position.set(...(instance.detailed ? [0, 0, 0] : instance.mountPoint.position));
    (host?.root || scene).add(model.object);
    return {
      electronics: model,
      set: (on) => model.led.controls.setOn(on),
    };
  }
  const trafficLamp = attachTrafficLamp({ T, scene, shapes }, instance, robot);
  if (trafficLamp) return trafficLamp;
  const colour = robot.parts.led.colours[instance.colour] ?? 0xffffff;
  const mount = instance.mountPoint;
  const [x, y, z] = mount.position;
  const lamp = shapes.add(shapes.sphere(0.5, 32, 16), colour, x, y, z);
  lamp.scale.z = 0.5;
  const glow = new T.PointLight(colour, 0, 6);
  glow.position.set(x, y, z + 0.9);
  scene.add(glow);

  const set = (on, level = 1) => {
    const amount = on ? Math.max(0, Math.min(1, level)) : 0;
    lamp.material.emissive.setHex(colour);
    lamp.material.emissive.multiplyScalar(amount);
    lamp.material.color.setHex(0x333333);
    if (amount > 0) lamp.material.color.lerp(new T.Color(colour), amount);
    glow.intensity = 1.2 * amount;
  };
  set(false);
  return { set };
}
