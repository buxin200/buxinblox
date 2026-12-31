export default {
  "id": "servo-power",
  "name": "Servo power supply",
  "category": "power",
  "explain": "A separate regulated 5?6 V power supply rated at least 5 A for the arm servos.",
  "safety": [
    "Keep fingers away from moving joints and the gripper.",
    "Disconnect power before changing wires.",
    "Power servos from a separate 5?6 V supply rated at least 5 A, with ground shared with the board."
  ],
  "blocks": [],
  "power": {
    "volts": 5,
    "maxVolts": 6,
    "amps": 5,
    "supply": "Separate regulated supply"
  },
  "pins": [
    {
      "name": "plus",
      "kind": "power"
    },
    {
      "name": "gnd",
      "kind": "ground"
    }
  ],
  "mounts": [],
  "needs": [],
  "hasModel": true,
  "builder": {
    "role": "power",
    "nativeBase": "arm-base"
  },
  "version": 1
};
