import { button, lamp, on, wait, foreverProgram, pins, iff } from "./helpers.js";

const show = (colour) => [
  ...["red", "yellow", "green"].filter((c) => c !== colour).map((c) => lamp(c, false)),
  lamp(colour, true),
];

export default {
  id: "pedestrian-crossing",
  title: "Pedestrian Crossing",
  difficulty: "Easy",
  minutes: 15,
  description: "Press a button to stop the cars and cross the road.",
  goal: "Stop cars with red, yellow and green lights and beep while people cross.",
  challenge: "Give people more time to cross by changing the 4-second wait to 6 seconds.",
  parts: ["traffic-light-pole", "button", "buzzer"],
  pins: {
    "red.in": [12, 25],
    "yellow.in": [11, 26],
    "green.in": [10, 27],
    ...pins("button", 2, 18),
    ...pins("buzzer", 3, 19),
  },
  controls: [
    { id: "button", label: "Press crossing button", type: "press", value: 0, input: "button" },
    { id: "person", label: "Pedestrian position", min: 0, max: 100, value: 0 },
  ],
  program: () => foreverProgram([
    iff(button(), [
      ...show("yellow"), wait(1),
      ...show("red"),
      on("buzzer", true), wait(0.5), on("buzzer", false),
      wait(4),
      ...show("green"),
    ], [
      ...show("green"), on("buzzer", false), wait(0.1),
    ]),
  ]),
  safety: ["This is a classroom model. Always follow the real traffic lights on a road."],
  steps: [
    "Stand the traffic light pole beside a model road with a striped crossing.",
    "Connect the red, yellow and green LEDs to the pins in the pin table, each through its own 220 Ω resistor. Connect their short legs to GND.",
    "Connect one side of the push button to its pin and the other side to GND.",
    "Connect the buzzer through the transistor as shown in the wiring diagram.",
    "Connect USB, upload the program and press the button to test the crossing.",
  ],
};
