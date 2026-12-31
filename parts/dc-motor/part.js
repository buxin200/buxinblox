export default {
  id: "dc-motor",
  name: "DC motors and wheels",
  category: "motors",
  explain: "Two motors and wheels for one side of the car, connected in parallel. They must be driven by a motor driver, not wired straight to the board.",
  safety: ["Never connect a motor straight to the board.", "Motors need a driver and their own battery, with GND shared with the board."],
  blocks: ["move forward", "move backward", "turn left", "turn right", "stop", "set motor speed"],
  version: 1,
  power: { volts: 6, supply: "From the motor driver" },
  pins: [
    { name: "a", kind: "motor" },
    { name: "b", kind: "motor" },
  ],
  mounts: [],
  needs: ["driver", "separatePower"],
  hasModel: true,
  builder: { role: "motor", nativeBase: "robot-car" },
};
