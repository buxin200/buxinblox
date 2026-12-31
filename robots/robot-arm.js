export default {
  "id": "robot-arm",
  "name": "Robot Arm",
  "explain": "A desktop arm with five servos and a gripper.",
  "version": 1,
  "parts": [
    {
      "id": "board",
      "part": "board-uno",
      "role": "board",
      "mount": {
        "on": "deck",
        "point": "board"
      }
    },
    {
      "id": "deck",
      "part": "arm-base"
    },
    {
      "id": "turntable",
      "part": "arm-turntable",
      "mount": {
        "on": "deck",
        "point": "turntable"
      }
    },
    {
      "id": "shoulder",
      "part": "arm-upper",
      "mount": {
        "on": "deck",
        "point": "shoulder"
      }
    },
    {
      "id": "elbow",
      "part": "arm-forearm",
      "mount": {
        "on": "deck",
        "point": "elbow"
      }
    },
    {
      "id": "wrist",
      "part": "arm-wrist",
      "mount": {
        "on": "deck",
        "point": "wrist"
      }
    },
    {
      "id": "gripper",
      "part": "arm-gripper",
      "mount": {
        "on": "deck",
        "point": "gripper"
      }
    },
    {
      "id": "power-light",
      "part": "arm-power-light",
      "mount": {
        "on": "deck",
        "point": "power-light"
      }
    },
    {
      "id": "power",
      "part": "servo-power",
      "mount": {
        "on": "deck",
        "point": "power"
      }
    }
  ],
  "connections": [
    {
      "setting": "base",
      "label": "Base servo pin",
      "from": "board",
      "to": "turntable.signal",
      "pins": {
        "uno": 3,
        "nano": 3,
        "nanoold": 3,
        "esp32": 25
      }
    },
    {
      "setting": "shoulder",
      "label": "Shoulder servo pin",
      "from": "board",
      "to": "shoulder.signal",
      "pins": {
        "uno": 5,
        "nano": 5,
        "nanoold": 5,
        "esp32": 26
      }
    },
    {
      "setting": "elbow",
      "label": "Elbow servo pin",
      "from": "board",
      "to": "elbow.signal",
      "pins": {
        "uno": 6,
        "nano": 6,
        "nanoold": 6,
        "esp32": 27
      }
    },
    {
      "setting": "wrist",
      "label": "Wrist servo pin",
      "from": "board",
      "to": "wrist.signal",
      "pins": {
        "uno": 9,
        "nano": 9,
        "nanoold": 9,
        "esp32": 32
      }
    },
    {
      "setting": "gripper",
      "label": "Gripper servo pin",
      "from": "board",
      "to": "gripper.signal",
      "pins": {
        "uno": 10,
        "nano": 10,
        "nanoold": 10,
        "esp32": 33
      }
    },
    {
      "setting": "powerLight",
      "label": "Power light pin",
      "from": "board",
      "to": "power-light.in",
      "pins": {
        "uno": 13,
        "nano": 13,
        "nanoold": 13,
        "esp32": 4
      }
    }
  ]
};
