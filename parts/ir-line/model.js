// Standalone line sensor. Assembled cars use the shared robot-car package.
export function build({ shapes }, instance, robot, host) {
  const { add, box: B, cylinder: C, sphere } = shapes;
  const parent = host?.root;
  add(B(1.3, 0.2, 3), 0x1565c0, 0, 1, 0, parent);
  add(C(0.22, 0.22, 0.8), 0x111111, -0.3, 0.5, 0.8, parent);
  add(C(0.22, 0.22, 0.8), 0xeeeeee, 0.3, 0.5, 0.8, parent);
  const led = add(sphere(0.3, 12, 8), 0x441111, 0, 1.2, -0.8, parent);
  return { led, side: instance.side };
}

export function setLed(led, on) {
  led.material.color.setHex(on ? 0xff2a2a : 0x441111);
  led.material.emissive.setHex(on ? 0xff2a2a : 0x000000);
}
