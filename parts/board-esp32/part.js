export default {
  id: "board-esp32",
  name: "ESP32",
  category: "boards",
  explain: "A board with Wi-Fi. Its pins use 3.3 V, so some 5 V sensors need extra care.",
  safety: ["ESP32 pins use 3.3 V, not 5 V.", "Do not use pins 6 to 11.", "A 5 V sensor output, such as an HC-SR04 echo pin, needs a voltage divider."],
  blocks: ["when Arduino starts", "set pin", "read pin"],
  version: 1,
  power: { logicVolts: 3.3, supply: "USB" },
  pins: [
    { name: "3v3", kind: "power", volts: 3.3 },
    { name: "gnd", kind: "ground" },
    ...[2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33].map((n) => ({
      name: String(n), kind: "digital", pwm: true,
    })),
  ],
  mounts: [],
  needs: [],
  hasModel: true,
  forbiddenPins: [6, 7, 8, 9, 10, 11],
  builder: { role: "board", nativeBase: "robot-car", boardIds: ["esp32"] },
};
