export default {
  id: "ir-line",
  name: "Line sensor",
  category: "sensors",
  explain: "Looks down at the floor. It can tell a black line from a light surface.",
  safety: ["Power the sensor from the board. Share GND with the board."],
  blocks: ["left / right line sensor on black"],
  version: 1,
  power: { volts: 5 },
  pins: [
    { name: "out", kind: "digital", required: true },
    { name: "vcc", kind: "power" },
    { name: "gnd", kind: "ground" },
  ],
  mounts: [],
  needs: [],
  hasModel: true,
  builder: { role: "line", nativeBase: "robot-car", signals: [{ pin: "out", kind: "digital", direction: "input" }], power: true },
};
