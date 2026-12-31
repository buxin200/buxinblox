import { S, on, wait, foreverProgram, pins, iff } from "./helpers.js";

export default {
  id: "night-light",
  title: "Automatic Night Light",
  difficulty: "Easy",
  minutes: 15,
  description: "Turn on a bedroom light when it gets dark.",
  goal: "Use a light sensor to switch on an LED at night and off during the day.",
  challenge: "Use the light (%) block to turn the LED on when the light is below 50%.",
  parts: ["ldr", "led"],
  colour: "yellow",
  pins: { ...pins("ldr", 14, 34), ...pins("led", 8, 23) },
  controls: [{ id: "light", label: "Light (%)", min: 0, max: 100, value: 80, sensor: "ldr", key: "light" }],
  actions: [
    { id: "day", label: "Make it day", set: { light: 80 } },
    { id: "night", label: "Make it night", set: { light: 10 } },
  ],
  program: () => foreverProgram([
    iff(S("ldr", "dark"), [on("led", true)], [on("led", false)]),
    wait(0.2),
  ]),
  steps: [
    "Disconnect USB and place the controller, LDR module and LED on the table.",
    "Connect the LDR to power and GND, and connect its AO pin to the pin in the pin table. On ESP32, power the LDR from 3.3 V.",
    "Connect the LED's long leg through a 220 Ω resistor to its pin, and its short leg to GND.",
    "Point the LDR away from the LED so the LED does not switch itself off.",
    "Connect USB and upload. Cover the LDR with your hand to test the night light.",
  ],
};
