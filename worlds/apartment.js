import { outside, roomWall, camera, tiles, label } from "./build.js";

export default {
  id: "apartment",
  name: "Apartment",
  version: 1,
  background: 0xc4d6ea,
  camera,
  explain: "Several rooms with doors and furniture to map.",
  editor: {
    size: [190, 130],
    ground: 0xb09a74,
    start: { x: -20, z: 44, rotation: 180 },
    paint(c, w, d) {
      c.fillStyle = "#b09a74";
      c.fillRect(-w / 2, -d / 2, w, d);
      c.fillStyle = "#9f8961";
      for (let z = -d / 2; z < d / 2; z += 8) c.fillRect(-w / 2, z, w, 0.4);
      c.save();
      c.beginPath();
      c.rect(32, 2, 63, 63);
      c.clip();
      tiles(c, w, d, 8, "#aab6bd", "#98a6ae");
      c.restore();
      c.fillStyle = "#8c9fba";
      c.fillRect(-93, -63, 74, 62);
      label(c, "LIVING ROOM", -34, 20, 5);
      label(c, "BEDROOM", -46, -12, 5);
      label(c, "STUDY", 40, -14, 5);
      label(c, "KITCHEN", 68, 30, 5);
    },
    objects: [
      ...outside(190, 130),
      ...roomWall(-93, 0, -70, 0),
      ...roomWall(-34, 0, 2, 0),
      ...roomWall(38, 0, 93, 0),
      ...roomWall(-16, -63, -16, 0),
      ...roomWall(32, 36, 32, 63),
      { type: "sofa", x: -62, z: 56 },
      { type: "plant", x: -86, z: 56 },
      { type: "cupboard", x: -88, z: 24, rotation: 90 },
      { type: "bed", x: -80, z: -46 },
      { type: "cupboard", x: -36, z: -58 },
      { type: "cupboard", x: 30, z: -58 },
      { type: "box", x: 78, z: -40, scale: 2.1 },
      { type: "plant", x: 86, z: -10 },
      { type: "kitchen-unit", x: 72, z: 57 },
    ],
  },
};