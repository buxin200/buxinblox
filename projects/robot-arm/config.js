// Joint values are degrees; the gripper uses percent open.
export const JOINTS = {
  base: {
    mount: "turntable", part: "arm-turntable", label: "base",
    min: -90, max: 90, initial: 0, reference: 0, scale: 1,
    uno: 3, esp32: 25, calibration: { centre: 90, min: 0, max: 180, reverse: false },
  },
  shoulder: {
    mount: "shoulder", part: "arm-upper", label: "shoulder",
    min: -45, max: 45, initial: -10, reference: 0, scale: 1,
    uno: 5, esp32: 26, calibration: { centre: 90, min: 45, max: 135, reverse: false },
  },
  elbow: {
    mount: "elbow", part: "arm-forearm", label: "elbow",
    min: -30, max: 110, initial: 50, reference: 40, scale: 1,
    uno: 6, esp32: 27, calibration: { centre: 90, min: 20, max: 160, reverse: false },
  },
  wrist: {
    mount: "wrist", part: "arm-wrist", label: "wrist",
    min: -90, max: 90, initial: 40, reference: 0, scale: 1,
    uno: 9, esp32: 32, calibration: { centre: 90, min: 0, max: 180, reverse: false },
  },
  gripper: {
    mount: "gripper", part: "arm-gripper", label: "gripper",
    min: 0, max: 100, initial: 60, reference: 50, scale: 1.8,
    uno: 10, esp32: 33, calibration: { centre: 90, min: 0, max: 180, reverse: false },
  },
};

export const JOINT_KEYS = Object.keys(JOINTS);
export const LIGHT = { mount: "power-light", part: "arm-power-light", uno: 13, esp32: 4 };
export const DEFAULT_SPEED = 60;
export const POWER_WARNING = "Power the servos from a separate 5–6 V supply rated at least 5 A. Connect the supply ground to the board ground. Do not power the servos from the board.";
export const ESP32_NOTE = "ESP32 pins are for the classic ESP32 only. Do not use these pins for ESP32-C3.";

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function limitSpeed(value) {
  const n = Number(value);
  return clamp(Number.isFinite(n) ? n : DEFAULT_SPEED, 10, 180);
}

export function defaultSettings() {
  return {
    speed: DEFAULT_SPEED,
    calibration: Object.fromEntries(JOINT_KEYS.map((k) => [k, { ...JOINTS[k].calibration }])),
  };
}

export function calibrationError(c) {
  if (!c) return "Enter the calibration values.";
  for (const key of ["centre", "min", "max"]) {
    if (c[key] === "" || c[key] === null || c[key] === undefined || !Number.isFinite(Number(c[key]))) {
      return "Enter a number for the centre, minimum and maximum.";
    }
    if (Number(c[key]) < 0 || Number(c[key]) > 180) return "Servo calibration values must be from 0 to 180 degrees.";
  }
  if (Number(c.min) >= Number(c.max)) return "The minimum must be smaller than the maximum.";
  if (Number(c.centre) < Number(c.min) || Number(c.centre) > Number(c.max)) {
    return "The centre must be between the minimum and maximum.";
  }
  return "";
}

export function normalizeSettings(data) {
  const result = defaultSettings();
  if (!data || typeof data !== "object") return result;
  if (data.speed !== undefined) result.speed = limitSpeed(data.speed);
  for (const k of JOINT_KEYS) {
    const c = data.calibration?.[k];
    if (c && !calibrationError(c)) {
      result.calibration[k] = {
        centre: Number(c.centre), min: Number(c.min), max: Number(c.max), reverse: !!c.reverse,
      };
    }
  }
  return result;
}

export function toServo(key, value, settings) {
  const j = JOINTS[key];
  const c = settings.calibration[key];
  const n = Number(value);
  const safe = clamp(Number.isFinite(n) ? n : j.initial, j.min, j.max);
  const servo = c.centre + (c.reverse ? -1 : 1) * (safe - j.reference) * j.scale;
  return clamp(servo, Math.max(0, c.min), Math.min(180, c.max));
}

export function fromServo(key, servo, settings) {
  const j = JOINTS[key];
  const c = settings.calibration[key];
  const safe = clamp(Number(servo), Math.max(0, c.min), Math.min(180, c.max));
  return clamp(j.reference + (c.reverse ? -1 : 1) * (safe - c.centre) / j.scale, j.min, j.max);
}

export function jointForMount(mount) {
  return JOINT_KEYS.find((k) => JOINTS[k].mount === mount);
}
