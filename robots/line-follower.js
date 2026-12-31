const pins = (uno, esp32) => ({ uno, nano: uno, nanoold: uno, esp32 });

export default {
  id: "line-follower",
  name: "Line Follower Robot",
  explain: "A four-wheel robot that looks down and follows a black line.",
  version: 1,
  parts: [
    { id: "chassis", part: "robot-car" },
    { id: "board", part: "board-uno", role: "board", mount: { on: "chassis", point: "board" } },
    { id: "left-motor", part: "dc-motor", side: "left", mount: { on: "chassis", point: "left-motor" } },
    { id: "right-motor", part: "dc-motor", side: "right", mount: { on: "chassis", point: "right-motor" } },
    { id: "driver", part: "l298n", mount: { on: "chassis", point: "driver" } },
    { id: "battery", part: "battery-pack", mount: { on: "chassis", point: "battery" } },
    { id: "left-sensor", part: "ir-line", side: "left", mount: { on: "chassis", point: "left-sensor" } },
    { id: "right-sensor", part: "ir-line", side: "right", mount: { on: "chassis", point: "right-sensor" } },
  ],
  connections: [
    { setting: "ena", label: "ENA (left motor speed)", part: "L298N ENA", from: "board", to: "driver.ena", pins: pins(5, 25) },
    { setting: "in1", label: "IN1 (left motor)", part: "L298N IN1", from: "board", to: "driver.in1", pins: pins(8, 26) },
    { setting: "in2", label: "IN2 (left motor)", part: "L298N IN2", from: "board", to: "driver.in2", pins: pins(9, 27) },
    { setting: "enb", label: "ENB (right motor speed)", part: "L298N ENB", from: "board", to: "driver.enb", pins: pins(6, 32) },
    { setting: "in3", label: "IN3 (right motor)", part: "L298N IN3", from: "board", to: "driver.in3", pins: pins(10, 33) },
    { setting: "in4", label: "IN4 (right motor)", part: "L298N IN4", from: "board", to: "driver.in4", pins: pins(11, 13) },
    { setting: "left", label: "Left sensor pin", part: "Left IR sensor OUT", from: "board", to: "left-sensor.out", pins: pins(2, 18) },
    { setting: "right", label: "Right sensor pin", part: "Right IR sensor OUT", from: "board", to: "right-sensor.out", pins: pins(3, 19) },
  ],
};
