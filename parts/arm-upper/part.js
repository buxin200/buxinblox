export default {
  "id": "arm-upper",
  "name": "Upper arm",
  "category": "motors",
  "explain": "The orange upper arm, moved by the shoulder servo.",
  "safety": [
    "Keep fingers away from moving joints and the gripper.",
    "Disconnect power before changing wires.",
    "Power servos from a separate 5?6 V supply rated at least 5 A, with ground shared with the board."
  ],
  "blocks": [
    "move shoulder to degrees",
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
    "joint": "shoulder",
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
