// Data for the extra sensors. Ranges are in centimetres.
import { ENV_SENSOR_DEFS } from "./environment-sensor-defs.js";
const power = (name, kind) => ({ name, kind });
const signal = (name) => ({ name, kind: "digital" });
const unused = (name) => ({ name, kind: "unused" });

export const SENSOR_DEFS = {
  tcrt5000: {
    key: "tcrt",
    name: "TCRT5000 line sensor",
    short: "TCRT5000",
    explain: "A sensor that looks down at the floor. It tells the robot whether it is over a black line or a light floor.",
    safety: "Use 3.3 V on ESP32 so its input never gets 5 V. Turn the small screw to adjust it, and check the printed pin names on your module.",
    volts: 5,
    outputVolts: 5,
    dualVoltage: true,
    power: "3.3–5 V (3.3 V on ESP32)",
    pins: [power("VCC", "power"), power("GND", "ground"), signal("DO"), unused("AO")],
    signals: [{ pin: "DO", kind: "digital", direction: "input", preferred: { uno: 14, esp32: 34 } }],
    range: [1.5, 20],
    down: true,
    blocks: [{ id: "black", kind: "boolean", label: "line is black?" }],
    tests: [["auto", "Real floor"], ["black", "Black line"], ["white", "Light floor"]],
  },
  "ir-obstacle": {
    key: "ir",
    name: "IR obstacle sensor",
    short: "IR obstacle",
    explain: "Sends out invisible light and tells the robot when something is closer than about 10 cm.",
    safety: "Use 3.3 V on ESP32 so its input never gets 5 V. Turn the small screw to change the distance.",
    volts: 5,
    outputVolts: 5,
    dualVoltage: true,
    power: "3.3–5 V (3.3 V on ESP32)",
    pins: [power("VCC", "power"), power("GND", "ground"), signal("OUT")],
    signals: [{ pin: "OUT", kind: "digital", direction: "input", preferred: { uno: 15, esp32: 35 } }],
    range: [10, 17],
    blocks: [{ id: "near", kind: "boolean", label: "something near?" }],
    tests: [["auto", "Real world"], ["near", "Something near"], ["clear", "Clear"]],
  },
  "rplidar-a1": {
    key: "lidar",
    name: "RPLIDAR A1",
    short: "RPLIDAR",
    explain: "A spinning laser that measures distance in every direction, from 15 cm to 12 m. It needs a classic ESP32.",
    safety: "Use a separate 5 V supply of at least 1 A and join its ground to the ESP32 ground. Uno and Nano cannot run this sensor.",
    volts: 5,
    outputVolts: 3.3,
    externalPower: true,
    espOnly: true,
    power: "Separate 5 V, at least 1 A",
    // Slamtec development kit connector P1 to P7.
    pins: [
      power("VMOTO", "power"), signal("MOTOCTL"), power("GND_M", "ground"), power("V5", "power"),
      signal("TX"), signal("RX"), power("GND", "ground"),
    ],
    signals: [
      { pin: "TX", kind: "digital", direction: "input", espOnly: true, preferred: { esp32: 16 } },
      { pin: "RX", kind: "digital", direction: "output", espOnly: true, preferred: { esp32: 17 } },
      { pin: "MOTOCTL", kind: "digital", direction: "output", espOnly: true, preferred: { esp32: 25 } },
    ],
    range: [1200, 180],
    blocks: [
      { id: "front", kind: "number", label: "distance front (cm)" },
      { id: "right", kind: "number", label: "distance right (cm)" },
      { id: "left", kind: "number", label: "distance left (cm)" },
    ],
    tests: [["auto", "Real world"], ["number", "Test distance"]],
  },
  "esp32-cam": {
    key: "cam",
    name: "ESP32-CAM camera",
    short: "Camera",
    explain: "A camera with its own small computer. It sends pictures over Wi-Fi to a phone or computer.",
    safety: "Use a 5 V supply of at least 1 A and join its ground to the board ground. Upload its own program with a USB adapter. Connect IO0 to GND only while uploading.",
    volts: 5,
    outputVolts: 3.3,
    externalPower: true,
    power: "Separate 5 V, at least 1 A",
    pins: [power("5V", "power"), power("GND", "ground"), unused("U0T"), unused("U0R"), unused("IO0")],
    signals: [],
    range: [20, 30],
    blocks: [{ id: "show", kind: "statement", label: "show camera view" }, { id: "hide", kind: "statement", label: "hide camera view" }],
    tests: [],
  },
  "rcwl-0516": {
    key: "radar",
    name: "RCWL-0516 radar",
    short: "Motion radar",
    explain: "Detects movement within about 5 m. It cannot measure distance.",
    safety: "Power it from 5 V on VIN. Its 3V3 pin is an output: leave it unconnected. Keep the robot still while checking for movement.",
    volts: 5,
    outputVolts: 3.3,
    power: "4–28 V (use 5 V)",
    pins: [unused("3V3"), power("GND", "ground"), signal("OUT"), power("VIN", "power"), unused("CDS")],
    signals: [{ pin: "OUT", kind: "digital", direction: "input", preferred: { uno: 16, esp32: 39 } }],
    range: [500, 180],
    blocks: [{ id: "motion", kind: "boolean", label: "motion detected?" }],
    tests: [["auto", "Real world"], ["motion", "Motion"], ["still", "No motion"]],
  },
};

Object.assign(SENSOR_DEFS, ENV_SENSOR_DEFS);

export const EXTRA_SENSORS = Object.keys(SENSOR_DEFS);
export const isExtraSensor = (id) => Object.prototype.hasOwnProperty.call(SENSOR_DEFS, id);

export function sensorPart(id) {
  const d = SENSOR_DEFS[id];
  return {
    id,
    name: d.name,
    category: "sensors",
    explain: d.explain,
    safety: [d.safety],
    blocks: d.blocks.map((b) => b.label),
    version: 1,
    power: { volts: d.volts, outputVolts: d.outputVolts },
    pins: d.pins,
    mounts: [{ id: "bracket", label: "Mounting bracket", position: [0, 0, 0] }],
    needs: [],
    hasModel: true,
    builder: {
      role: "extra-sensor",
      nativeBase: "robot-car",
      place: "mount",
      signals: d.signals,
    },
  };
}
