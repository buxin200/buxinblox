import { on, wait, foreverProgram, pins } from "./helpers.js";

export default {
  id: "blinking-led",
  title: "Blinking LED",
  difficulty: "Easy",
  minutes: 10,
  description: "Make a light turn on and off again and again.",
  goal: "Blink an LED safely through a 220 Ω resistor.",
  challenge: "Change both wait blocks to 0.25 seconds to make the LED blink faster.",
  parts: ["led"],
  pins: pins("led", 8, 23),
  controls: [{ id: "room", label: "Room light (%)", min: 0, max: 100, value: 70 }],
  program: () => foreverProgram([on("led", true), wait(0.5), on("led", false), wait(0.5)]),
  steps: [
    "Place the controller board on the desk and keep the USB cable unplugged.",
    "Connect the long leg of the LED to the 220 Ω resistor, and connect the other end of the resistor to the pin in the pin table.",
    "Connect the short leg of the LED to GND.",
    "Plug in the USB cable, upload the program and watch the LED blink.",
  ],
};
