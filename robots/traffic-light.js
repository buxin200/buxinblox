const lamp = (colour) => ([
  { id: colour, part: "led", colour, mount: { on: "pole", point: colour } },
  { id: `${colour}-resistor`, part: "resistor", for: colour },
]);

export default {
  id: "traffic-light",
  name: "Traffic light",
  explain: "A pole with red, yellow and green lights that take turns.",
  version: 1,
  parts: [
    { id: "board", part: "board-uno", role: "board" },
    { id: "pole", part: "traffic-light-pole" },
    ...lamp("red"),
    ...lamp("yellow"),
    ...lamp("green"),
  ],
  connections: [
    {
      setting: "red", label: "Red light pin",
      from: "board", to: "red.in",
      pins: { uno: 12, nano: 12, nanoold: 12, esp32: 25 },
    },
    {
      setting: "yellow", label: "Yellow light pin",
      from: "board", to: "yellow.in",
      pins: { uno: 11, nano: 11, nanoold: 11, esp32: 26 },
    },
    {
      setting: "green", label: "Green light pin",
      from: "board", to: "green.in",
      pins: { uno: 10, nano: 10, nanoold: 10, esp32: 27 },
    },
  ],
};
