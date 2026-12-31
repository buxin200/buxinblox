export function defaultCalibration() {
  return {
    left: { reverse: false, trim: 100 },
    right: { reverse: false, trim: 100 },
  };
}

export function normalizeCalibration(data) {
  const result = defaultCalibration();
  for (const side of ["left", "right"]) {
    const c = data?.[side];
    if (!c) continue;
    result[side].reverse = !!c.reverse;
    const trim = Number(c.trim);
    if (c.trim !== "" && c.trim !== null && Number.isFinite(trim) && trim >= 0 && trim <= 100) {
      result[side].trim = Math.round(trim);
    }
  }
  return result;
}

export function calibrated(value, c) {
  if (!c) return value;
  return value * (c.reverse ? -1 : 1) * c.trim / 100;
}

// Arduino code shared by every car project.
export function carMotorHeader(data) {
  const c = normalizeCalibration(data);
  return `// Four-wheel robot car: connect both left motors in parallel to L298N OUT1 and OUT2.
// Connect both right motors in parallel to L298N OUT3 and OUT4.
const bool leftReversed = ${c.left.reverse};
const bool rightReversed = ${c.right.reverse};
const int leftTrim = ${c.left.trim};
const int rightTrim = ${c.right.trim};

int trimMotor(int speed, bool reversed, int trim) {
  int adjusted = (int)(speed * (trim / 100.0));
  return reversed ? -adjusted : adjusted;
}

`;
}
