// Joins lamps to a traffic light that is already drawn.
export const lights = new WeakMap();

export function attachTrafficLamp({ T, scene }, instance, robot) {
  const model = lights.get(scene);
  const mount = instance?.mountPoint;
  if (!model || !robot?.parts?.["traffic-light-pole"] || !mount) return null;
  const name = mount.id;
  if (robot.parts["traffic-light-pole"].mounts?.find((m) => m.id === name) !== mount) return null;
  const lamp = model.lamps[name];
  if (!lamp) return null;
  scene.updateMatrixWorld(true);
  scene.attach(lamp.group);
  lamp.attached = true;
  lamp.set(false);
  return { set: lamp.set };
}

export function hideUnattachedTrafficLamps(scene) {
  const model = lights.get(scene);
  if (!model) return;
  for (const lamp of Object.values(model.lamps)) {
    if (!lamp.attached) {
      lamp.group.visible = false;
      lamp.set(false);
    }
  }
}
