export default {
  "id": "arm-gripper",
  "name": "Gripper",
  "category": "motors",
  "explain": "Two jaws that open and close.",
  "safety": [
    "Keep fingers away from moving joints and the gripper.",
    "Disconnect power before changing wires.",
    "Power servos from a separate 5?6 V supply rated at least 5 A, with ground shared with the board."
  ],
  "blocks": [
    "open gripper",
    "close gripper",
    "open gripper to percent",
    "move arm to starting position",
    "set arm speed"
  ],
  "power": {
    "volts": 5,
    "maxVolts": 6,
    "supply": "Separate 5?6 V supply, at least 5 A"
  },
  "pins": [
    {
      "name": "signal",
      "kind": "digital",
      "required": true,
      "label": "Signal (orange or yellow)"
    },
    {
      "name": "plus",
      "kind": "power",
      "label": "Power (red)"
    },
    {
      "name": "gnd",
      "kind": "ground",
      "label": "Ground (brown)"
    }
  ],
  "mounts": [],
  "needs": [
    "servoPower"
  ],
  "hasModel": true,
  "builder": {
    "role": "servo",
    "joint": "gripper",
    "nativeBase": "arm-base",
    "signals": [
      {
        "pin": "signal",
        "kind": "digital",
        "direction": "output"
      }
    ]
  },
  "version": 1
};
