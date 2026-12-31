import { outside, camera, label } from "./build.js";

export default {
  id: "stage",
  name: "Stage with a clap button",
  version: 1,
  background: 0x3a2036,
  camera,
  explain: "Press the clap button. The sound reaches the whole stage.",
  editor: {
    size: [140, 96],
    ground: 0xb98a58,
    outside: 0x4b2c46,
    start: { x: -40, z: 12, rotation: 90 },
    paint(c, w, d) {
      for (let i = 0; i * 8 < d; i++) {
        c.fillStyle = i % 2 ? "#b98a58" : "#c19463";
        c.fillRect(-w / 2, -d / 2 + i * 8, w, 8);
      }
      for (const [x, colour] of [[-38, "#ffe9a8"], [0, "#ffd0dc"], [38, "#cfe6ff"]]) {
        c.globalAlpha = 0.45;
        c.fillStyle = colour;
        c.beginPath();
        c.arc(x, 8, 17, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;
      label(c, "CLAP AND GO", 0, 38, 6, "#6b3f1d");
    },
    objects: [
      ...outside(140, 96),
      { type: "clap-button", x: 0, z: -32 },
      { type: "box", x: -56, z: -34, scale: 1.4 },
      { type: "box", x: 56, z: -34, scale: 1.4 },
      { type: "plant", x: -30, z: -38 },
      { type: "plant", x: 30, z: -38 },
    ],
  },
};