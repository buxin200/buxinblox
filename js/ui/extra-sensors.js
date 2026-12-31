import { SENSOR_DEFS, isExtraSensor } from "../../parts/sensor-defs.js";
import { connectionTableHtml } from "../core/connections.js";
import { sensorModels } from "../../parts/model-registry.js";
import { registry } from "../../parts/registry.js";
import { settingName, BOARD_NAMES } from "../core/builder.js";
import { pinLabel } from "../core/pin-blocks.js";
import { worldTrack, sizeOf } from "../core/world-editor.js";
import { gasAt, lightAt, flameAt, soundAt } from "../core/world-signals.js";
import { createLidarMap } from "./lidar-map.js";
import { statement } from "../blocks/fields.js";
import { envPinProblem } from "../../parts/environment-sensor-defs.js";
import { initialValues, envReading, envAnalog, envCode, envExpression } from "./environment-sensors.js";

const safe = (s) => String(s).replace(/[^a-zA-Z0-9_]/g, "_");
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));

// Used when a car has more than one sensor of the same kind.
const PLACE_LABELS = { "left-ir": "Left IR sensor", "front-ir": "Front IR sensor", "right-ir": "Right IR sensor" };

const CAMERA_CODE = `// AI-Thinker ESP32-CAM + OV2640. Upload this program to the ESP32-CAM itself.
// Join WiFi "BuxinCam" (password buxin12345), then open http://192.168.4.1
#include "esp_camera.h"
#include <WiFi.h>
#include <WebServer.h>
WebServer web(80);
void jpg() {
  camera_fb_t *f = esp_camera_fb_get();
  if (!f) { web.send(500, "text/plain", "no frame"); return; }
  web.send_P(200, "image/jpeg", (const char *)f->buf, f->len);
  esp_camera_fb_return(f);
}
void setup() {
  Serial.begin(115200);
  camera_config_t c = {};
  c.pin_pwdn = 32; c.pin_reset = -1; c.pin_xclk = 0; c.pin_sccb_sda = 26; c.pin_sccb_scl = 27;
  c.pin_d7 = 35; c.pin_d6 = 34; c.pin_d5 = 39; c.pin_d4 = 36;
  c.pin_d3 = 21; c.pin_d2 = 19; c.pin_d1 = 18; c.pin_d0 = 5;
  c.pin_vsync = 25; c.pin_href = 23; c.pin_pclk = 22;
  c.xclk_freq_hz = 20000000; c.ledc_timer = LEDC_TIMER_0; c.ledc_channel = LEDC_CHANNEL_0;
  c.pixel_format = PIXFORMAT_JPEG; c.frame_size = FRAMESIZE_QVGA; c.jpeg_quality = 12; c.fb_count = 1;
  if (esp_camera_init(&c) != ESP_OK) { Serial.println("camera failed"); while (true) delay(1000); }
  WiFi.softAP("BuxinCam", "buxin12345");
  web.on("/", []() { web.send(200, "text/html", "<img id=i src=/jpg onload=\\"setTimeout(()=>i.src='/jpg?'+Date.now(),100)\\">"); });
  web.on("/jpg", jpg);
  web.begin();
}
void loop() { web.handleClient(); }
`;

export function sensorWiring(part, board, values = {}, index = 0) {
  const d = SENSOR_DEFS[part];
  const esp = board === "esp32";
  return d.pins.map((p) => {
    if (part === "esp32-cam") {
      const camera = {
        "5V": "Separate 5 V supply (1 A or more)", GND: "Common GND",
        U0T: "USB adapter RX (only for uploading)", U0R: "USB adapter TX (only for uploading)",
        IO0: "GND only while uploading",
      };
      return [p.name, camera[p.name]];
    }
    if (p.kind === "unused") return [p.name, "Leave unconnected"];
    if (p.kind === "ground") {
      if (part === "mpu6050" && p.name === "AD0") return [p.name, index === 1 ? "3.3V (address 0x69)" : "GND (address 0x68)"];
      return [p.name, d.externalPower ? "Supply GND and board GND" : "GND"];
    }
    if (p.kind === "power") {
      return [p.name, d.externalPower ? "Separate 5 V supply (1 A or more)"
        : d.only33 || esp && d.dualVoltage ? "3.3V" : esp ? "VIN (regulated 5 V)" : "5V"];
    }
    const s = d.signals.find((x) => x.pin === p.name);
    if (d.espOnly && !esp) return [p.name, "Needs ESP32"];
    const v = Object.prototype.hasOwnProperty.call(values, p.name) ? values[p.name] : s.preferred[esp ? "esp32" : "uno"];
    if (v === null || v === undefined || v < 0) return [p.name, "No free pin"];
    let via = "";
    if (d.env && esp && part === "mq2-gas") via = " through a voltage divider (1 kΩ and 2 kΩ)";
    if (part === "mpu6050" && !esp) via = " through a bidirectional I2C level shifter";
    return [p.name, `Pin ${pinLabel(board, v)}${via}`];
  });
}

function makeSensor(id, part, info) {
  const d = SENSOR_DEFS[part];
  const s = {
    id, part, ...info, mode: "auto", value: 40, range: false, camera: false,
    until: 0, previous: null, settings: {},
  };
  if (d.env) s.envValues = initialValues(d);
  for (const sig of d.signals) {
    s.settings[sig.pin] = info.world ? `bp_${id}_${safe(sig.pin)}` : settingName(`${info.mount}.${sig.pin}`);
  }
  s.types = Object.fromEntries(d.blocks.map((b) => [b.id, `bb_sensor_${d.key}_${b.id}_${id}`]));
  return s;
}

function definitionsFor(project, s) {
  const d = SENSOR_DEFS[s.part];
  return d.blocks.map((b) => {
    project.pinActions[s.types[b.id]] = Object.values(s.settings);
    const message = `${b.label} (${s.label})`;
    const tooltip = d.explain;
    if (b.kind === "statement") return statement(s.types[b.id], message, [], 190, { tooltip });
    return {
      type: s.types[b.id], message0: message, output: b.kind === "number" ? "Number" : "Boolean",
      colour: 190, tooltip: b.kind === "number" ? tooltip + (d.env ? (s.part === "dht11" ? " Gives -1 if the sensor cannot be read." : "") : " Gives -1 when nothing is detected.") : tooltip,
    };
  });
}

export function prepareExtraSensors(project, data, used) {
  const sensors = [];
  const make = (...args) => {
    const s = makeSensor(...args);
    sensors.push(s);
    return s;
  };

  for (const item of project.built?.parts || []) {
    if (!isExtraSensor(item.part)) continue;
    const d = SENSOR_DEFS[item.part];
    make("robot_" + safe(item.mount), item.part, {
      world: false, mount: item.mount,
      label: project.built.parts.filter((x) => x.part === item.part).length > 1 && PLACE_LABELS[item.mount] || d.name,
    });
  }

  const objects = (data.edited?.data.objects || []).filter((o) => isExtraSensor(o.type) && registry.includes(o.type));
  const saved = data.draft?.bbWorldPins || {};
  const ids = new Set(objects.map((o) => "world_" + safe(o.id)));
  for (const f of ["avr", "esp32"]) {
    for (const id of ids) {
      for (const p of saved[id]?.[f] || []) if (p !== null && p >= 0) used[f].add(Number(p));
    }
  }
  const counts = {};
  for (const o of objects) {
    const d = SENSOR_DEFS[o.type];
    counts[o.type] = (counts[o.type] || 0) + 1;
    const total = objects.filter((x) => x.type === o.type).length;
    const id = "world_" + safe(o.id);
    const label = `World ${d.short}${total > 1 ? " " + counts[o.type] : ""}`;
    const s = make(id, o.type, { world: true, objectId: o.id, label });
    const chosen = { avr: [], esp32: [] };
    for (const f of ["avr", "esp32"]) {
      d.signals.forEach((sig, k) => {
        if (f === "avr" && d.espOnly) { chosen[f].push(-1); return; }
        let p = saved[id]?.[f]?.[k];
        if (p === undefined || p === null || p < 0) {
          const preferred = sig.preferred[f === "esp32" ? "esp32" : "uno"];
          let candidates = f === "esp32"
            ? [preferred, ...(sig.direction === "input" ? [34, 35, 36, 39] : []), 23, 22, 21, 19, 18, 17, 16, 14, 25, 26, 27, 32, 33, 4, 13]
            : [preferred, 14, 15, 16, 17, 18, 19, 8, 7, 4, 2, 3, 5, 6, 9, 10, 11, 12, 13];
          if (d.env) {
            const b = f === "esp32" ? "esp32" : "uno";
            const bus = f === "esp32" ? [21, 22] : [18, 19];
            const adc = f === "esp32" ? [32, 33, 34, 35, 36, 39] : [14, 15, 16, 17, 18, 19];
            candidates = candidates.filter((n) => n !== undefined && !envPinProblem(b, n, o.type, sig.pin));
            const score = (n) => (sig.kind !== "i2c" && bus.includes(n) ? 4 : 0)
              + (!["analog", "i2c"].includes(sig.kind) && adc.includes(n) ? 2 : 0);
            candidates.sort((a, b) => score(a) - score(b));
            if (sig.kind !== "i2c" && objects.some((x) => x.type === "mpu6050"))
              candidates = candidates.filter((n) => !bus.includes(n));
            p = candidates.find((n) => {
              if (!used[f].has(n)) return true;
              if (sig.kind !== "i2c") return false;
              const owners = project.config.pins.filter((x) => {
                const value = f === "esp32" ? x.esp32 : x.default;
                return value !== null && value !== undefined && Number(value) === n;
              });
              return owners.length > 0 && owners.every((x) => (x.part === "mpu6050" || x.part === "lcd") && String(x.signal).toUpperCase() === sig.pin);
            });
          } else {
            p = candidates.find((n) => n !== undefined && !used[f].has(n));
          }
          if (p === undefined) p = -1;
        }
        chosen[f].push(p);
        if (p >= 0) used[f].add(p);
      });
    }
    const pins = d.signals.map((sig, k) => ({
      name: s.settings[sig.pin], label: `${label} ${sig.pin}`,
      default: chosen.avr[k] < 0 ? null : chosen.avr[k],
      esp32: chosen.esp32[k] < 0 ? null : chosen.esp32[k],
      part: o.type, direction: sig.direction, kind: sig.kind, signal: sig.pin,
      worldSensor: id, extraSensor: true,
    }));
    if (pins.length) {
      project.config = { ...project.config, pins: [...project.config.pins, ...pins] };
      if (project.built || project.arm) {
        project.pinGroups = [...(project.pinGroups || []), { id, label: label.toLowerCase(), pins, light: false }];
      }
    }
  }

  const definitions = sensors.flatMap((s) => definitionsFor(project, s));
  project.extraSensors = sensors;
  return definitions;
}

function sensorCode(s, p, esp32, serial = "Serial2") {
  const d = SENSOR_DEFS[s.part];
  const fn = `bb_sensor_${d.key}_${s.id}`;
  if (s.part === "esp32-cam") return { fn, header: "" };
  if (s.part === "rplidar-a1") {
    if (!esp32) {
      return { fn, header: `// RPLIDAR A1 needs a classic ESP32.\nfloat ${fn}(int angle) { return -1; }\n\n`, setup: [] };
    }
    return {
      fn,
      header: `// RPLIDAR A1: use a separate 5 V supply and a common ground.
float ${fn}_cm[360];
uint8_t ${fn}_b[5];
int ${fn}_n = 0;
unsigned long ${fn}_time[360];
void ${fn}_start() {
  Serial2.setRxBufferSize(2048);
  Serial2.begin(115200, SERIAL_8N1, ${p.TX}, ${p.RX});
  pinMode(${p.MOTOCTL}, OUTPUT);
  digitalWrite(${p.MOTOCTL}, HIGH);
  delay(1500);
  Serial2.write(0xA5); Serial2.write(0x25);
  delay(20);
  while (Serial2.available()) Serial2.read();
  Serial2.write(0xA5); Serial2.write(0x20);
  // Skip the 7 bytes that announce the measurements.
  unsigned long from = millis();
  int skipped = 0;
  while (skipped < 7 && millis() - from < 1000) {
    if (Serial2.available()) {
      Serial2.read();
      skipped++;
    }
  }
}
float ${fn}(int angle) {
  while (Serial2.available()) {
    ${fn}_b[${fn}_n++] = Serial2.read();
    if (${fn}_n < 5) continue;
    int b0 = ${fn}_b[0], b1 = ${fn}_b[1], b2 = ${fn}_b[2], b3 = ${fn}_b[3], b4 = ${fn}_b[4];
    if (((b0 ^ (b0 >> 1)) & 1) && (b1 & 1)) {
      int a = (((b2 << 7) | (b1 >> 1)) / 64) % 360;
      ${fn}_cm[a] = (b3 | (b4 << 8)) / 40.0;
      ${fn}_time[a] = millis();
      ${fn}_n = 0;
    } else {
      // Not a complete measurement: move on by one byte.
      for (int i = 0; i < 4; i++) ${fn}_b[i] = ${fn}_b[i + 1];
      ${fn}_n = 4;
    }
  }
  // The lidar does not report every whole degree, so use the nearest recent angle.
  for (int offset = 0; offset <= 3; offset++) {
    for (int side = 0; side < 2; side++) {
      int a = (angle + (side == 0 ? offset : -offset) + 360) % 360;
      float cm = ${fn}_cm[a];
      if (cm >= 15 && cm <= 1200 && millis() - ${fn}_time[a] < 1000) return cm;
      if (offset == 0) break;
    }
  }
  return -1;
}

`,
      setup: [`  ${fn}_start();`],
    };
  }
  const sig = d.signals[0];
  const pin = p[sig.pin];
  const level = s.part === "ir-obstacle" ? "LOW" : "HIGH";
  return {
    fn,
    header: `// ${d.name}: ${s.part === "tcrt5000" ? "HIGH usually means black" : s.part === "ir-obstacle" ? "LOW means something is near" : "HIGH means motion"}.
bool ${fn}() {
  return digitalRead(${pin}) == ${level};
}

`,
    setup: [],
  };
}

const ANGLES = { front: 0, right: 90, left: 270 };

export function createExtraSensors({ project, scene, data, robotRoot, syncRobot, targets, unitsToCm }) {
  const sensors = project.extraSensors || [];
  const T = window.THREE;
  const boardSelect = document.getElementById("board");
  const host = document.querySelector(".sensor-components");
  let ws = null, pinSystem = null;
  let last = 0;
  const track = data.edited ? worldTrack(data.edited.data) : null;

  function pins(s) {
    const result = {};
    for (const [name, setting] of Object.entries(s.settings)) {
      const current = pinSystem?.pin(setting);
      if (current !== null && current !== undefined) {
        result[name] = Number(current);
        continue;
      }
      const p = project.config.pins.find((x) => x.name === setting);
      const v = boardSelect.value === "esp32" ? p?.esp32 : p?.default;
      result[name] = v === null || v === undefined ? -1 : Number(v);
    }
    return result;
  }

  function locate(s) {
    let holder = null, model = null;
    scene.scene?.traverse((o) => {
      if (holder) return;
      if (s.world ? o.userData.objectId === s.objectId : o.userData.mount === s.mount) holder = o;
    });
    holder?.traverse((o) => { if (sensorModels.has(o)) model = sensorModels.get(o); });
    if (model) return { holder, model, origin: model.mount.sensorOrigin };
    if (!holder) return null;
    if (!s.fallback) {
      s.fallback = new T.Object3D();
      holder.add(s.fallback);
      const box = new T.Box3().setFromObject(holder);
      if (!box.isEmpty()) {
        const c = box.getCenter(new T.Vector3());
        c.z = box.max.z;
        s.fallback.position.copy(holder.worldToLocal(c));
      }
    }
    return { holder, model: null, origin: s.fallback };
  }

  function direction(origin, local) {
    return local.clone().applyQuaternion(origin.getWorldQuaternion(new T.Quaternion())).normalize();
  }

  // Time in the simulation, which stands still while a program is paused.
  const clock = () => scene.model.now?.() ?? performance.now();

  // False when a solid object is between the sensor and a point. The object with this id is skipped.
  function clearView(located, list) {
    const from = located.origin.getWorldPosition(new T.Vector3());
    return (point, id) => {
      const v = new T.Vector3(point.x, point.y, point.z).sub(from);
      const far = v.length();
      const ray = new T.Raycaster(from, v.normalize(), 0, far);
      return !ray.intersectObjects(list, false).some((hit) => {
        for (let o = hit.object; o; o = o.parent) if (o.userData.objectId) return o.userData.objectId !== id;
        return true;
      });
    };
  }

  function edge(o, d) {
    const { width: WIDTH, depth: DEPTH } = sizeOf(data.edited?.data);
    let best = Infinity;
    if (Math.abs(d.x) > 1e-6) best = Math.min(best, ((d.x > 0 ? WIDTH / 2 : -WIDTH / 2) - o.x) / d.x);
    if (Math.abs(d.z) > 1e-6) best = Math.min(best, ((d.z > 0 ? DEPTH / 2 : -DEPTH / 2) - o.z) / d.z);
    return Math.max(0, best) * unitsToCm;
  }

  function cast(s, located, local, max, list, walls = false) {
    const o = located.origin.getWorldPosition(new T.Vector3());
    const d = direction(located.origin, local);
    const ray = new T.Raycaster(o, d, 0, max / unitsToCm);
    const hit = ray.intersectObjects(list, false)[0];
    let cm = hit ? hit.distance * unitsToCm : Infinity;
    if (walls && data.edited) cm = Math.min(cm, edge(o, d));
    return cm <= max ? cm : -1;
  }

  function motion(s, located) {
    const now = clock();
    const o = located.origin.getWorldPosition(new T.Vector3());
    const current = new Map();
    const root = robotRoot();
    if (s.world && root) current.set("robot", root.getWorldPosition(new T.Vector3()));
    scene.scene.traverseVisible((obj) => {
      if (obj.userData.objectId && obj !== located.holder) {
        current.set("object_" + obj.userData.objectId, obj.getWorldPosition(new T.Vector3()));
      }
    });
    let moved = false;
    if (s.previous) {
      if (s.previous.origin.distanceTo(o) * unitsToCm > 0.05) moved = true;
      for (const [id, p] of current) {
        const before = s.previous.objects.get(id);
        if (before && before.distanceTo(p) * unitsToCm > 0.05 && p.distanceTo(o) * unitsToCm <= 500) moved = true;
      }
    }
    // Keep the previous sample until something has moved enough to be noticed.
    if (!s.previous || moved) s.previous = { origin: o, objects: current };
    if (moved) s.until = now + 2000;
    return now < s.until;
  }

  function automaticValues(s) {
    const v = {};
    if (!T || !scene.scene) return v;
    if (s.part === "hc-sr501") {
      const located = locate(s);
      if (!located) return v;
      // The PIR sensor sees the 120 degrees in front of it, up to 7 metres.
      const now = clock();
      const o = located.origin.getWorldPosition(new T.Vector3());
      const forward = direction(located.origin, new T.Vector3(0, 0, 1));
      const current = new Map();
      const root = robotRoot();
      if (s.world && root) current.set("robot", root.getWorldPosition(new T.Vector3()));
      scene.scene.traverseVisible((obj) => {
        if (obj.userData.objectId && obj !== located.holder)
          current.set("object_" + obj.userData.objectId, obj.getWorldPosition(new T.Vector3()));
      });
      let moved = false;
      if (s.previous) {
        if (s.previous.origin.distanceTo(o) * unitsToCm > 0.05) moved = true;
        for (const [id, p] of current) {
          const before = s.previous.objects.get(id);
          if (!before || before.distanceTo(p) * unitsToCm <= 0.05) continue;
          const delta = p.clone().sub(o);
          const distance = delta.length() * unitsToCm;
          if (distance > 700 || (distance >= 0.001 && delta.normalize().dot(forward) < 0.5)) continue;
          if (!id.startsWith("object_") || clearView(located, targets(s, located))(p.clone().setY(o.y), id.slice(7))) moved = true;
        }
      }
      if (!s.previous || moved) s.previous = { origin: o, objects: current };
      if (moved) s.until = now + 2000;
      v.motion = now < s.until ? 1 : 0;
    } else if (s.part === "ttp223-touch") {
      const located = locate(s);
      if (located) v.touch = cast(s, located, new T.Vector3(0, 1, 0), 3, targets(s, located)) >= 0 ? 1 : 0;
    } else if (s.part === "ldr") {
      let intensity = 0, found = false;
      scene.scene.traverseVisible((obj) => {
        if (obj.isLight) { intensity += obj.intensity; found = true; }
      });
      const room = data.edited?.template.editor.light?.level;
      let light = room ?? (found ? Math.min(100, intensity * 50) : 70);
      const located = locate(s);
      const world = scene.model.liveWorld?.();
      if (world && located) {
        const at = located.origin.getWorldPosition(new T.Vector3());
        light = lightAt(world, at, direction(located.origin, new T.Vector3(0, 0, 1)), clearView(located, targets(s, located)), light);
      }
      if (located && cast(s, located, new T.Vector3(0, 1, 1), 8, targets(s, located)) >= 0) light *= 0.3;
      v.light = Math.round(light);
    } else if (["mq2-gas", "flame-sensor", "sound-sensor"].includes(s.part)) {
      const located = locate(s);
      const world = scene.model.liveWorld?.();
      if (!located || !world) return v;
      const at = located.origin.getWorldPosition(new T.Vector3());
      if (s.part === "mq2-gas") v.gas = Math.round(gasAt(world, at.x, at.z));
      else if (s.part === "sound-sensor") v.sound = Math.round(soundAt(scene.model.claps || [], at.x, at.z, clock()));
      else v.flame = Math.round(flameAt(world, at, direction(located.origin, new T.Vector3(0, 0, 1)), clearView(located, targets(s, located))));
    } else if (s.part === "mpu6050") {
      const located = locate(s);
      if (!located) return v;
      const q = located.origin.getWorldQuaternion(new T.Quaternion());
      const up = new T.Vector3(0, 1, 0).applyQuaternion(q.clone().invert());
      // Sensor axes: X forward, Y left, Z up.
      const ax = up.z, ay = up.x, az = up.y;
      v.pitch = Math.atan2(-ax, Math.sqrt(ay * ay + az * az)) * 180 / Math.PI;
      v.roll = Math.atan2(ay, az) * 180 / Math.PI;
      const now = clock();
      if (!s.imu) {
        s.imu = { q: q.clone(), time: now, gx: 0, gy: 0, gz: 0 };
      } else if (now - s.imu.time >= 50) {
        const delta = s.imu.q.clone().invert().multiply(q);
        if (delta.w < 0) { delta.x *= -1; delta.y *= -1; delta.z *= -1; delta.w *= -1; }
        const angle = 2 * Math.acos(Math.min(1, Math.max(-1, delta.w)));
        const sin = Math.sqrt(Math.max(0, 1 - delta.w * delta.w));
        const dt = (now - s.imu.time) / 1000;
        const k = sin > 1e-6 ? angle / sin / dt * 180 / Math.PI : 0;
        const clamp = (n) => Math.max(-250, Math.min(250, n));
        Object.assign(s.imu, { q: q.clone(), time: now, gx: clamp(delta.z * k), gy: clamp(delta.x * k), gz: clamp(delta.y * k) });
      }
      v.gx = s.imu.gx; v.gy = s.imu.gy; v.turn = s.imu.gz;
    }
    return v;
  }

  function read(s, kind) {
    const d = SENSOR_DEFS[s.part];
    if (d.env) {
      if (T && scene.scene) syncRobot();
      s.automatic = () => automaticValues(s);
      return envReading(s, kind, s.automatic);
    }
    if (s.part === "esp32-cam") return s.camera;
    if (s.mode !== "auto") {
      if (s.mode === "number") return s.value;
      if (s.mode === "none") return -1;
      return ["black", "near", "motion"].includes(s.mode);
    }
    const fallback = s.part === "rplidar-a1" ? -1 : false;
    if (!T || !scene.scene) return fallback;
    syncRobot();
    const located = locate(s);
    if (!located) return fallback;
    const o = located.origin.getWorldPosition(new T.Vector3());
    if (s.part === "tcrt5000") {
      // Allow for the larger display scale of stationary robots in edited worlds.
      const scale = located.model ? located.model.object.getWorldScale(new T.Vector3()).y / 5 * unitsToCm : 1;
      const height = o.y * unitsToCm;
      if (height > d.range[0] * Math.max(1, scale) + 0.01) return true;
      const t = scene.model.robot?.track || track;
      return !!t?.isBlack?.(o.x, o.z);
    }
    if (s.part === "rcwl-0516") return motion(s, located);
    const list = targets(s, located);
    if (s.part === "ir-obstacle") {
      return [[0, 0], [.3, 0], [-.3, 0], [0, .3], [0, -.3]].some(([x, y]) =>
        cast(s, located, new T.Vector3(x, y, 1), 10, list, true) >= 0);
    }
    if (s.part === "rplidar-a1") {
      const a = (ANGLES[kind] ?? (Number(kind) || 0)) * Math.PI / 180;
      const cm = cast(s, located, new T.Vector3(-Math.sin(a), 0, Math.cos(a)), 1200, list, true);
      return cm >= 15 ? Math.round(cm * 10) / 10 : -1;
    }
    return fallback;
  }

  function find(type) {
    for (const s of sensors) {
      for (const [kind, t] of Object.entries(s.types)) if (t === type) return { s, kind };
    }
    return null;
  }
  const removed = (type) => /^bb_sensor_/.test(type);

  const mpuIndex = (s) => sensors.filter((x) => x.part === "mpu6050").indexOf(s);

  function standalone(s) {
    const b = boardSelect.value;
    if (s.part === "esp32-cam") return CAMERA_CODE;
    const d = SENSOR_DEFS[s.part];
    if (d.env) {
      const p = pins(s);
      const c = envCode(s, p, b === "esp32", Math.max(0, mpuIndex(s)));
      const setup = d.signals.filter((sig) => sig.kind !== "i2c" && p[sig.pin] >= 0)
        .map((sig) => `  pinMode(${p[sig.pin]}, INPUT);`);
      const body = d.blocks.map((block) => `  Serial.print("${block.label.replace(/\?$/, "")}: "); Serial.println(${envExpression(s, block.id, c)});`);
      return `// ${d.name}: ${BOARD_NAMES[b] || b}.\n${c.header}void setup() {\n  Serial.begin(9600);\n${[...setup, ...c.setup].join("\n")}\n}\n\nvoid loop() {\n${body.join("\n")}\n  delay(${s.part === "dht11" ? 2000 : 500});\n}\n`;
    }
    if (d.espOnly && b !== "esp32") return "// RPLIDAR A1 needs a classic ESP32. Choose ESP32 as the board.\n";
    const p = pins(s);
    const c = sensorCode(s, p, b === "esp32");
    const setup = d.signals.map((sig) => `  pinMode(${p[sig.pin]}, ${sig.direction === "input" ? "INPUT" : "OUTPUT"});`);
    const body = s.part === "rplidar-a1"
      ? [0, 90, 270].map((a) => `  Serial.println(${c.fn}(${a}));`)
      : [`  Serial.println(${c.fn}());`];
    return `// ${d.name}: ${BOARD_NAMES[b] || b}. ${d.safety}\n${c.header}void setup() {\n  Serial.begin(9600);\n${[...setup, ...c.setup].join("\n")}\n}\n\nvoid loop() {\n${body.join("\n")}\n  delay(100);\n}\n`;
  }

  function makeView(s) {
    const d = SENSOR_DEFS[s.part];
    const pts = [];
    const add = (a, b) => pts.push(new T.Vector3(...a), new T.Vector3(...b));
    if (s.part === "rplidar-a1" || s.part === "rcwl-0516") {
      const r = s.part === "rplidar-a1" ? 40 : 30;
      for (let i = 0; i < 72; i++) {
        const a = i / 72 * Math.PI * 2, b = (i + 1) / 72 * Math.PI * 2;
        add([Math.sin(a) * r, 0, Math.cos(a) * r], [Math.sin(b) * r, 0, Math.cos(b) * r]);
      }
    } else if (s.part === "esp32-cam") {
      const len = 20, h = len * Math.tan(46.8 * Math.PI / 360), w = h * 4 / 3;
      const c = [[-w, -h, len], [w, -h, len], [w, h, len], [-w, h, len]];
      c.forEach((p, i) => { add([0, 0, 0], p); add(p, c[(i + 1) % 4]); });
    } else {
      const len = d.range[0], r = len * Math.tan(d.range[1] * Math.PI / 180);
      for (let i = 0; i < 16; i++) {
        const a = i / 16 * Math.PI * 2, b = (i + 1) / 16 * Math.PI * 2;
        const p = (t) => d.down ? [Math.cos(t) * r, -len, Math.sin(t) * r] : [Math.cos(t) * r, Math.sin(t) * r, len];
        add(p(a), p(b));
        if (i % 4 === 0) add([0, 0, 0], p(a));
      }
    }
    const object = new T.Group();
    object.name = "UltrasonicRange";
    const lines = new T.LineSegments(new T.BufferGeometry().setFromPoints(pts),
      new T.LineBasicMaterial({ color: 0x0d9488, transparent: true, opacity: 0.75 }));
    object.add(lines);
    const beams = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial({ color: 0xf59e0b }));
    beams.frustumCulled = false;
    object.add(beams);
    object.visible = false;
    scene.scene.add(object);
    return { object, beams };
  }

  const ui = new Map();
  let preview = null;
  function addPanel(s) {
    if (host) {
      const d = SENSOR_DEFS[s.part];
      const el = document.createElement("details");
      el.className = "ultrasonic-settings extra-sensor-settings";
      el.dataset.extraSensor = s.id;
      el.dataset.part = s.part;
      el.innerHTML = `
        <summary>${esc(s.world ? s.label : d.name)}</summary>
        <div class="sensor-wiring"></div>
        <p class="sensor-safety">${esc(d.safety)}</p>
        ${d.env ? `<label class="component-test">Simulation
          <select class="sensor-mode"><option value="auto">Default or real world</option><option value="test">Use test values</option></select>
        </label>
        <div class="sensor-test-values" hidden>${d.controls.map((c) => `<label class="component-test">${esc(c.label)}
          ${c.toggle
            ? `<select data-env="${c.id}" aria-label="${esc(c.label)}"><option value="0">${esc(c.toggle[0])}</option><option value="1">${esc(c.toggle[1])}</option></select>`
            : `<input type="range" data-env="${c.id}" min="${c.min}" max="${c.max}" step="${c.step}" value="${c.value}" aria-label="${esc(c.label)}">
               <output>${c.value}</output>`}
        </label>`).join("")}</div>` : ""}
        ${d.tests.length ? `<label class="component-test">Simulation
          <select class="sensor-mode">${[...d.tests, ...(s.part === "rplidar-a1" ? [["none", "Nothing detected"]] : [])]
            .map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("")}</select>
        </label>` : ""}
        ${s.part === "rplidar-a1" ? `<label class="component-test sensor-value" hidden>Test distance (cm)
          <input type="number" min="15" max="1200" value="40" aria-label="Test distance in centimetres"></label>` : ""}
        ${s.part === "esp32-cam" ? `<label class="component-test"><input type="checkbox" class="sensor-camera"> Show camera view</label>` : ""}
        ${s.part === "rplidar-a1" ? `<label class="component-test"><input type="checkbox" class="sensor-map"> Show 2D map</label>` : ""}
        <label class="component-test"><input type="checkbox" class="sensor-range"> Show sensor range</label>
        <p class="sensor-reading" aria-live="polite"></p>
        <details><summary>${s.part === "esp32-cam" ? "ESP32-CAM program" : "Arduino example"}</summary>
          <pre class="sensor-code"></pre>
          <button type="button" class="sm sensor-download">Download program</button>
        </details>`;
      host.append(el);
      ui.set(s.id, el);
      const mode = el.querySelector(".sensor-mode");
      if (mode) mode.onchange = () => {
        s.mode = mode.value;
        const box = el.querySelector(".sensor-value");
        if (box) box.hidden = s.mode !== "number";
        const tests = el.querySelector(".sensor-test-values");
        if (tests) tests.hidden = s.mode !== "test";
        update(true);
      };
      for (const input of el.querySelectorAll("[data-env]")) {
        const c = d.controls.find((x) => x.id === input.dataset.env);
        input.oninput = input.onchange = () => {
          const n = Number(input.value);
          if (!Number.isFinite(n)) return;
          s.envValues[c.id] = c.toggle ? (n ? 1 : 0) : Math.min(c.max, Math.max(c.min, n));
          const out = input.parentElement.querySelector("output");
          if (out) out.textContent = String(s.envValues[c.id]);
          update(true);
        };
      }
      const value = el.querySelector(".sensor-value input");
      if (value) value.onchange = () => {
        const n = Number(value.value);
        s.value = value.value !== "" && Number.isFinite(n) ? Math.min(1200, Math.max(15, n)) : 40;
        value.value = String(s.value);
        update(true);
      };
      const camera = el.querySelector(".sensor-camera");
      if (camera) camera.onchange = () => { setCamera(s, camera.checked); update(true); };
      const map = el.querySelector(".sensor-map");
      if (map) {
        map.checked = !!s.map;
        map.onchange = () => setMap(s, map.checked);
        if (project.circuit) map.closest("label").hidden = true;
      }
      el.querySelector(".sensor-range").onchange = (e) => {
        s.range = e.target.checked;
        if (T && scene.scene) {
          if (!s.view) s.view = makeView(s);
          s.view.object.visible = s.range;
        }
        update(true);
      };
      el.querySelector(".sensor-download").onclick = () => {
        const url = URL.createObjectURL(new Blob([standalone(s)], { type: "text/plain" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = `${safe(s.part)}.ino`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      };
      el.addEventListener("toggle", () => update(true));
      if (project.circuit) {
        // The breadboard has no 3D world, so the sensor uses the values that the student chooses.
        mode.querySelector('option[value="auto"]').remove();
        mode.closest("label").hidden = mode.options.length < 2;
        mode.value = s.mode;
        const tests = el.querySelector(".sensor-test-values");
        if (tests) tests.hidden = false;
      }
    }
  }
  for (const s of sensors) addPanel(s);

  function setCamera(s, on) {
    s.camera = on;
    const input = ui.get(s.id)?.querySelector(".sensor-camera");
    if (input) input.checked = on;
    if (!on && !sensors.some((x) => x.camera) && previewFrame) previewFrame.hidden = true;
  }

  // The live 2D map of a lidar.
  function setMap(s, on) {
    s.map = on;
    const input = ui.get(s.id)?.querySelector(".sensor-map");
    if (input) input.checked = on;
    const parent = scene.view?.renderer.domElement.parentElement;
    if (on && !s.mapView && parent) s.mapView = createLidarMap(parent, sizeOf(data.edited?.data), () => setMap(s, false));
    if (s.mapView) s.mapView.element.hidden = !on;
    update(true);
  }

  const RAYS = 120;
  function sampleMap(s, located) {
    if (!s.map || !s.mapView || !located) return;
    const o = located.origin.getWorldPosition(new T.Vector3());
    const forward = direction(located.origin, new T.Vector3(0, 0, 1));
    const heading = Math.atan2(forward.x, forward.z);
    if (!s.mapView.moved(o.x, o.z, heading)) return;
    const list = targets(s, located);
    const points = Array.from({ length: RAYS }, (_, i) => {
      const a = i / RAYS * Math.PI * 2;
      const cm = s.mode === "auto" ? cast(s, located, new T.Vector3(-Math.sin(a), 0, Math.cos(a)), 1200, list, true) : -1;
      return cm >= 15 ? { x: o.x + Math.sin(heading - a) * cm, z: o.z + Math.cos(heading - a) * cm } : null;
    });
    s.mapView.add(o.x, o.z, heading, points);
  }
  if (sensors.some((s) => s.part === "rplidar-a1")) {
    // A new run, or a car that goes back to its start, begins a new map.
    for (const name of ["start", "resetPosition"]) {
      const original = scene.model[name];
      if (original) scene.model[name] = (...args) => {
        const result = original(...args);
        sensors.forEach((s) => s.mapView?.clear());
        return result;
      };
    }
  }

  function render() {
    for (const s of sensors) {
      const el = ui.get(s.id);
      if (!el) continue;
      const b = boardSelect.value;
      const d = SENSOR_DEFS[s.part];
      const shared = connectionTableHtml(project.connections, s.mount || s.id);
      const html = shared || `<table class="arm-table"><thead><tr><th>${esc(d.short)}</th><th>${esc(s.part === "esp32-cam" ? "Connection" : BOARD_NAMES[b] || b)}</th></tr></thead><tbody>${
        sensorWiring(s.part, b, pins(s), Math.max(0, mpuIndex(s))).map(([a, c]) => `<tr><td>${esc(a)}</td><td>${esc(c)}</td></tr>`).join("")
      }</tbody></table>`;
      const w = el.querySelector(".sensor-wiring");
      if (w.innerHTML !== html) w.innerHTML = html;
      el.querySelector(".sensor-code").textContent = standalone(s);
    }
  }

  let previousTime = performance.now();
  function update(force = false) {
    if (project.circuit) { project.circuit.changed(); return; }
    const now = performance.now();
    if (!force && now - last < 150) return;
    const dt = Math.min(1, (now - previousTime) / 1000);
    previousTime = now;
    last = now;
    if (!T || !scene.scene) return;
    syncRobot();
    for (const s of sensors) {
      const located = locate(s);
      if (located?.model?.head) located.model.head.rotation.y -= dt * Math.PI * 2 * 5.5;
      sampleMap(s, located);
      const el = ui.get(s.id);
      // Motion must be sampled continuously to notice changes between program reads.
      if (s.part === "rcwl-0516" && s.mode === "auto" && located) motion(s, located);
      if ((s.part === "hc-sr501" || s.part === "mpu6050") && s.mode === "auto" && located) automaticValues(s);
      if (!el?.open && !s.range) continue;
      let text;
      if (SENSOR_DEFS[s.part].env) {
        const d = SENSOR_DEFS[s.part];
        text = "Reading: " + d.blocks.map((block) => {
          const v = read(s, block.id);
          return `${block.label.replace(/\?$/, "").replace(/\s*\([^)]*\)$/, "")}: ${typeof v === "boolean" ? (v ? "yes" : "no") : v + (block.unit ? " " + block.unit : "")}`;
        }).join(", ");
      } else if (s.part === "rplidar-a1") {
        text = `Reading: front ${read(s, "front")} cm, right ${read(s, "right")} cm, left ${read(s, "left")} cm (-1 = nothing)`;
      } else if (s.part === "esp32-cam") {
        text = s.camera ? "Camera view is showing" : "Camera view is hidden";
      } else {
        const v = read(s, SENSOR_DEFS[s.part].blocks[0].id);
        const words = {
          tcrt5000: ["black line (or no floor)", "light floor"],
          "ir-obstacle": ["something near (within 10 cm)", "clear"],
          "rcwl-0516": ["motion detected", "no motion"],
        }[s.part];
        text = "Reading: " + words[v ? 0 : 1];
      }
      const out = el?.querySelector(".sensor-reading");
      if (out && out.textContent !== text) out.textContent = text;
      if (s.view?.object.visible && located) {
        const v = s.view;
        located.origin.getWorldPosition(v.object.position);
        located.origin.getWorldQuaternion(v.object.quaternion);
        v.object.scale.setScalar(1 / unitsToCm);
        const pts = [];
        if (s.part === "rplidar-a1") {
          const list = targets(s, located);
          for (let i = 0; i < 36; i++) {
            const a = i / 36 * Math.PI * 2;
            const dir = new T.Vector3(-Math.sin(a), 0, Math.cos(a));
            const cm = s.mode === "auto" ? cast(s, located, dir, 1200, list, true) : read(s, "front");
            if (cm >= 15) pts.push(new T.Vector3(), dir.multiplyScalar(cm));
          }
        } else if (s.part === "ir-obstacle") {
          const cm = cast(s, located, new T.Vector3(0, 0, 1), 10, targets(s, located), true);
          if (cm >= 0) pts.push(new T.Vector3(), new T.Vector3(0, 0, cm));
        }
        v.beams.geometry.dispose();
        v.beams.geometry = new T.BufferGeometry().setFromPoints(pts);
      }
    }
  }

  let previewFrame = null;
  let eye = null, lastCamera = 0, cameraTarget = null;
  function renderCamera() {
    const s = sensors.find((x) => x.camera);
    if (!s) {
      if (previewFrame) previewFrame.hidden = true;
      return;
    }
    const now = performance.now();
    if (now - lastCamera < 100) return;
    lastCamera = now;
    const renderer = scene.view?.renderer;
    if (!renderer || !T) return;
    syncRobot();
    const located = locate(s);
    if (!located) return;
    if (!preview) {
      preview = document.createElement("canvas");
      preview.width = 320;
      preview.height = 240;
      preview.setAttribute("aria-label", "ESP32-CAM view");
      const parent = renderer.domElement.parentElement;
      if (getComputedStyle(parent).position === "static") parent.style.position = "relative";
      const frame = document.createElement("figure");
      frame.className = "world-window camera-window";
      preview.className = "sensor-camera-preview";
      frame.innerHTML = "<figcaption>Camera view (simulation)</figcaption>";
      frame.append(preview);
      parent.append(frame);
      previewFrame = frame;
    }
    if (!eye) eye = new T.PerspectiveCamera(46.8, 4 / 3, 0.05, 1500);
    located.origin.getWorldPosition(eye.position);
    located.origin.getWorldQuaternion(eye.quaternion);
    eye.rotateY(Math.PI);
    const forward = direction(located.origin, new T.Vector3(0, 0, 1));
    eye.position.addScaledVector(forward, 0.1 / unitsToCm);
    eye.near = 0.05 / unitsToCm;
    eye.updateProjectionMatrix();

    const hidden = sensors.filter((x) => x.view).map((x) => [x.view.object, x.view.object.visible]);
    hidden.forEach(([o]) => { o.visible = false; });
    // Render separately so the main view keeps its own camera and viewport.
    if (!cameraTarget) cameraTarget = new T.WebGLRenderTarget(320, 240);
    const previous = renderer.getRenderTarget();
    const pixels = new Uint8Array(320 * 240 * 4);
    try {
      renderer.setRenderTarget(cameraTarget);
      renderer.render(scene.scene, eye);
      renderer.readRenderTargetPixels(cameraTarget, 0, 0, 320, 240, pixels);
    } finally {
      renderer.setRenderTarget(previous);
      hidden.forEach(([o, visible]) => { o.visible = visible; });
    }
    const ctx = preview.getContext("2d");
    const image = ctx.createImageData(320, 240);
    for (let y = 0; y < 240; y++) {
      image.data.set(pixels.subarray((239 - y) * 320 * 4, (240 - y) * 320 * 4), y * 320 * 4);
    }
    for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
    ctx.putImageData(image, 0, 0);
    previewFrame.hidden = false;
  }

  if (sensors.length) {
    const original = scene.model.update;
    scene.model.update = (...args) => {
      const result = original?.(...args);
      update();
      return result;
    };
    scene.afterRender = renderCamera;
  }

  function conflicts() {
    if (!ws) return [];
    const issues = [];
    for (const b of ws.getAllBlocks(false)) {
      if (!b.isEnabled() || b.getRootBlock().type !== "start") continue;
      const f = find(b.type);
      if (!f) {
        if (removed(b.type)) issues.push({ block: b, level: "error", message: "This sensor was removed. Add it back or delete this block." });
        continue;
      }
      const d = SENSOR_DEFS[f.s.part];
      if (d.espOnly && boardSelect.value !== "esp32") {
        issues.push({ block: b, level: "warning", message: "RPLIDAR A1 works in the simulation. On a real robot it needs a classic ESP32." });
      } else if (!project.circuit && Object.values(pins(f.s)).some((p) => p < 0)) {
        issues.push({ block: b, level: "error", message: `${f.s.label} needs a free pin. Remove another part or choose a free pin.` });
      }
    }
    return issues;
  }

  const previousDigital = project.sensorDigital;
  project.sensorAnalog = (pin) => {
    const s = sensors.find((x) => {
      const d = SENSOR_DEFS[x.part];
      return d.env && d.analog && pins(x)[d.signals[0].pin] === Number(pin);
    });
    if (!s) return undefined;
    read(s, dFirst(s));
    return envAnalog(s, boardSelect.value === "esp32");
  };
  const dFirst = (s) => SENSOR_DEFS[s.part].blocks[0].id;
  // These sensors send their readings as fast pulses or I2C data, so the simulator answers for their generated functions.
  project.sensorFunction = (name, [channel]) => {
    const start = name.endsWith("_start"); // The simulated lidar is always ready.
    const s = sensors.find((x) => ["dht11", "mpu6050", "rplidar-a1"].includes(x.part) && (start && x.part === "rplidar-a1" ? name.slice(0, -6) : name) === `bb_sensor_${SENSOR_DEFS[x.part].key}_${x.id}`);
    if (!s) return undefined;
    if (s.part === "rplidar-a1") return start ? 0 : project.circuit ? -1 : read(s, Number(channel));
    if (project.circuit && !project.circuit.linked(s.mount, pins(s))) return s.part === "dht11" ? -1 : 0;
    return read(s, s.part === "dht11" ? (Number(channel) ? "humidity" : "temperature")
      : ["pitch", "roll", "ax", "ay", "az", "gx", "gy", "gz"][channel]);
  };
  project.sensorDigital = (pin) => {
    const env = sensors.find((x) => {
      const d = SENSOR_DEFS[x.part];
      return d.env && d.signals.some((sig) => pins(x)[sig.pin] === Number(pin));
    });
    if (env) {
      const d = SENSOR_DEFS[env.part];
      if (d.analog) return project.sensorAnalog(pin) > (boardSelect.value === "esp32" ? 2047 : 511) ? 1 : 0;
      if (env.part === "hc-sr501") return read(env, "motion") ? 1 : 0;
      if (env.part === "ttp223-touch") return read(env, "touched") ? 1 : 0;
      return 1;
    }
    const s = sensors.find((x) => {
      const d = SENSOR_DEFS[x.part];
      return d.signals.length === 1 && pins(x)[d.signals[0].pin] === Number(pin);
    });
    if (!s) return previousDigital?.(pin);
    const v = read(s, SENSOR_DEFS[s.part].blocks[0].id);
    return s.part === "ir-obstacle" ? (v ? 0 : 1) : (v ? 1 : 0);
  };

  return {
    sensors, read, render, conflicts, setMap,
    // Shows the camera window even before a program asks for it.
    showCamera(s) { s.cameraFirst = true; setCamera(s, true); scene.view && update(true); },
    // Keeps the sensors equal to the parts on the breadboard. Returns the definitions of new blocks.
    setParts(items) {
      const definitions = [];
      for (let i = sensors.length - 1; i >= 0; i--) {
        if (items.some((x) => x.mount === sensors[i].mount)) continue;
        ui.get(sensors[i].id)?.remove();
        ui.delete(sensors[i].id);
        sensors.splice(i, 1);
      }
      for (const item of items) {
        if (sensors.some((s) => s.mount === item.mount)) continue;
        const d = SENSOR_DEFS[item.part];
        const s = makeSensor("robot_" + safe(item.mount), item.part, { world: false, mount: item.mount, label: d.name + (item.no > 1 ? ` ${item.no}` : "") });
        s.mode = d.env ? "test" : "clear";
        sensors.push(s);
        definitions.push(...definitionsFor(project, s));
        addPanel(s);
      }
      return definitions;
    },
    panel: (mount) => ui.get(sensors.find((s) => s.mount === mount)?.id) || null,
    has: (type) => !!find(type) || removed(type),
    attach(workspace, system) { ws = workspace; pinSystem = system; render(); },
    blocks() { return sensors.flatMap((s) => Object.values(s.types).map((type) => ({ kind: "block", type }))); },
    expression(b) {
      const f = find(b.type);
      if (f) return read(f.s, f.kind);
      if (removed(b.type)) return b.type.startsWith("bb_sensor_lidar_") ? -1 : false;
      return undefined;
    },
    statement(b) {
      const f = find(b.type);
      if (f?.s.part === "esp32-cam") {
        setCamera(f.s, f.kind === "show");
        update(true);
      }
    },
    reset() {
      for (const s of sensors) {
        s.previous = null;
        s.until = 0;
        s.imu = null;
        if (s.part === "esp32-cam") setCamera(s, !!s.cameraFirst);
      }
    },
    arduino(api) {
      const used = new Map();
      const mark = (s) => {
        if (!used.has(s.id)) {
          const p = pins(s);
          const d = SENSOR_DEFS[s.part];
          if (!d.espOnly || api.esp32) {
            for (const sig of d.signals) {
              if (p[sig.pin] >= 0 && sig.kind !== "i2c") (sig.direction === "input" ? api.inp : api.out).add(p[sig.pin]);
            }
          }
          const c = d.env ? envCode(s, p, api.esp32, Math.max(0, mpuIndex(s))) : sensorCode(s, p, api.esp32);
          if (s.part === "rplidar-a1" && api.esp32) {
            const index = sensors.filter((x) => x.part === "rplidar-a1").indexOf(s);
            if (index === 1) c.header = c.header.replaceAll("Serial2", "Serial1");
            else if (index > 1) c.header = `#error "Use at most two RPLIDAR A1 sensors with one ESP32."\n` + c.header;
          }
          used.set(s.id, c);
        }
        return used.get(s.id);
      };
      return {
        expression(b) {
          const f = find(b.type);
          if (!f) {
            if (removed(b.type)) return b.type.startsWith("bb_sensor_lidar_") ? "-1" : "false";
            return undefined;
          }
          const c = mark(f.s);
          if (SENSOR_DEFS[f.s.part].env) return envExpression(f.s, f.kind, c);
          return f.s.part === "rplidar-a1" ? `${c.fn}(${ANGLES[f.kind]})` : `${c.fn}()`;
        },
        statement(b) {
          const f = find(b.type);
          if (f?.s.part === "esp32-cam") {
            return f.kind === "show"
              ? 'Serial.println("ESP32-CAM: join BuxinCam WiFi and open http://192.168.4.1");'
              : 'Serial.println("ESP32-CAM preview hidden in the simulation");';
          }
          if (removed(b.type) && b.type.startsWith("bb_sensor_cam_")) return "// Camera removed.";
          return undefined;
        },
        header() { return [...used.values()].map((c) => c.header).join(""); },
        setup() { return [...used.values()].flatMap((c) => c.setup || []); },
      };
    },
    save(result) {
      for (const s of sensors.filter((x) => x.world && Object.keys(x.settings).length)) {
        const meta = pinSystem?.metadata();
        const f = boardSelect.value === "esp32" ? "esp32" : "avr";
        const other = f === "esp32" ? "avr" : "esp32";
        const p = pins(s);
        const previous = result.bbWorldPins?.[s.id] || {};
        const otherPins = Object.entries(s.settings).map(([name, setting]) => {
          const v = meta?.memory?.[other]?.[setting];
          if (v !== null && v !== undefined) return Number(v);
          const config = project.config.pins.find((x) => x.name === setting);
          const initial = other === "esp32" ? config?.esp32 : config?.default;
          return initial ?? -1;
        });
        result.bbWorldPins ||= {};
        result.bbWorldPins[s.id] = {
          ...previous, [f]: Object.keys(s.settings).map((name) => p[name]), [other]: otherPins,
        };
      }
      return result;
    },
  };
}
