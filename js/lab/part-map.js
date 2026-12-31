// The one list that joins each lab part to its BuxinBlox component.
// Every view uses these pins: breadboard, symbols, PCB, 3D, blocks and Arduino code.
//
// pins: lab name -> [pin name on the 3D model, x, z] in millimetres from the part's first pin, seen from above.
//       x points right and z points towards the student.
// turn: how far the model turns about its upright axis, in degrees.
// body: the space the model takes on the table. box: the case that the breadboard view draws.
export const HOLE = 16; // Breadboard hole spacing in drawing units.
export const PX = HOLE / 2.54; // Drawing units in one millimetre.
const H = 2.54;

const row = (names, step = H) => Object.fromEntries(names.map(([n, model], i) => [n, [model || n, i * step, 0]]));
const column = (names, x, z = 0) => names.map(([n, model], i) => [n, [model || n, x, z + i * H]]);
const line = (names, x, z) => names.map(([n, model], i) => [n, [model || n, x + i * H, z]]);
const list = (text) => text.split(" ").map((s) => s.split("="));

export const PART_MAP = {
  led: { component: "led", file: "detail.js", plug: true, sink: 6, pins: row([["A", "Anode (+)"], ["K", "Cathode (-)"]]) },
  res: { component: "resistor", file: "detail.js", plug: true, sink: 4, pins: row([["1", "Lead 1"], ["2", "Lead 2"]], 4 * H) },
  btn: {
    component: "button", plug: true, sink: 3,
    pins: { 1: ["A2", 0, 0], 2: ["B2", 3 * H, 0], "1b": ["A1", 0, -2 * H], "2b": ["B1", 3 * H, -2 * H] },
  },
  buz: { component: "buzzer", plug: true, sink: 4.5, pins: row([["+", "+ (positive)"], ["-", "- (negative)"]], 3 * H) },
  pot: { component: "pot", plug: true, sink: 5, pins: row([["1", "End 1 (GND)"], ["W", "Wiper (signal)"], ["2", "End 2 (VCC)"]], 2 * H) },
  sw: { component: "switch", plug: true, sink: 4, pins: row([["1", "1 (ON side)"], ["2", "COM"], ["3", "3 (OFF side)"]], 2 * H) },
  npn: { component: "npn", plug: true, sink: 3, pins: row([["E", "Emitter"], ["B", "Base"], ["C", "Collector"]]) },
  diode: { component: "diode", plug: true, sink: 4, pins: row([["A", "Anode"], ["K", "Cathode"]], 3 * H) },
  cap: { component: "capacitor", plug: true, sink: 5, pins: row([["+"], ["-", "−"]]) },
  ldr: { component: "photoresistor", plug: true, sink: 4, pins: row([["1", "Leg 1"], ["2", "Leg 2"]]) },
  ntc: { component: "thermistor", plug: true, sink: 4, pins: row([["1", "Leg 1"], ["2", "Leg 2"]]) },
  rgb: { component: "rgb-led", plug: true, sink: 4, pins: row([["R", "Red"], ["C", "Common −"], ["G", "Green"], ["B", "Blue"]]) },

  bat: {
    component: "battery-4aa", home: [150, 130], body: [-74.6, -20.4, 0.3, 41.7], box: [-74.6, -20.3, -10.6, 41.6],
    pins: { "+": ["+", 0, 0], "-": ["−", 0, 21.31] },
  },
  bat9: {
    component: "battery-9v", body: [-12, -0.3, 14.5, 60.7], box: [-12, 10.5, 14.5, 60.6],
    pins: { "+": ["+", 0, 0], "-": ["−", 2.43, 0] },
  },
  motor: {
    component: "dc-motor", file: "detail.js", body: [-11.5, 0, 44, 60.5], box: [-11, 25, 19, 55],
    pins: { "+": ["Terminal +", 0, 0], "-": ["Terminal −", 8, 0] },
  },
  vib: {
    component: "vibration-motor", body: [-0.6, -0.2, 6.6, 29.7], box: [-0.6, 9, 6.5, 24],
    pins: { "+": ["+", 0, 0], "-": ["−", 5.86, 0] },
  },
  fan: {
    component: "dc-fan", body: [-16, -0.1, 24, 51], box: [-16, 11, 24, 51],
    pins: { "+": ["+", 0, 0], "-": ["−", 8, 0] },
  },
  pump: {
    component: "water-pump", body: [-8.4, -0.2, 16.4, 44.7], box: [-8.4, 12, 16.4, 44.6],
    pins: { "+": ["+", 0, 0], "-": ["−", 8, 0] },
  },
  servo: {
    component: "servo", turn: -90, body: [-8.7, 0, 3.5, 57.8], box: [-8.7, 23, 3.5, 46],
    pins: { GND: ["GND (brown)", 0, 0], VCC: ["5V (red)", -2.6, 0], SIG: ["Signal (orange)", -5.2, 0] },
  },
  l298: {
    component: "l298n", file: "detail.js", turn: 180, body: [-36.6, -0.1, 6.5, 43], box: [-36.5, -0.1, 6.5, 42.9],
    pins: {
      "12V": ["12V", 0, 0], GND: ["GND", -5, 0],
      IN1: ["IN1", -22.54, 3.4], IN2: ["IN2", -25.08, 3.4], IN3: ["IN3", -27.62, 3.4], IN4: ["IN4", -30.16, 3.4],
      OUT1: ["OUT1", 6.4, 20.9], OUT2: ["OUT2", 6.4, 15.9], OUT3: ["OUT3", -36.4, 15.9], OUT4: ["OUT4", -36.4, 20.9],
    },
  },
  relay: {
    component: "relay", body: [-0.5, -10.5, 55, 15.6], box: [5, -10.4, 55, 15.5],
    pins: {
      VCC: ["VCC", 0, 0], GND: ["GND", 0, H], IN: ["IN", 0, 2 * H],
      COM: ["COM", 54.1, 2.54], NO: ["NO", 54.1, -2.46], NC: ["NC", 54.1, 7.54],
    },
  },
  lcd: {
    component: "lcd", body: [0, -8.2, 86.5, 27.8], box: [6.5, -8.2, 86.5, 27.8],
    pins: Object.fromEntries(column(list("GND VCC SDA SCL"), 0)),
  },

  sonar: { component: "ultrasonic", plug: true, sensor: true, body: [-18.7, 0, 26.4, 23.5], box: [-18.7, 8, 26.3, 23.5], pins: row(list("VCC TRIG=Trig ECHO=Echo GND")) },
  dht: { component: "dht11", plug: true, sensor: true, body: [-4, -0.5, 9.1, 36], box: [-3.96, 7, 9.04, 36], pins: row(list("VCC DATA GND")) },
  pir: { component: "hc-sr501", plug: true, sensor: true, body: [-13.5, -0.5, 18.6, 26.5], box: [-13.46, 9, 18.54, 26.5], pins: row(list("VCC OUT GND")) },
  ir: { component: "ir-obstacle", plug: true, sensor: true, body: [-4.5, -0.5, 9.6, 42], box: [-4.46, 7, 9.54, 42], pins: row(list("VCC GND OUT")) },
  gas: { component: "mq2-gas", plug: true, sensor: true, body: [-7.2, -0.5, 14.9, 40], box: [-7.19, 7, 14.81, 40], pins: row(list("VCC GND DO AO")) },
  soil: { component: "soil-moisture", plug: true, sensor: true, lies: true, body: [-9, -1.3, 14.1, 91.5], box: [-8.96, 6, 14.04, 91.4], pins: row(list("GND VCC AO=AOUT")) },
  oled: { component: "oled", plug: true, sensor: true, body: [-9.7, 0, 17.4, 34], box: [-9.69, 7, 17.31, 34], pins: row(list("GND VCC SCL SDA")) },

  esp: {
    component: "board-esp32", board: "esp32", turn: 90, home: [738, 90], body: [-1.4, -8, 26.8, 44.6], box: [-1.4, -8, 26.8, 44.6],
    pins: Object.fromEntries([
      ...column(list("EN VP VN D34 D35 D32 D33 D25 D26 D27 D14 D12 D13 GND VIN"), 0),
      ...column(list("D23 D22 TX0 RX0 D21 D19 D18 D5 TX2 RX2 D4 D2 D15 GND2=GND 3V3"), 25.4),
    ]),
  },
  nano: {
    component: "board-nano", board: "nano", turn: -90, home: [738, 90], body: [-1.4, -5, 16.7, 39.5], box: [-1.37, -4.94, 16.61, 39.45],
    pins: Object.fromEntries([
      ...column(list("D13 3V3 AREF=REF A0 A1 A2 A3 A4 A5 A6 A7 5V RST GND VIN"), 0),
      ...column(list("D12 D11 D10 D9 D8 D7 D6 D5 D4 D3 D2 GND2=GND RST2=RST RX0 TX1"), 15.24),
    ]),
  },
  uno: {
    component: "board-uno", board: "uno", home: [884, 80], body: [-25.4, -2.9, 50, 51.2], box: [-20, -2.87, 49.99, 51.13],
    pins: Object.fromEntries([
      ...line(list("SCL SDA AREF GND3=GND D13=13 D12=12 D11=~11 D10=~10 D9=~9 D8=8"), 0, 0),
      ...line(list("D7=7 D6=~6 D5=~5 D4=4 D3=~3 D2=2 D1=TX→1 D0=RX←0"), 26.92, 0),
      ...line(list("NC IOREF RST=RESET 3V3=3.3V 5V GND GND2=GND VIN"), 9.14, 48.26),
      ...line(list("A0 A1 A2 A3 A4 A5"), 32, 48.26),
    ]),
  },
};

// Pins that are joined inside the part, so they always share one voltage.
export const SAME_PIN = {
  esp: { GND2: "GND" },
  nano: { GND2: "GND", RST2: "RST" },
  uno: { GND2: "GND", GND3: "GND", SDA: "A4", SCL: "A5", IOREF: "5V" },
};

// The printed name of a pin, without the number that tells equal names apart.
export const pinLabel = (type, name) =>
  type === "sw" && name === "2" ? "COM" : type === "btn" ? name.replace("b", "") : name.replace(/^(GND|RST)\d$/, "$1");

// Older lab circuits used other leg spacings. `span` keeps those circuits connected as before.
export function pinsOf(p) {
  const all = Object.entries(PART_MAP[p.type].pins);
  if (p.type === "led" && p.flip) return [{ n: "K", x: 0, y: 0 }, { n: "A", x: HOLE, y: 0 }];
  const pins = all.map(([n, [, x, z]]) => ({ n, x: x * PX, y: z * PX }));
  if (p.span) pins.forEach((q, i) => { q.x = i * p.span * HOLE; });
  return p.two ? pins.slice(0, 2) : pins;
}

export const toMillimetres = (x, y) => [(x - 440) / PX, (y - 216) / PX]; // From the middle of the breadboard.