// Electronics components. LED and resistor reuse the existing library parts.
const out = (pin, uno, esp32, kind = "digital") => ({ pin, kind, direction: "output", preferred: { uno, esp32 } });
const inp = (pin, uno, esp32, kind = "digital") => ({ pin, kind, direction: "input", preferred: { uno, esp32 } });
const p = (name, kind = "passive") => ({ name, kind });
const act = (id, label) => ({ id, kind: "statement", label });
const num = (id, label) => ({ id, kind: "number", label });
const bool = (id, label) => ({ id, kind: "boolean", label });

export const ELECTRONICS = {
  breadboard: {
    name: "Half-size breadboard (400 holes)", short: "Breadboard", category: "structure",
    explain: "Connects parts without soldering. Each column joins holes a–e and, separately, f–j. The four power rails are separate. The example circuit on it lights an LED through a 220 Ω resistor.",
    safety: "Some breadboards split the power rails in the middle: check yours with a multimeter. Use low-voltage circuits only, never mains electricity.",
    power: "From the board", size: [8.3, 5.5],
    pins: [p("e1", "digital"), p("a1"), p("a5"), p("b5"), p("b6"), p("a6"), p("bottom-", "ground")],
    signals: [out("e1", 8, 23)],
    blocks: [act("switch", "turn breadboard LED"), act("highlight", "highlight breadboard hole")],
  },
  button: {
    name: "Push button", short: "Push button", category: "sensors",
    explain: "Connects its A and B sides only while pressed. A1 and A2 are joined inside, as are B1 and B2. The board keeps the pin HIGH until the button is pressed.",
    safety: "Connect the button between the pin and GND only. Use 3.3 V logic on ESP32.",
    power: "Internal pull-up", size: [1.2, 1.2],
    pins: [p("A1", "digital"), p("A2", "unused"), p("B1", "ground"), p("B2", "unused")],
    signals: [inp("A1", 2, 18)],
    blocks: [bool("on", "button is pressed?")],
  },
  buzzer: {
    name: "Buzzer (active or passive)", short: "Buzzer", category: "outputs",
    explain: "An active buzzer beeps at its own pitch. A passive buzzer plays the pitch you choose.",
    safety: "Do not drive a bare buzzer from a pin. Use a 1 kΩ resistor and an NPN transistor (e.g. 2N2222), and a buzzer rated for 3–5 V. For a magnetic buzzer, add a diode across it with the stripe towards +.",
    power: "5 V (3.3 V on ESP32)", size: [2.5, 2.5],
    pins: [p("+", "power"), p("-", "ground"), p("IN", "digital")],
    signals: [out("IN", 8, 25)],
    blocks: [act("switch", "turn active buzzer"), act("tone", "play passive buzzer"), act("stop", "stop buzzer")],
  },
  lcd: {
    name: "LCD 16x2 (I2C)", short: "LCD", category: "outputs",
    explain: "Shows two lines of 16 characters using two data wires. It can share the I2C bus with an MPU6050.",
    safety: "Power the LCD from 5 V. On ESP32, put a two-way level shifter on SDA and SCL, because the adapter usually pulls them up to 5 V. Install the LiquidCrystal I2C library to upload. If the screen is blank, try address 0x3F and turn the contrast screw.",
    power: "5 V", size: [8.9, 3.6],
    pins: [p("GND", "ground"), p("VCC", "power"), p("SDA", "digital"), p("SCL", "digital")],
    signals: [inp("SDA", 18, 21, "i2c"), out("SCL", 19, 22, "i2c")],
    blocks: [act("text", "show text on LCD"), act("number", "show number on LCD"), act("clear", "clear LCD"), act("backlight", "turn LCD backlight")],
  },
  led: {
    name: "LED", short: "LED", category: "outputs",
    explain: "A small light. It must have a resistor, or too much current can burn it out.",
    safety: "Always use a 220 Ω resistor in series. Never connect an LED straight to a pin and ground. Blue looks dim on the 3.3 V ESP32.",
    power: "From the board through 220 Ω", size: [2.4, 1.2],
    pins: [p("in", "digital"), p("gnd", "ground")],
    signals: [out("in", 8, 23)],
    blocks: [act("switch", "turn LED")],
  },
  pot: {
    name: "Potentiometer 10 kΩ", short: "Potentiometer", category: "sensors",
    explain: "Turning the knob changes the voltage on the middle pin.",
    safety: "On ESP32, power it from 3.3 V, never 5 V.",
    power: "5 V (3.3 V on ESP32)", size: [2.2, 2.2],
    pins: [p("End 1", "ground"), p("Wiper", "analog"), p("End 2", "power")],
    signals: [inp("Wiper", 14, 34, "analog")],
    blocks: [num("raw", "knob reading"), num("percent", "knob percentage")],
  },
  relay: {
    name: "1-channel relay module", short: "Relay", category: "outputs",
    explain: "A signal switches an isolated contact. COM joins NO when the relay is on, and NC when it is off. This module turns on when IN is LOW.",
    safety: "Low-voltage learning circuits only. Never connect mains electricity. On ESP32, use a module stated to accept 3.3 V logic on IN, and check that IN never exceeds 3.3 V.",
    power: "5 V", size: [5.6, 2.6],
    pins: [p("VCC", "power"), p("GND", "ground"), p("IN", "digital"), p("NO"), p("COM"), p("NC")],
    signals: [out("IN", 7, 26)],
    blocks: [act("switch", "turn relay")],
  },
  resistor: {
    name: "Resistor", short: "Resistor", category: "power",
    explain: "Limits the current so an LED stays safe. Use about 220 ohms with a 5 V board.",
    safety: "Keep the resistor in series with the LED. Use at least 220 Ω for an LED.",
    power: "No separate power", size: [2.4, 1.2],
    pins: [p("a", "passive"), p("b", "passive")],
    signals: [out("a", 8, 23)],
    blocks: [act("switch", "turn LED through resistor")],
  },
  servo: {
    name: "SG90 servo", short: "SG90 servo", category: "motors",
    explain: "A small motor that turns its horn to an angle from 0 to 180 degrees.",
    safety: "Power it from a separate 5 V supply able to give 1 A, not from the board. Join the supply ground to the board ground. Do not force the horn.",
    power: "Separate 5 V, at least 1 A", size: [5.6, 2.4],
    pins: [p("Brown", "ground"), p("Red", "power"), p("Orange", "digital")],
    signals: [out("Orange", 9, 13)],
    blocks: [act("angle", "turn servo to angle")],
  },
  switch: {
    name: "Toggle switch", short: "Toggle switch", category: "sensors",
    explain: "Stays on or off until flipped. The board keeps the pin HIGH while the switch is off.",
    safety: "Low-voltage signals only. Never connect mains electricity.",
    power: "Internal pull-up", size: [1.4, 1.2],
    pins: [p("COM", "digital"), p("1", "ground"), p("3", "unused")],
    signals: [inp("COM", 3, 19)],
    blocks: [bool("on", "switch is on?")],
  },
};

export const ELECTRONICS_IDS = Object.keys(ELECTRONICS);

export const isElectronicsMount = (mount) => typeof mount === "string" && mount.startsWith("elec-");

export function isElectronics(item) {
  return !!item && Object.prototype.hasOwnProperty.call(ELECTRONICS, item.part)
    && isElectronicsMount(item.mount);
}

export function electronicsPart(id) {
  const d = ELECTRONICS[id];
  return {
    id, name: d.name, category: d.category, explain: d.explain, safety: [d.safety],
    blocks: d.blocks.map((b) => b.label), version: 1,
    power: {}, pins: d.pins, mounts: [], needs: [], hasModel: true,
    builder: { role: "electronics", place: "mount", signals: d.signals },
  };
}

export function electronicsPinProblem(board, pin, part, pinName) {
  if (!part || !Object.prototype.hasOwnProperty.call(ELECTRONICS, part)) return "";
  const d = ELECTRONICS[part];
  const s = d.signals.find((x) => x.pin.toUpperCase() === String(pinName).toUpperCase());
  if (!s) return "";
  pin = Number(pin);
  const esp = board === "esp32";
  if (s.kind === "analog") {
    const ok = esp ? [32, 33, 34, 35, 36, 39] : [14, 15, 16, 17, 18, 19];
    if (!ok.includes(pin)) return esp
      ? `${d.short} needs an analogue pin: 32, 33, 34, 35, 36 or 39.`
      : `${d.short} needs an analogue pin from A0 to A5.`;
  }
  if (s.kind === "i2c") {
    const want = s.preferred[esp ? "esp32" : "uno"];
    if (pin !== want) return `${d.short} ${s.pin} uses ${esp ? "GPIO " + want : "A" + (want - 14)} on this board.`;
  }
  if (esp && pin >= 34 && s.kind !== "analog") {
    return (part === "button" || part === "switch")
      ? `ESP32 pin ${pin} has no internal pull-up. Choose another pin for the ${d.short.toLowerCase()}.`
      : `ESP32 pin ${pin} can only read signals.`;
  }
  return "";
}

export function sharedI2C(a, b) {
  const devices = ["mpu6050", "lcd"];
  const name = (x) => String(x.pinName || x.signal || "").toUpperCase();
  return !!a && !!b && devices.includes(a.part) && devices.includes(b.part)
    && name(a) === name(b) && ["SDA", "SCL"].includes(name(a));
}

const label = (board, v) => board !== "esp32" && v >= 14 && v <= 19 ? `A${v - 14}` : String(v);

// [component connection, destination, destination pin, type, signal name, via]
export function electronicsConnections(part, board, pins = {}, index = 0) {
  const esp = board === "esp32";
  const d = ELECTRONICS[part];
  const signal = (from, name, via = "") => {
    const s = d.signals.find((x) => x.pin === name);
    const v = Object.prototype.hasOwnProperty.call(pins, name) ? pins[name] : s.preferred[esp ? "esp32" : "uno"];
    const missing = v === null || v === undefined || v < 0;
    return { from, to: "board", pin: missing ? "No free pin" : `Pin ${label(board, Number(v))}`,
      type: s.direction === "input" ? "input" : "signal", signal: name, value: missing ? null : Number(v), via };
  };
  const boardWire = (from, pin, type, via = "") => ({ from, to: "board", pin, type, via });
  const other = (from, to, pin, type = "signal", via = "") => ({ from, to, pin, type, via });
  const five = esp ? "VIN (regulated 5 V)" : "5V";
  switch (part) {
    case "breadboard": return [
      signal("e1", "e1"),
      other("a1", "220 Ω resistor", "a5"),
      other("b5", "LED anode (+)", "b5"),
      other("b6", "LED cathode (-)", "b6"),
      boardWire("a6", "GND", "ground", "bottom - rail"),
    ];
    case "button": return [signal("A1", "A1"), boardWire("B1", "GND", "ground")];
    case "switch": return [signal("COM", "COM"), boardWire("1 (ON side)", "GND", "ground"), other("3 (OFF side)", "Leave unconnected", "—")];
    case "buzzer": return [
      signal("Transistor base", "IN", "1 kΩ resistor"),
      boardWire("Transistor emitter", "GND", "ground"),
      other("Buzzer -", "NPN transistor", "Collector", "ground"),
      boardWire("Buzzer +", esp ? "3.3V" : "5V", "power"),
    ];
    case "lcd": {
      const address = index === 1 ? "0x3F" : "0x27";
      return [
        boardWire("GND", "GND", "ground"),
        boardWire(`VCC (address ${address})`, five, "power"),
        signal("SDA", "SDA", esp ? "I2C level shifter" : ""),
        signal("SCL", "SCL", esp ? "I2C level shifter" : ""),
      ];
    }
    case "led": return [signal("Anode (+)", "in", "220 Ω resistor"), boardWire("Cathode (-)", "GND", "ground")];
    case "pot": return [
      boardWire("End 1", "GND", "ground"),
      signal("Wiper", "Wiper"),
      boardWire("End 2", esp ? "3.3V" : "5V", "power"),
    ];
    case "relay": return [
      boardWire("VCC", five, "power"),
      boardWire("GND", "GND", "ground"),
      signal("IN", "IN"),
      other("COM", "Low-voltage load supply", "+"),
      other("NO", "Low-voltage load", "On when relay is on"),
      other("NC", "Low-voltage load", "On when relay is off"),
    ];
    case "resistor": return [
      signal("Lead 1", "a"),
      other("Lead 2", "LED", "Anode (+)"),
      boardWire("LED cathode (-)", "GND", "ground"),
    ];
    case "servo": return [
      boardWire("Brown", "GND", "ground", "supply GND"),
      other("Red", "Separate 5 V supply (1 A or more)", "+ 5V", "power"),
      signal("Orange", "Orange"),
    ];
  }
  return [];
}
