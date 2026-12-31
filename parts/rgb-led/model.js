import { component, componentBuilder } from "../component-kit.js";

export const createModel = component("RGB LED", ({ THREE, add, cyl, leg, controls, M }) => {
  const lens = M(0xf1f5f9, 0, 0.15, { transparent: true, opacity: 0.85 });
  cyl(2.9, 1, lens, 0, 9, 0);
  cyl(2.5, 4, lens, 0, 10, 0);
  add(new THREE.SphereGeometry(2.5, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), lens, 0, 14, 0);
  ["Red", "Common −", "Green", "Blue"].forEach((name, i) => {
    const x = (i - 1.5) * 2.54;
    leg(name, x, 0, 6, i === 1 ? 0 : 1);
    add(new THREE.CylinderGeometry(0.4, 0.4, 3.5 + Math.abs(i - 1.5), 8), M(0xcdd1d5, 0.9, 0.3), x * 0.7, 7.5, 0)
      .rotation.z = Math.atan(x * 0.2);
  });
  // Brightness of each colour from 0 to 1.
  controls.setColor = (r = 0, green = 0, b = 0) => {
    const top = Math.max(r, green, b);
    lens.emissive.setRGB(r, green, b);
    lens.color.setRGB(top ? 0.35 + r * 0.65 : 0.94, top ? 0.35 + green * 0.65 : 0.96, top ? 0.35 + b * 0.65 : 0.98);
  };
  controls.setColor();
});
export const build = componentBuilder(createModel);
