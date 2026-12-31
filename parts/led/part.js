export default {
  id: "led",
  name: "LED",
  category: "outputs",
  explain: "A small light. It must have a resistor, or too much current can burn it out.",
  safety: ["Always use a resistor with an LED.", "The long leg goes towards the pin. The short leg goes to GND."],
  blocks: ["turn red / yellow / green light on or off", "turn LED"],
  version: 1,
  power: { volts: 2, maxMilliAmps: 20 },
  pins: [
    { name: "in", kind: "digital", required: true, label: "Long leg (anode)" },
    { name: "gnd", kind: "ground", required: false, label: "Short leg (cathode)" },
  ],
  mounts: [],
  needs: ["resistor"],
  hasModel: true,
  colours: {
    red: 0xff2222,
    yellow: 0xffc400,
    green: 0x17e067,
  },
  builder: { role: "output", place: "mount", signals: [{ pin: "in", kind: "digital" }], viaResistor: true },
};
