import { SENSOR_DEFS } from "../../parts/sensor-defs.js";

const round = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n;
const rad = (v) => v * Math.PI / 180;

export function initialValues(d) {
  return Object.fromEntries((d.controls || []).map((c) => [c.id, c.value]));
}

export function envReading(s, kind, automatic) {
  const d = SENSOR_DEFS[s.part];
  const v = { ...initialValues(d), ...(s.envValues || {}) };
  if (s.mode === "auto" && automatic) Object.assign(v, automatic());
  switch (s.part) {
    case "ldr": return kind === "dark" ? v.light < 30 : round(v.light);
    case "dht11": return round(v[kind]);
    case "hc-sr501": return !!v.motion;
    case "soil-moisture": return kind === "dry" ? v.moisture < 30 : round(v.moisture);
    case "rain-sensor": return kind === "raining" ? v.rain >= 10 : round(v.rain);
    case "mq2-gas": return kind === "detected" ? v.gas >= 40 : round(v.gas);
    case "sound-sensor": return kind === "loud" ? v.sound >= 50 : round(v.sound);
    case "flame-sensor": return kind === "detected" ? v.flame >= 40 : round(v.flame);
    case "ttp223-touch": return !!v.touch;
    case "mpu6050": {
      const p = rad(v.pitch), r = rad(v.roll);
      const values = {
        pitch: v.pitch, roll: v.roll,
        ax: -Math.sin(p), ay: Math.sin(r) * Math.cos(p), az: Math.cos(r) * Math.cos(p),
        gx: v.gx || 0, gy: v.gy || 0, gz: v.turn,
        tilted: Math.abs(v.pitch) > 20 || Math.abs(v.roll) > 20,
      };
      return typeof values[kind] === "boolean" ? values[kind] : round(values[kind] || 0);
    }
  }
  return undefined;
}

// Fraction of the board's analogue range, used by Arduino code simulation.
export function envAnalog(s, esp32) {
  const d = SENSOR_DEFS[s.part];
  const a = d.analog;
  const value = envReading(s, a.input, s.automatic);
  const max = esp32 ? 4095 : 1023;
  let f;
  if (a.soil) {
    const volts = 3.0 - 1.8 * value / 100;
    f = volts / (esp32 ? 3.3 : 5);
  } else if (a.sound) {
    s.soundPhase = !s.soundPhase;
    f = 0.5 + (s.soundPhase ? 1 : -1) * value / 200;
  } else {
    f = (a.inverted ? 100 - value : value) / 100;
    if (s.part === "mq2-gas" && esp32) f = f * 5 * (2 / 3) / 3.3;
  }
  return Math.round(Math.max(0, Math.min(1, f)) * max);
}

export function envCode(s, p, esp32, index = 0) {
  const d = SENSOR_DEFS[s.part];
  const fn = `bb_sensor_${d.key}_${s.id}`;
  const pin = p[d.signals[0].pin];
  let header = `// ${d.name}. ${d.safety}\n`;
  let setup = [];
  const invalid = Object.values(p).some((v) => v === undefined || v === null || v < 0);
  if (invalid) header += `#error "${d.short} needs a free pin."\n`;

  if (d.analog) {
    const a = d.analog;
    let body;
    const max = esp32 ? "4095.0" : "1023.0";
    if (a.soil) {
      const dry = esp32 ? 3.0 / 3.3 * 4095 : 3.0 / 5 * 1023;
      const wet = esp32 ? 1.2 / 3.3 * 4095 : 1.2 / 5 * 1023;
      body = `  // Change these two values after measuring dry and wet soil.
  const float dry = ${dry.toFixed(1)}, wet = ${wet.toFixed(1)};
  return constrain((dry - analogRead(${pin})) * 100.0 / (dry - wet), 0.0, 100.0);`;
    } else if (a.sound) {
      body = `  int low = analogRead(${pin}), high = low;
  unsigned long start = millis();
  while (millis() - start < 20) {
    int value = analogRead(${pin});
    if (value < low) low = value;
    if (value > high) high = value;
  }
  return constrain((high - low) * 100.0 / ${max}, 0.0, 100.0);`;
    } else {
      let scale = `100.0 / ${max}`;
      if (s.part === "mq2-gas" && esp32) scale = `(3.3 / ${max}) * 1.5 * 100.0 / 5.0`;
      body = a.inverted
        ? `  return constrain(100.0 - analogRead(${pin}) * ${scale}, 0.0, 100.0);`
        : `  return constrain(analogRead(${pin}) * ${scale}, 0.0, 100.0);`;
    }
    header += `float ${fn}() {
${body}
}

`;
    if (esp32) setup.push(`  analogReadResolution(12);`, `  analogSetPinAttenuation(${pin}, ADC_11db);`);
    if (s.part === "mq2-gas") setup.push(`  // Allow the MQ-2 heater to warm up before taking readings.`);
  } else if (s.part === "dht11") {
    header += `float ${fn}_t = -1, ${fn}_h = -1;
unsigned long ${fn}_last = 0;
bool ${fn}_started = false;
bool ${fn}_wait(int level, unsigned long limit) {
  unsigned long start = micros();
  while (digitalRead(${pin}) != level) {
    if (micros() - start > limit) return false;
  }
  return true;
}
float ${fn}(int channel) {
  unsigned long now = millis();
  if (!${fn}_started) {
    if (now < 1000) return -1;
  } else if (now - ${fn}_last < 1100) {
    return channel == 0 ? ${fn}_t : ${fn}_h;
  }
  ${fn}_started = true;
  ${fn}_last = now;
  uint8_t data[5] = {0, 0, 0, 0, 0};
  bool ok = true;
  pinMode(${pin}, OUTPUT);
  digitalWrite(${pin}, LOW);
  delay(20);
  digitalWrite(${pin}, HIGH);
  delayMicroseconds(30);
  pinMode(${pin}, INPUT_PULLUP);
  ok = ${fn}_wait(LOW, 120) && ${fn}_wait(HIGH, 120) && ${fn}_wait(LOW, 120);
  for (int i = 0; ok && i < 40; i++) {
    ok = ${fn}_wait(HIGH, 120);
    if (!ok) break;
    unsigned long start = micros();
    ok = ${fn}_wait(LOW, 150);
    unsigned long width = micros() - start;
    data[i / 8] <<= 1;
    if (width > 40) data[i / 8] |= 1;
  }
  if (ok && data[4] == (uint8_t)(data[0] + data[1] + data[2] + data[3])) {
    ${fn}_h = data[0] + data[1] * 0.1;
    ${fn}_t = data[2] + (data[3] & 0x7F) * 0.1;
    if (data[3] & 0x80) ${fn}_t = -${fn}_t;
  } else {
    ${fn}_t = -1;
    ${fn}_h = -1;
  }
  ${fn}_last = millis();
  return channel == 0 ? ${fn}_t : ${fn}_h;
}

`;
    setup.push(`  pinMode(${pin}, INPUT_PULLUP);`);
  } else if (s.part === "mpu6050") {
    const address = index === 1 ? "0x69" : "0x68";
    if (index > 1) header += `#error "Use at most two MPU6050 sensors with one board."\n`;
    header += `#include <Wire.h>
float ${fn}(int channel) {
  Wire.beginTransmission(${address});
  Wire.write(0x3B);
  if (Wire.endTransmission(false) != 0) return 0;
  if (Wire.requestFrom((uint8_t)${address}, (uint8_t)14) != 14) return 0;
  int16_t raw[7];
  for (int i = 0; i < 7; i++) {
    uint8_t high = Wire.read();
    uint8_t low = Wire.read();
    raw[i] = (int16_t)(((uint16_t)high << 8) | low);
  }
  float ax = raw[0] / 16384.0, ay = raw[1] / 16384.0, az = raw[2] / 16384.0;
  switch (channel) {
    case 0: return atan2(-ax, sqrt(ay * ay + az * az)) * 180.0 / PI;
    case 1: return atan2(ay, az) * 180.0 / PI;
    case 2: return ax;
    case 3: return ay;
    case 4: return az;
    case 5: return raw[4] / 131.0;
    case 6: return raw[5] / 131.0;
    case 7: return raw[6] / 131.0;
  }
  return 0;
}

`;
    setup.push(
      esp32 ? `  Wire.begin(${p.SDA}, ${p.SCL});` : `  Wire.begin();`,
      `  Wire.beginTransmission(${address});`,
      `  Wire.write(0x6B);`,
      `  Wire.write(0);`,
      `  Wire.endTransmission();`,
    );
  } else {
    header += `bool ${fn}() {
  return digitalRead(${pin}) == HIGH;
}

`;
  }
  return { fn, header, setup };
}

export function envExpression(s, kind, c) {
  const f = c.fn;
  switch (s.part) {
    case "ldr": return kind === "dark" ? `(${f}() < 30)` : `${f}()`;
    case "dht11": return `${f}(${kind === "temperature" ? 0 : 1})`;
    case "soil-moisture": return kind === "dry" ? `(${f}() < 30)` : `${f}()`;
    case "rain-sensor": return kind === "raining" ? `(${f}() >= 10)` : `${f}()`;
    case "mq2-gas":
    case "flame-sensor": return kind === "detected" ? `(${f}() >= 40)` : `${f}()`;
    case "sound-sensor": return kind === "loud" ? `(${f}() >= 50)` : `${f}()`;
    case "mpu6050": {
      if (kind === "tilted") return `(abs(${f}(0)) > 20 || abs(${f}(1)) > 20)`;
      const channels = ["pitch", "roll", "ax", "ay", "az", "gx", "gy", "gz"];
      return `${f}(${channels.indexOf(kind)})`;
    }
    default: return `${f}()`;
  }
}
