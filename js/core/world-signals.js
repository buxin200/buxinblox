// What the sensors can notice in a world: gas, lamps, flames, claps, moving people and ramps.
// Everything here is worked out from positions only, so a car reacts through its sensors.
import { OBJECTS } from "../../worlds/object-sizes.js";

const rad = (d) => (d * Math.PI) / 180;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const near = (d, half) => 1 / (1 + (d / half) ** 2);

export const isOn = (o) => !o.off;
export const kindOf = (o) => OBJECTS[o.type]?.source || "";
export const hasSwitch = (o) => ["gas", "light", "flame", "person"].includes(kindOf(o));
export const canDrag = (o) => !!OBJECTS[o.type] && !OBJECTS[o.type].fixed;

// Height of the part of a source that sends out light, sound or heat.
export const sourceHeight = (o) => (OBJECTS[o.type].glow || OBJECTS[o.type].height / 2) * (o.scale || 1);

const sources = (world, kind) => world.objects.filter((o) => kindOf(o) === kind && isOn(o));

// Pretend gas is strongest at the leak and fades in every direction.
export function gasAt(world, x, z) {
  let level = 5;
  for (const o of sources(world, "gas")) {
    const d = Math.hypot(x - o.x, z - o.z);
    level += 95 * Math.exp(-((d / (24 * (o.scale || 1))) ** 2));
  }
  return Math.min(100, level);
}

// at and facing are { x, y, z }. clear(point, id) is false when something blocks the view.
export function lightAt(world, at, facing, clear, room = 0) {
  let level = room;
  for (const o of sources(world, "light")) {
    const v = { x: o.x - at.x, y: sourceHeight(o) - at.y, z: o.z - at.z };
    const d = Math.hypot(v.x, v.y, v.z) || 0.001;
    const ahead = Math.max(0, (v.x * facing.x + v.y * facing.y + v.z * facing.z) / d);
    const open = clear({ x: o.x, y: sourceHeight(o), z: o.z }, o.id) ? 1 : 0.12;
    level += 100 * near(d, 32 * (o.scale || 1)) * (0.2 + 0.8 * ahead) * open;
  }
  return Math.min(100, level);
}

// A flame sensor sees about 30 degrees to each side.
export function flameAt(world, at, facing, clear) {
  let level = 0;
  for (const o of sources(world, "flame")) {
    const v = { x: o.x - at.x, y: sourceHeight(o) - at.y, z: o.z - at.z };
    const d = Math.hypot(v.x, v.z) || 0.001;
    const side = Math.acos(clamp((v.x * facing.x + v.z * facing.z) / d, -1, 1)) * 180 / Math.PI;
    if (side > 35 || d > 120) continue;
    if (!clear({ x: o.x, y: sourceHeight(o), z: o.z }, o.id)) continue;
    level += 100 * near(d, 36 * (o.scale || 1)) * Math.cos(rad(side));
  }
  return Math.min(100, level);
}

export const CLAP_MS = 300;

export function soundAt(claps, x, z, now) {
  let level = 8;
  for (const c of claps) {
    const age = now - c.time;
    if (age < 0 || age > CLAP_MS) continue;
    level = Math.max(level, 92 * near(Math.hypot(x - c.x, z - c.z), 260));
  }
  return level;
}

/* ---------- Ramps, platforms and hills ---------- */

export const hasTerrain = (world) => world.objects.some((o) => OBJECTS[o.type]?.terrain);

export function heightAt(world, x, z) {
  let best = 0;
  for (const o of world.objects) {
    const d = OBJECTS[o.type];
    if (!d?.terrain) continue;
    const s = o.scale || 1, a = rad(o.rotation || 0);
    const dx = x - o.x, dz = z - o.z;
    const lx = Math.cos(a) * dx - Math.sin(a) * dz, lz = Math.sin(a) * dx + Math.cos(a) * dz;
    const h = d.height * s;
    if (d.terrain === "hill") {
      const r = Math.hypot(lx, lz) / (d.width * s / 2);
      if (r < 1) best = Math.max(best, h * (1 + Math.cos(Math.PI * r)) / 2);
      continue;
    }
    const w = d.width * s * (o.scaleX || 1) / 2, l = d.depth * s / 2;
    if (Math.abs(lx) > w + 0.01 || Math.abs(lz) > l + 0.01) continue;
    // A ramp rises towards its local +Z side.
    best = Math.max(best, d.terrain === "ramp" ? h * clamp((lz + l) / (2 * l), 0, 1) : h);
  }
  return best;
}

const AXLE = 5.2, SIDE = 5.9; // From the centre of the car to its wheels.

// How the car sits on its four wheels: height, pitch and roll, and the height under each wheel.
export function carOnGround(world, p) {
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  const at = (f, s) => heightAt(world, p.x + fx * f + fz * s, p.z + fz * f - fx * s);
  const wheels = [at(AXLE, SIDE), at(AXLE, -SIDE), at(-AXLE, SIDE), at(-AXLE, -SIDE)];
  const [fl, fr, bl, br] = wheels;
  return {
    wheels,
    y: (fl + fr + bl + br) / 4,
    pitch: Math.atan2((bl + br - fl - fr) / 2, 2 * AXLE),
    roll: Math.atan2((fl + bl - fr - br) / 2, 2 * SIDE),
  };
}

// A wheel can climb a step of 1 cm, and roll down from an edge that is at most 5.5 cm high.
export const STEP = 1, DROP = 5.5;
export const stepped = (a, b) => a.wheels.some((h, i) => b.wheels[i] - h > STEP || h - b.wheels[i] > DROP);

/* ---------- People ---------- */

const WALK = 11; // cm per second

// Moves a person along a straight path and back again. free(x, z) is false where something is in the way.
export function walk(person, seconds, free) {
  if (!isOn(person)) return;
  const length = 60 * (person.scale || 1);
  person.along ??= 0;
  person.way ??= 1;
  person.home ??= { x: person.x, z: person.z, rotation: person.rotation || 0 };
  const a = rad(person.home.rotation);
  const next = person.along + person.way * WALK * seconds;
  const x = person.home.x + Math.sin(a) * next, z = person.home.z + Math.cos(a) * next;
  if (next > length || next < 0 || !free(x, z)) {
    person.way = -person.way;
    person.rotation = person.home.rotation + (person.way > 0 ? 0 : 180);
    return;
  }
  person.along = next;
  person.x = x;
  person.z = z;
}
