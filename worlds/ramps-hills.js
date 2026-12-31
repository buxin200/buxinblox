import { outside, camera, label } from "./build.js";

export default {
  id: "ramps-hills",
  name: "Ramps and hills",
  version: 1,
  background: 0xd6eaf5,
  camera,
  explain: "Gentle ramps are safe. Steep ramps tilt the car a lot.",
  editor: {
    size: [180, 120],
    ground: 0x86b06b,
    start: { x: -72, z: 16, rotation: 90 },
    paint(c, w, d) {
      c.fillStyle = "#7da562";
      for (let z = -d / 2; z < d / 2; z += 20) c.fillRect(-w / 2, z, w, 10);
      c.fillStyle = "#b3a072";
      c.fillRect(-88, 0, 176, 32);
      label(c, "START", -72, -5, 4, "#3f6b2f");
      label(c, "STEEP", 46, -5, 4, "#b91c1c");
      label(c, "GENTLE", -4, -5, 4, "#3f6b2f");
    },
    // The ramps have room for a whole car on each side, so a car that rolls off can drive away.
    objects: [
      ...outside(180, 120),
      { type: "ramp", x: -33, z: 16, rotation: 90 },
      { type: "platform", x: -8, z: 16, rotation: 90 },
      { type: "ramp", x: 17, z: 16, rotation: 270 },
      { type: "steep-ramp", x: 46, z: 16, rotation: 90 },
      { type: "hill", x: -40, z: -33 },
      { type: "hill", x: 32, z: -33, scale: 0.8 },
      { type: "tree", x: 78, z: -48 },
      { type: "tree", x: -80, z: -50 },
      { type: "cone", x: 66, z: -12, scale: 1.4 },
    ],
  },
};