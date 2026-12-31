export default {
  id: "board-nano",
  name: "Arduino Nano",
  category: "boards",
  explain: "A small Arduino board. It works like the Uno for these projects.",
  safety: ["Nano pins use 5 V."],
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
  builder: { role: "board", nativeBase: "robot-car", boardIds: ["nano", "nanoold"] },
};
