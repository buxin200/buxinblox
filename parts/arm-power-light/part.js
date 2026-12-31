export default {
  "id": "arm-power-light",
  "name": "Arm power light",
  "category": "outputs",
  "explain": "The green light on the robot arm's control board.",
  "safety": [
    "Use a resistor in series with the LED."
  ],
  "blocks": [
    "turn power light on/off"
  ],
  "power": {
    "volts": 3.3
  },
  "pins": [
    {
      "name": "in",
      "kind": "digital",
      "required": true,
      "label": "Light signal"
    },
    {
      "name": "gnd",
      "kind": "ground",
      "label": "Ground"
    }
  ],
  "mounts": [],
  "needs": [],
  "hasModel": true,
  "builder": {
    "role": "arm-light",
    "viaResistor": true,
    "nativeBase": "arm-base",
    "signals": [
      {
        "pin": "in",
        "kind": "digital",
        "direction": "output"
      }
    ]
  },
  "version": 1
};
