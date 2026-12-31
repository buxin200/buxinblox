// The yellow gear motor used by the robot car and the Breadboard Lab. 1 unit = 50 mm.
// `sx` and `sz` are 1 or -1 and choose the side and the end of the car.
export function gearMotor({ add, box, cyl, alongX, alongZ, plastic, black, steel, brass }, sx, sz, object) {
  const x = 0.85 * sx, wz = 1.45 * sz, gz = wz - 0.1 * sz;
  add(box(0.6, 0.44, 0.6), plastic, x, 0.7, gz, object, "gearbox");
  add(box(0.62, 0.02, 0.62), black, x, 0.7, gz, object); // case seam
  add(alongZ(cyl(0.19, 0.4)), steel, x, 0.7, gz - 0.5 * sz, object); // can
  add(alongZ(cyl(0.165, 0.06)), black, x, 0.7, gz - 0.73 * sz, object);
  for (const t of [-0.08, 0.08]) add(box(0.03, 0.08, 0.04), brass, x + t, 0.7, gz - 0.78 * sz, object); // terminals
  add(alongX(cyl(0.11, 0.05)), black, 1.175 * sx, 0.7, wz, object); // boss
  add(alongX(cyl(0.065, 0.48, 16)), steel, 1.41 * sx, 0.7, wz, object, "axle");
  return { terminals: [-0.08, 0.08].map((t) => [x + t, 0.7, gz - 0.8 * sz]), axle: [1.41 * sx, 0.7, wz] };
}