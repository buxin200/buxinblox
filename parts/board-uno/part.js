export default {
  id: "board-uno",
  name: "Arduino Uno",
  category: "boards",
  explain: "The brain of the robot. It runs your block program and turns pins on and off.",
  safety: ["Uno pins use 5 V."],
  blocks: ["when Arduino starts", "set pin", "read pin"],
  version: 1,
  power: { logicVolts: 5, supply: "USB or 7–12 V" },
  pins: [
    { name: "5v", kind: "power", volts: 5 },
    { name: "gnd", kind: "ground" },
    ...Array.from({ length: 14 }, (_, n) => ({ name: String(n), kind: "digital", pwm: [3, 5, 6, 9, 10, 11].includes(n) })),
  ],
  mounts: [],
  needs: [],
  hasModel: true,
  builder: { role: "board", nativeBase: "robot-car", boardIds: ["uno"] },
};
