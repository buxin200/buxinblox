export default {
  id: "battery-pack",
  name: "Battery pack",
  category: "power",
  explain: "Powers the motors. Share its ground with the board ground.",
  safety: ["Do not power motors from the board's 5 V pin.", "Battery GND and board GND must be joined."],
  blocks: [],
  version: 1,
  power: { volts: 7.4, supply: "Battery" },
  pins: [
    { name: "plus", kind: "power" },
    { name: "gnd", kind: "ground" },
  ],
  mounts: [],
  needs: [],
  hasModel: true,
  builder: { role: "power", nativeBase: "robot-car" },
};
