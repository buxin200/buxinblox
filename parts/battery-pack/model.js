export function build({ shapes }, instance, robot, host) {
  const { add, box: B, cylinder: C } = shapes;
  add(B(7, 2, 4.2), 0x2b2f33, 0, 4.7, -3.6, host.root);
  for (const x of [-2.2, 0, 2.2]) {
    const cell = add(C(0.8, 0.8, 3.8), 0x3d8b4f, x, 5.8, -3.6, host.root);
    cell.rotation.x = Math.PI / 2;
  }
  return {};
}
