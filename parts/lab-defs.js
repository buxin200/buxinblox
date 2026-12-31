// Small parts used by the Breadboard Lab. They appear in the Parts library.
const D = (name, category, explain, safety, pins, volts = null) => ({ name, category, explain, safety, pins, volts });

export const LAB_PARTS = {
  "battery-4aa": D("4×AA battery holder", "power", "Four 1.5 V cells in a row give 6 V.",
    "Never join + and − with a wire. The wire and the cells get hot.", [["+", "power"], ["−", "ground"]], "6 V"),
  "battery-9v": D("9 V battery", "power", "A small 9 V battery for low-current circuits.",
    "Never join + and −. It is too weak for motors.", [["+", "power"], ["−", "ground"]], "9 V"),
  capacitor: D("Capacitor 100 µF", "outputs", "Stores a little electric charge and steadies the supply.",
    "The stripe marks the − leg. Connecting it backwards can damage it.", [["+", "passive"], ["−", "passive"]]),
  "dc-fan": D("DC fan", "motors", "A small motor that turns a fan.",
    "Drive it with a transistor or a motor driver, because a board pin is too weak.", [["+", "power"], ["−", "ground"]], "5 V"),
  diode: D("Diode 1N4007", "outputs", "Lets current flow one way only.",
    "The stripe marks the cathode (−) side.", [["Anode", "passive"], ["Cathode", "passive"]]),
  npn: D("NPN transistor 2N2222", "drivers", "A small current into the base switches a larger current from collector to emitter.",
    "Put a resistor before the base. Leg order differs between transistor types, so check the datasheet.",
    [["Emitter", "passive"], ["Base", "passive"], ["Collector", "passive"]]),
  oled: D("OLED display 0.96\"", "outputs", "A small 128×64 dot display.",
    "Pin order differs between modules. Read the printed names before you connect power.",
    [["GND", "ground"], ["VCC", "power"], ["SCL", "i2c"], ["SDA", "i2c"]], "3.3–5 V"),
  photoresistor: D("Light sensor (LDR, two legs)", "sensors", "Its resistance falls when more light reaches it.",
    "Use it with a second resistor to make a voltage that a board can read.", [["Leg 1", "passive"], ["Leg 2", "passive"]]),
  "rgb-led": D("RGB LED (common cathode)", "outputs", "Red, green and blue lights in one LED.",
    "Use one resistor for each colour. The longest leg is the common −.",
    [["Red", "passive"], ["Common −", "ground"], ["Green", "passive"], ["Blue", "passive"]]),
  thermistor: D("Thermistor", "sensors", "Its resistance changes with temperature.",
    "Use it with a second resistor to make a voltage that a board can read.", [["Leg 1", "passive"], ["Leg 2", "passive"]]),
  "vibration-motor": D("Vibration motor", "motors", "A small motor with an off-centre weight. It shakes when it turns.",
    "Drive it with a transistor, because a board pin is too weak.", [["+", "power"], ["−", "ground"]], "3 V"),
  "water-pump": D("Mini water pump", "motors", "A small pump that moves water while it has power.",
    "Keep every electrical connection dry. Use a transistor or relay to switch it.", [["+", "power"], ["−", "ground"]], "3–6 V"),
};

export function labPart(id) {
  const d = LAB_PARTS[id];
  return {
    id, name: d.name, category: d.category, explain: d.explain, safety: [d.safety],
    blocks: [], version: 1, power: d.volts ? { supply: d.volts } : {},
    pins: d.pins.map(([name, kind]) => ({ name, kind })),
    mounts: [], needs: [], hasModel: true,
    builder: { role: "electronics", place: "lab", signals: [] },
  };
}