export default {
  id: "ultrasonic",
  name: "Ultrasonic sensor",
  category: "sensors",
  explain: "HC-SR04 measures how far away an object is, from 2 to 400 cm. It uses 5 V and about 15 mA.",
  safety: ["Power the HC-SR04 from 5 V.", "On ESP32, use a voltage divider on the echo pin: 1 kΩ from Echo to the ESP32 pin, and 2 kΩ from that pin to GND."],
  blocks: ["distance ahead (cm)", "obstacle closer than 20 cm?"],
  version: 1,
  power: { volts: 5, outputVolts: 5 },
  pins: [
    { name: "vcc", kind: "power" },
    { name: "trig", kind: "digital", required: true },
    { name: "echo", kind: "digital", required: true },
    { name: "gnd", kind: "ground" },
  ],
  mounts: [],
  needs: ["echoDivider"],
  hasModel: true,
  builder: {
    role: "distance",
    nativeBase: "robot-car",
    place: "mount",
    signals: [
      { pin: "trig", kind: "digital", direction: "output", preferred: { uno: 7, esp32: 16 } },
      { pin: "echo", kind: "digital", direction: "input", preferred: { uno: 4, esp32: 17 } },
    ],
  },
};
