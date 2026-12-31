// Environmental sensors. Analogue modules use one analogue input; their digital
// threshold outputs stay unconnected to save pins.
const power = (name) => ({ name, kind: "power" });
const ground = (name = "GND") => ({ name, kind: "ground" });
const unused = (name) => ({ name, kind: "unused" });
const analog = (name = "AO") => ({ name, kind: "analog" });
const digital = (name) => ({ name, kind: "digital" });
const sig = (pin, kind, uno, esp32) => ({ pin, kind, direction: "input", preferred: { uno, esp32 } });
const num = (id, label, unit = "") => ({ id, kind: "number", label, unit });
const bool = (id, label) => ({ id, kind: "boolean", label });
const check = "Check the printed pin names on your module before connecting it.";
const dual = "Power it from 3.3 V on ESP32 so its output never sends 5 V to the ESP32.";
const learning = "Learning tool only: do not use this as a safety, gas, smoke or fire alarm.";

function module4(order = ["VCC", "GND", "DO", "AO"]) {
  const map = { VCC: power("VCC"), GND: ground(), DO: unused("DO"), AO: analog("AO") };
  return order.map((n) => map[n]);
}

const base = {
  env: true, volts: 5, outputVolts: 5, dualVoltage: true,
  power: "3.3–5 V (3.3 V on ESP32)", tests: [], range: [10, 30],
};

export const ENV_SENSOR_DEFS = {
  ldr: {
    ...base, key: "ldr", name: "LDR light sensor", short: "LDR",
    explain: "Measures how much light reaches the sensor, as a relative percentage.",
    safety: `${dual} The common four-pin module gives a lower voltage in brighter light; the program turns this into a brightness percentage. ${check}`,
    pins: module4(), signals: [sig("AO", "analog", 14, 34)],
    controls: [{ id: "light", label: "Light (%)", min: 0, max: 100, step: 1, value: 70 }],
    blocks: [num("light", "light (%)", "%"), bool("dark", "is it dark?")],
    analog: { input: "light", inverted: true },
  },
  dht11: {
    ...base, key: "dht", name: "DHT11 temperature and humidity sensor", short: "DHT11",
    explain: "Measures air temperature from 0 to 50 °C and humidity from 20 to 90%.",
    safety: `${dual} This three-pin DHT11 module has a built-in pull-up resistor. Three-pin modules differ between makers, so follow the printed labels. A bare four-pin DHT11, seen from the front with its pins down, is VCC, DATA, NC, GND and needs a 10 kΩ resistor between DATA and the same power supply. Wait at least one second between readings.`,
    pins: [power("VCC"), digital("DATA"), ground()],
    signals: [sig("DATA", "dht", 8, 23)],
    controls: [
      { id: "temperature", label: "Temperature (°C)", min: 0, max: 50, step: 1, value: 24 },
      { id: "humidity", label: "Humidity (%)", min: 20, max: 90, step: 1, value: 50 },
    ],
    blocks: [num("temperature", "temperature (°C)", "°C"), num("humidity", "humidity (%)", "%")],
  },
  "hc-sr501": {
    ...base, key: "pir", name: "HC-SR501 PIR motion sensor", short: "PIR",
    explain: "Detects warm moving things, such as people, in front of it. It cannot measure distance.",
    safety: `Power it from 5 V. Its OUT pin sends 3.3 V, which Uno, Nano and ESP32 can read. Wait about a minute after switching it on while it settles. ${check}`,
    dualVoltage: false, outputVolts: 3.3, power: "4.5–20 V (use 5 V)",
    pins: [power("VCC"), digital("OUT"), ground()],
    signals: [sig("OUT", "digital", 11, 19)],
    range: [30, 55],
    controls: [{ id: "motion", label: "Motion", toggle: ["No motion", "Motion"], value: 0 }],
    blocks: [bool("motion", "motion detected?")],
  },
  "soil-moisture": {
    ...base, key: "soil", name: "Capacitive soil moisture sensor v1.2", short: "Soil moisture",
    explain: "Measures how wet the soil is. The reading is lower in voltage when the soil is wetter.",
    safety: `${dual} Put only the lower part of the probe into soil, below the marked line. Calibrate it in dry soil and wet soil. ${check}`,
    outputVolts: 3.3,
    pins: [ground(), power("VCC"), analog("AOUT")],
    signals: [sig("AOUT", "analog", 15, 35)],
    controls: [{ id: "moisture", label: "Soil moisture (%)", min: 0, max: 100, step: 1, value: 50 }],
    blocks: [num("moisture", "soil moisture (%)", "%"), bool("dry", "soil is dry?")],
    analog: { input: "moisture", soil: true },
  },
  "rain-sensor": {
    ...base, key: "rain", name: "Rain sensor", short: "Rain",
    explain: "Detects water drops on its plate and tells the robot how wet the plate is.",
    safety: `${dual} Connect the rain plate to the two-pin side of the comparator module with the supplied wires. Disconnect power when the sensor is not in use to reduce corrosion. ${check}`,
    pins: module4(), signals: [sig("AO", "analog", 16, 36)],
    controls: [{ id: "rain", label: "Rain (%)", min: 0, max: 100, step: 1, value: 0 }],
    blocks: [num("rain", "rain level (%)", "%"), bool("raining", "is it raining?")],
    analog: { input: "rain", inverted: true },
  },
  "mq2-gas": {
    ...base, key: "gas", name: "MQ-2 gas and smoke sensor (learning tool)", short: "MQ-2",
    explain: `Measures relative changes in gas and smoke. ${learning}`,
    safety: `${learning} Use a separate 5 V supply because the heater gets warm and uses about 150 mA; join the grounds. On ESP32, connect AO through a voltage divider: 1 kΩ from AO to the ESP32 pin and 2 kΩ from that pin to GND. Let it warm up, and do not touch the metal can while it is hot. ${check}`,
    dualVoltage: false, externalPower: true, power: "Separate 5 V (about 150 mA)",
    pins: module4(["VCC", "GND", "DO", "AO"]),
    signals: [sig("AO", "analog", 17, 39)],
    controls: [{ id: "gas", label: "Gas and smoke (%)", min: 0, max: 100, step: 1, value: 10 }],
    blocks: [num("gas", "gas level (%)", "%"), bool("detected", "gas or smoke detected?")],
    analog: { input: "gas" },
  },
  "sound-sensor": {
    ...base, key: "sound", name: "Sound sensor", short: "Sound",
    explain: "Listens with a small microphone and measures how loud the sound is.",
    safety: `${dual} This model shows a KY-038 sound module with pins AO, G (ground), + (power) and DO. Other sound modules may use a different order. ${check}`,
    pins: [analog("AO"), ground("G"), power("+"), unused("DO")], signals: [sig("AO", "analog", 18, 32)],
    controls: [{ id: "sound", label: "Sound level (%)", min: 0, max: 100, step: 1, value: 10 }],
    blocks: [num("sound", "sound level (%)", "%"), bool("loud", "loud sound?")],
    analog: { input: "sound", sound: true },
  },
  "flame-sensor": {
    ...base, key: "flame", name: "Flame sensor (learning tool)", short: "Flame",
    explain: `Detects infrared light, such as the light from a flame or a TV remote. ${learning}`,
    safety: `${learning} ${dual} Test with a TV remote or the simulation. Ask an adult before using any real flame. ${check}`,
    pins: module4(), signals: [sig("AO", "analog", 19, 33)],
    controls: [{ id: "flame", label: "Infrared level (%)", min: 0, max: 100, step: 1, value: 0 }],
    blocks: [num("flame", "infrared level (%)", "%"), bool("detected", "flame detected?")],
    analog: { input: "flame", inverted: true },
  },
  "ttp223-touch": {
    ...base, key: "touch", name: "TTP223 touch sensor", short: "Touch",
    explain: "A touch button that turns on while a finger touches its pad.",
    safety: `${dual} The default setting sends HIGH while touched. Leave the solder jumpers on the back unchanged. ${check}`,
    pins: [digital("SIG"), power("VCC"), ground()],
    signals: [sig("SIG", "digital", 4, 14)],
    controls: [{ id: "touch", label: "Touch pad", toggle: ["Not touched", "Touched"], value: 0 }],
    blocks: [bool("touched", "is touched?")],
  },
  mpu6050: {
    ...base, key: "mpu", name: "MPU6050 accelerometer and gyroscope", short: "MPU6050",
    explain: "Measures acceleration and turning in three directions, and how much the robot is tilted.",
    safety: `Power it from 3.3 V. Uno and Nano use A4 (SDA) and A5 (SCL); connect them through a bidirectional I2C level shifter. ESP32 uses GPIO 21 (SDA) and GPIO 22 (SCL) directly. Connect AD0 to GND for address 0x68, or to 3.3 V for a second sensor at 0x69. ${check}`,
    volts: 3.3, outputVolts: 3.3, only33: true, power: "3.3 V",
    pins: [power("VCC"), ground(), digital("SCL"), digital("SDA"), unused("XDA"), unused("XCL"), ground("AD0"), unused("INT")],
    signals: [sig("SDA", "i2c", 18, 21), sig("SCL", "i2c", 19, 22)],
    controls: [
      { id: "pitch", label: "Pitch (°)", min: -90, max: 90, step: 1, value: 0 },
      { id: "roll", label: "Roll (°)", min: -180, max: 180, step: 1, value: 0 },
      { id: "turn", label: "Turning speed (°/s)", min: -250, max: 250, step: 1, value: 0 },
    ],
    blocks: [
      num("pitch", "pitch (°)", "°"), num("roll", "roll (°)", "°"),
      num("ax", "acceleration X (g)", "g"), num("ay", "acceleration Y (g)", "g"), num("az", "acceleration Z (g)", "g"),
      num("gx", "gyroscope X (°/s)", "°/s"), num("gy", "gyroscope Y (°/s)", "°/s"), num("gz", "gyroscope Z (°/s)", "°/s"),
      bool("tilted", "is tilted?"),
    ],
  },
};

export function envPinProblem(board, pin, part, pinName) {
  const d = ENV_SENSOR_DEFS[part];
  if (!d) return "";
  const s = d.signals.find((x) => x.pin.toUpperCase() === String(pinName).toUpperCase());
  if (!s) return "";
  pin = Number(pin);
  const esp = board === "esp32";
  if (s.kind === "analog") {
    const ok = esp ? [32, 33, 34, 35, 36, 39] : [14, 15, 16, 17, 18, 19];
    if (!ok.includes(pin)) return esp
      ? `${d.short} needs an analogue pin: 32, 33, 34, 35, 36 or 39. These also work while Wi-Fi is on.`
      : `${d.short} needs an analogue pin from A0 to A5.`;
  }
  if (s.kind === "dht" && esp && pin >= 34)
    return `${d.short} needs a pin that can send and receive. ESP32 pin ${pin} can only read signals.`;
  if (s.kind === "i2c") {
    const want = s.preferred[esp ? "esp32" : "uno"];
    if (pin !== want) return `${d.short} ${s.pin} uses ${esp ? "GPIO " + want : "A" + (want - 14)} on this board.`;
  }
  return "";
}
