// Checks a robot description for wiring problems children should know about.
// Phase 1 returns messages only. The screen does not show them yet.

export function checkRobot(robot) {
  const warnings = [];
  const connected = new Set((robot.connections || []).map((c) => c.to));

  for (const instance of robot.instances) {
    const part = robot.parts[instance.part];
    if (!part) {
      warnings.push(`Part “${instance.part}” is missing.`);
      continue;
    }
    // The breadboard and resistor circuits include their own LED and series resistor.
    if (instance.auxiliary) continue;
    for (const need of part.needs || []) {
      if (need === "resistor") {
        const linked = robot.instances.some((p) => p.part === "resistor" && p.for === instance.id);
        if (!linked) warnings.push(`${part.name} “${instance.id}” needs a resistor so it is not damaged.`);
      }
      if (need === "driver") {
        const hasDriver = robot.instances.some((p) => robot.parts[p.part]?.category === "drivers");
        if (!hasDriver) warnings.push(`${part.name} needs a motor driver. Do not connect motors straight to the board.`);
      }
      if (need === "separatePower") {
        const hasBattery = robot.instances.some((p) => p.part === "battery-pack");
        if (!hasBattery) warnings.push(`${part.name} needs its own power supply, with ground shared with the board.`);
      }
      if (need === "servoPower") {
        const hasSupply = robot.instances.some((p) => p.part === "servo-power");
        if (!hasSupply) warnings.push("Add a separate 5–6 V servo power supply rated at least 5 A.");
      }
      if (need === "echoDivider" && robot.boardId === "esp32") {
        warnings.push("On ESP32, the ultrasonic echo pin is 5 V. Use a voltage divider so the board stays safe.");
      }
    }
    for (const pin of part.pins || []) {
      if (pin.required && !connected.has(`${instance.id}.${pin.name}`)) {
        warnings.push(`${part.name} “${instance.id}” is missing a connection on ${pin.name}.`);
      }
    }
  }

  if (robot.boardId === "esp32") {
    for (const c of robot.connections || []) {
      if (Object.values(c.pins || {}).some((q) => q >= 6 && q <= 11)) {
        warnings.push("On ESP32, do not use pins 6 to 11.");
      }
    }
  }

  return warnings;
}
