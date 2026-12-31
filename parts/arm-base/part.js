export default {
  "id": "arm-base",
  "name": "Robot arm base",
  "category": "structure",
  "explain": "A round steel base that holds the robot arm, control board and wiring.",
  "safety": [
    "Place the arm on a flat, stable surface."
  ],
  "blocks": [],
  "power": {},
  "pins": [],
  "mounts": [
    {
      "id": "board",
      "label": "Board",
      "position": [
        0,
        0.4,
        -1.13
      ],
      "accepts": [
        "board-uno",
        "board-nano",
        "board-esp32"
      ]
    },
    {
      "id": "turntable",
      "label": "Base turntable",
      "position": [
        0,
        0.5,
        0
      ],
      "accepts": [
        "arm-turntable"
      ],
      "preferred": {
        "uno": 3,
        "esp32": 25
      }
    },
    {
      "id": "shoulder",
      "label": "Upper arm",
      "position": [
        0,
        2.2,
        0
      ],
      "accepts": [
        "arm-upper"
      ],
      "preferred": {
        "uno": 5,
        "esp32": 26
      }
    },
    {
      "id": "elbow",
      "label": "Forearm",
      "position": [
        0,
        3.6,
        1.2
      ],
      "accepts": [
        "arm-forearm"
      ],
      "preferred": {
        "uno": 6,
        "esp32": 27
      }
    },
    {
      "id": "wrist",
      "label": "Wrist",
      "position": [
        0,
        3.8,
        2.4
      ],
      "accepts": [
        "arm-wrist"
      ],
      "preferred": {
        "uno": 9,
        "esp32": 32
      }
    },
    {
      "id": "gripper",
      "label": "Gripper",
      "position": [
        0,
        3.4,
        3
      ],
      "accepts": [
        "arm-gripper"
      ],
      "preferred": {
        "uno": 10,
        "esp32": 33
      }
    },
    {
      "id": "power-light",
      "label": "Power light",
      "position": [
        0.36,
        0.42,
        -1.13
      ],
      "accepts": [
        "arm-power-light"
      ],
      "preferred": {
        "uno": 13,
        "esp32": 4
      }
    },
    {
      "id": "power",
      "label": "Servo power supply",
      "position": [
        -2.5,
        0,
        -0.5
      ],
      "accepts": [
        "servo-power"
      ]
    },
    {
      "id": "front-distance",
      "label": "Distance sensor",
      "position": [
        -1.05,
        0.34,
        -0.25
      ],
      "accepts": [
        "ultrasonic"
      ]
    },
    {
      "id": "extra-light",
      "label": "Extra light",
      "position": [
        -1,
        0.4,
        1
      ],
      "accepts": [
        "led"
      ],
      "preferred": {
        "uno": 12,
        "esp32": 18
      }
    },
    {"id": "center-line", "label": "TCRT5000 line sensor stand", "position": [1.4, 0, 1.5], "accepts": ["tcrt5000"]},
    {"id": "front-ir", "label": "IR obstacle sensor stand", "position": [1.4, 0, 0.6], "accepts": ["ir-obstacle"]},
    {"id": "lidar", "label": "Lidar stand", "position": [1.8, 0, -0.8], "accepts": ["rplidar-a1"]},
    {"id": "camera", "label": "Camera stand", "position": [1.4, 0, 2.4], "accepts": ["esp32-cam"]},
    {"id": "env-ldr", "label": "LDR light sensor stand", "position": [-1.8, 0, 2.6], "accepts": ["ldr"]},
    {"id": "env-dht11", "label": "DHT11 sensor stand", "position": [-1.8, 0, 1.5], "accepts": ["dht11"]},
    {"id": "env-hc-sr501", "label": "PIR motion sensor stand", "position": [-1.8, 0, 0.4], "accepts": ["hc-sr501"]},
    {"id": "env-soil-moisture", "label": "Soil moisture probe stand", "position": [-1.8, 0, -0.7], "accepts": ["soil-moisture"]},
    {"id": "env-rain-sensor", "label": "Rain sensor stand", "position": [-1.8, 0, -2.0], "accepts": ["rain-sensor"]},
    {"id": "env-mq2-gas", "label": "MQ-2 gas sensor stand", "position": [2.7, 0, 2.6], "accepts": ["mq2-gas"]},
    {"id": "env-sound-sensor", "label": "Sound sensor stand", "position": [2.7, 0, 1.5], "accepts": ["sound-sensor"]},
    {"id": "env-flame-sensor", "label": "Flame sensor stand", "position": [2.7, 0, 0.4], "accepts": ["flame-sensor"]},
    {"id": "env-ttp223-touch", "label": "Touch sensor stand", "position": [2.7, 0, -0.7], "accepts": ["ttp223-touch"]},
    {"id": "env-mpu6050", "label": "MPU6050 motion sensor stand", "position": [2.7, 0, -2.0], "accepts": ["mpu6050"]},
    { "id": "elec-breadboard", "label": "Breadboard stand", "position": [-2.6, 0, 4.0], "accepts": ["breadboard"] },
    { "id": "elec-button", "label": "Push button stand", "position": [2.4, 0, 4.0], "accepts": ["button"] },
    { "id": "elec-buzzer", "label": "Buzzer stand", "position": [-2.6, 0, 5.0], "accepts": ["buzzer"] },
    { "id": "elec-lcd", "label": "LCD stand", "position": [-1.0, 0, 4.0], "accepts": ["lcd"] },
    { "id": "elec-led", "label": "Standalone LED stand", "position": [-1.8, 0, 5.0], "accepts": ["led"] },
    { "id": "elec-pot", "label": "Potentiometer stand", "position": [-1.0, 0, 5.0], "accepts": ["pot"] },
    { "id": "elec-relay", "label": "Relay stand", "position": [0.4, 0, 4.0], "accepts": ["relay"] },
    { "id": "elec-resistor", "label": "Resistor circuit stand", "position": [-0.2, 0, 5.0], "accepts": ["resistor"] },
    { "id": "elec-servo", "label": "SG90 servo stand", "position": [1.5, 0, 4.0], "accepts": ["servo"] },
    { "id": "elec-switch", "label": "Toggle switch stand", "position": [0.6, 0, 5.0], "accepts": ["switch"] },
    {"id": "radar", "label": "Rear motion radar stand", "position": [-0.2, 0, -2.3], "accepts": ["rcwl-0516"], "facing": "back"}
  ],
  "needs": [],
  "hasModel": true,
  "builder": {
    "role": "base",
    "world": "arm-table"
  },
  "version": 1
};
