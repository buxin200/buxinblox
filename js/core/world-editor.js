import { registry, isWorld } from "../../worlds/registry.js";
import { loadWorld } from "./packages.js";
import { OBJECTS } from "../../worlds/object-sizes.js";
import { TRACKS, buildTrack } from "../../worlds/line-tracks/tracks.js";
import { carOnGround, hasTerrain, stepped, walk, kindOf } from "./world-signals.js";

export const WIDTH = 120;
export const DEPTH = 80;
// Worlds are 120 by 80 cm unless their template gives another size.
export const sizeOf = (world) => ({ width: world?.size?.[0] || WIDTH, depth: world?.size?.[1] || DEPTH });
const STORE = "bb2-built-worlds";
export const clone = (v) => JSON.parse(JSON.stringify(v));
export const uid = (prefix = "o") => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const radians = (d) => (d * Math.PI) / 180;

// Loads the basic worlds, and any other worlds that are asked for.
export async function loadWorldTemplates(more = []) {
  const ids = [...new Set([...registry, ...more.filter(isWorld)])];
  const worlds = await Promise.all(ids.map((id) => loadWorld(id)));
  return Object.fromEntries(worlds.filter((w) => w.editor).map((w) => [w.id, w]));
}

export function presetLine(id) {
  const track = buildTrack(id, { width: WIDTH, depth: DEPTH, lineWidth: 3.6 });
  return {
    line: { id: uid("l"), points: TRACKS.find((t) => t.id === id).points(), closed: true },
    start: { id: "start", x: track.start.x, z: track.start.z, rotation: (track.start.heading * 180) / Math.PI },
  };
}

export function newWorld(template, robot = "project:line-follower") {
  const e = template.editor;
  const world = {
    version: 1,
    id: uid("w"),
    name: `My ${template.name.toLowerCase()}`,
    template: template.id,
    robot,
    // A list so that more robots can be added later.
    robots: [{ id: "start", ...e.start }],
    objects: (e.objects || []).map((o) => ({
      id: uid(), type: o.type, x: o.x, z: o.z,
      rotation: o.rotation || 0, scale: o.scale || 1,
      ...(o.scaleX ? { scaleX: o.scaleX } : {}),
      ...(o.off ? { off: true } : {}),
    })),
    lines: [],
    ...(e.size ? { size: [...e.size] } : {}),
  };
  if (e.line) {
    const p = presetLine(e.line);
    world.lines.push(p.line);
    world.robots[0] = p.start;
  }
  return world;
}

const finite = (v) => typeof v === "number" && Number.isFinite(v);

export function validateWorld(w, templates) {
  if (!w || typeof w !== "object" || w.version !== 1) throw new Error("This file is not a BuxinBlox world.");
  if (!templates[w.template]) throw new Error("This world uses a type that is not available.");
  if (!Array.isArray(w.objects) || !Array.isArray(w.lines) || !Array.isArray(w.robots) || !w.robots.length) {
    throw new Error("This world file is missing its objects, lines or starting position.");
  }
  if (w.objects.length > 200 || w.lines.length > 50) throw new Error("This world has too many objects or lines.");
  const size = templates[w.template].editor?.size;
  const { width, depth } = sizeOf({ size });
  const inside = (x, z) => finite(x) && finite(z) && Math.abs(x) <= width / 2 && Math.abs(z) <= depth / 2;
  const ids = new Set();
  const id = (v) => {
    const result = typeof v === "string" && /^[\w-]+$/.test(v) && !ids.has(v) ? v : uid();
    ids.add(result);
    return result;
  };
  const objects = w.objects.map((o) => {
    if (!o || !Object.hasOwn(OBJECTS, o.type) || !inside(o.x, o.z) || !finite(o.rotation) || !finite(o.scale) || o.scale < 0.25 || o.scale > 3) {
      throw new Error("This world contains an object that could not be read.");
    }
    const item = { id: id(o.id), type: o.type, x: o.x, z: o.z, rotation: ((o.rotation % 360) + 360) % 360, scale: o.scale };
    if (o.scaleX !== undefined) {
      if (!finite(o.scaleX) || o.scaleX < 0.25 || o.scaleX > 3) throw new Error("This world contains an object with an invalid size.");
      item.scaleX = o.scaleX;
    }
    if (o.off === true) item.off = true;
    return item;
  });
  const lines = w.lines.map((l) => {
    if (!l || !Array.isArray(l.points) || l.points.length < 2 || l.points.length > 2000 ||
        !l.points.every((p) => Array.isArray(p) && inside(p[0], p[1]))) {
      throw new Error("This world contains a line that could not be read.");
    }
    return { id: id(l.id), points: l.points.map((p) => [p[0], p[1]]), closed: !!l.closed };
  });
  const r = w.robots[0];
  if (!r || !inside(r.x, r.z) || !finite(r.rotation)) throw new Error("This world has an invalid starting position.");
  return {
    version: 1,
    id: typeof w.id === "string" && /^[\w-]+$/.test(w.id) ? w.id : uid("w"),
    name: String(w.name || "My world").slice(0, 40),
    template: w.template,
    robot: typeof w.robot === "string" ? w.robot : "project:line-follower",
    robots: [{ id: "start", x: r.x, z: r.z, rotation: ((r.rotation % 360) + 360) % 360 }],
    objects,
    lines,
    ...(size ? { size: [...size] } : {}),
  };
}

export function loadWorlds(templates) {
  let raw = null;
  try {
    raw = localStorage.getItem(STORE);
    if (!raw) return { version: 1, current: null, worlds: [] };
    const data = JSON.parse(raw);
    if (!Array.isArray(data.worlds)) throw new Error("Invalid worlds");
    const worlds = [];
    let lost = false;
    for (const w of data.worlds) {
      try { worlds.push(validateWorld(w, templates)); } catch (e) { lost = true; }
    }
    if (lost) {
      localStorage.setItem(STORE + "-backup", raw);
      return { version: 1, current: data.current, worlds, error: "Some saved worlds could not be opened. A backup was kept in this browser." };
    }
    return { version: 1, current: data.current, worlds };
  } catch (e) {
    // Keep a copy so that unreadable saved data is not lost.
    try { if (raw) localStorage.setItem(STORE + "-backup", raw); } catch (x) {}
    return { version: 1, current: null, worlds: [], error: "Some saved worlds could not be opened. A backup was kept in this browser." };
  }
}

export function saveWorlds(data) {
  try {
    localStorage.setItem(STORE, JSON.stringify({ version: 1, current: data.current, worlds: data.worlds }));
    return true;
  } catch (e) {
    return false;
  }
}

export function pose(world) {
  const r = world.robots[0];
  return { x: r.x, z: r.z, heading: radians(r.rotation) };
}

export function limit(x, z, margin = 0, world = null) {
  const { width, depth } = sizeOf(world);
  return {
    x: clamp(x, -width / 2 + margin, width / 2 - margin),
    z: clamp(z, -depth / 2 + margin, depth / 2 - margin),
  };
}

function local(o, x, z) {
  const a = radians(o.rotation || 0);
  const dx = x - o.x, dz = z - o.z;
  return {
    x: Math.cos(a) * dx - Math.sin(a) * dz,
    z: Math.sin(a) * dx + Math.cos(a) * dz,
  };
}

// Collision pieces for one object.
function pieces(o) {
  const d = OBJECTS[o.type];
  if (!d?.solid || (o.off && d.source === "person")) return [];
  const s = o.scale || 1;
  if (d.shape === "goal") {
    const a = radians(o.rotation || 0);
    const toWorld = (lx, lz) => ({
      x: o.x + Math.cos(a) * lx + Math.sin(a) * lz,
      z: o.z - Math.sin(a) * lx + Math.cos(a) * lz,
    });
    return [
      { ...toWorld(-12 * s, 0), rotation: o.rotation, shape: "box", width: 1 * s, depth: 6 * s },
      { ...toWorld(12 * s, 0), rotation: o.rotation, shape: "box", width: 1 * s, depth: 6 * s },
      { ...toWorld(0, -3 * s), rotation: o.rotation, shape: "box", width: 24 * s, depth: 0.8 * s },
    ];
  }
  return [{
    x: o.x, z: o.z, rotation: o.rotation || 0, shape: d.shape,
    width: d.width * s * (o.scaleX || 1), depth: d.depth * s,
  }];
}

function hits(c, p) {
  if (p.shape === "circle") return Math.hypot(c.x - p.x, c.z - p.z) < c.r + p.width / 2;
  const q = local(p, c.x, c.z);
  const nx = clamp(q.x, -p.width / 2, p.width / 2);
  const nz = clamp(q.z, -p.depth / 2, p.depth / 2);
  return Math.hypot(q.x - nx, q.z - nz) < c.r;
}

export function robotCircles(p) {
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  const circles = [];
  for (const offset of [-5.4, -1.8, 1.8, 5.4]) {
    for (const side of [-3.3, 0, 3.3]) {
      circles.push({
        x: p.x + fx * offset + fz * side,
        z: p.z + fz * offset - fx * side,
        r: 3.55,
      });
    }
  }
  return circles;
}

export function robotHit(world, p) {
  const circles = robotCircles(p);
  const { width, depth } = sizeOf(world);
  if (circles.some((c) => Math.abs(c.x) + c.r > width / 2 + 0.01 || Math.abs(c.z) + c.r > depth / 2 + 0.01)) {
    return { type: "edge", name: "the edge of the world" };
  }
  for (const o of world.objects) {
    const d = OBJECTS[o.type];
    if (!d?.solid || Math.hypot(o.x - p.x, o.z - p.z) > Math.hypot(d.width * (o.scaleX || 1), d.depth) * (o.scale || 1) / 2 + 12) continue;
    const ps = pieces(o);
    if (ps.some((piece) => circles.some((c) => hits(c, piece)))) {
      return { type: o.type, name: "a " + OBJECTS[o.type].name.toLowerCase(), object: o };
    }
  }
  return null;
}

export function inFinish(world, p) {
  return world.objects.some((o) => {
    if (!OBJECTS[o.type]?.finish) return false;
    const d = OBJECTS[o.type];
    const q = local(o, p.x, p.z);
    return Math.abs(q.x) <= (d.width * o.scale) / 2 && Math.abs(q.z) <= (d.depth * o.scale) / 2;
  });
}

// Adds collisions to a robot only when it runs in an edited world.
export function attachPhysics(state, source, onEvent = () => {}) {
  const world = clone(source);
  const originalStep = state.step;
  const terrain = hasTerrain(world);
  const walkers = () => world.objects.filter((o) => kindOf(o) === "person");
  let ground = null; // How the car sits on the ground, for worlds with ramps.
  let finished = false;
  let lastMessage = "";

  const report = (kind, message) => {
    if (message === lastMessage) return;
    lastMessage = message;
    onEvent(kind, message);
  };

  const blocked = (p) => robotHit(world, p) || (terrain && ground && stepped(ground, carOnGround(world, p)));

  // A car that turns on the spot against a wall or a ramp slips a little to the side, as real wheels do.
  const slide = (before, after) => {
    if (Math.abs(after.heading - before.heading) < 1e-4 || Math.hypot(after.x - before.x, after.z - before.z) > 0.006) return false;
    for (let i = 0; i < 24; i++) {
      const a = i * Math.PI / 4, far = [0.05, 0.15, 0.3][Math.floor(i / 8)];
      const p = { ...after, x: after.x + Math.sin(a) * far, z: after.z + Math.cos(a) * far };
      if (blocked(p)) continue;
      state.x = after.x = p.x;
      state.z = after.z = p.z;
      return true;
    }
    return false;
  };

  state.step = (seconds) => {
    const before = state.pose();
    originalStep(seconds);
    const after = state.pose();

    const body = robotCircles(after);
    for (const person of walkers()) {
      const r = OBJECTS[person.type].width * (person.scale || 1) / 2;
      walk(person, seconds, (x, z) => {
        const spot = limit(x, z, r, world);
        return spot.x === x && spot.z === z
          && !body.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + r + 1)
          && !world.objects.some((o) => o !== person && pieces(o).some((p) => hits({ x, z, r }, p)));
      });
    }

    // Push balls before checking solid collisions.
    for (const ball of world.objects.filter((o) => OBJECTS[o.type]?.pushable)) {
      const br = (OBJECTS.ball.width * ball.scale) / 2;
      for (const c of robotCircles(after)) {
        const dx = ball.x - c.x, dz = ball.z - c.z;
        const distance = Math.hypot(dx, dz);
        if (distance >= c.r + br) continue;
        const ux = distance > 0.0001 ? dx / distance : Math.sin(after.heading);
        const uz = distance > 0.0001 ? dz / distance : Math.cos(after.heading);
        const next = limit(c.x + ux * (c.r + br + 0.01), c.z + uz * (c.r + br + 0.01), br, world);
        const blocked = world.objects.some((o) => o !== ball && pieces(o).some((p) => hits({ ...next, r: br }, p)));
        if (!blocked) { ball.x = next.x; ball.z = next.z; }
      }
    }

    let hit = robotHit(world, after);
    if (hit && slide(before, after)) hit = null;
    if (terrain && !hit) {
      let now = carOnGround(world, after);
      if (ground && stepped(ground, now) && slide(before, after)) now = carOnGround(world, after);
      if (ground && stepped(ground, now)) hit = { type: "step", name: "the side of a ramp" };
      else ground = now;
    }
    if (hit) {
      const previous = robotHit(world, before);
      if (!previous) {
        state.place(before);
        report("collision", `The robot bumped into ${hit.name}. Turn or move backward to continue.`);
      } else {
        // If the starting position overlaps an object, allow the robot to leave it.
        const bounded = limit(after.x, after.z, 5.5, world);
        state.x = bounded.x;
        state.z = bounded.z;
      }
    } else if (lastMessage && !finished) {
      lastMessage = "";
    }

    if (!finished && inFinish(world, state)) {
      finished = true;
      report("finish", "Well done! Your robot reached the finish zone.");
    }
  };

  return {
    world,
    get ground() { return terrain ? ground : null; },
    settle() { ground = terrain ? carOnGround(world, state) : null; },
    // Moves or switches an object now and for the next start. Returns false when the car is in the way.
    change(id, values) {
      const saved = source.objects.find((o) => o.id === id);
      const live = world.objects.find((o) => o.id === id);
      if (!saved || !live) return false;
      const next = { ...live, ...values };
      if (("x" in values || "z" in values) && robotHit({ size: world.size, objects: [next] }, state)?.object) return false;
      for (const o of [saved, live]) {
        Object.assign(o, values);
        if (!o.off) delete o.off;
      }
      if ("x" in values || "z" in values) for (const key of ["home", "along", "way"]) delete live[key];
      return true;
    },
    reset() {
      world.objects = clone(source.objects);
      ground = null;
      finished = false;
      lastMessage = "";
    },
  };
}

export function worldTrack(world) {
  const segments = [];
  for (const line of world.lines) {
    const pts = line.points;
    for (let i = 0; i < pts.length - 1; i++) segments.push([pts[i], pts[i + 1]]);
    if (line.closed && pts.length > 2) segments.push([pts[pts.length - 1], pts[0]]);
  }
  const radius = 1.8;
  return {
    id: "edited",
    start: pose(world),
    isBlack(x, z) {
      for (const [[ax, az], [bx, bz]] of segments) {
        const dx = bx - ax, dz = bz - az;
        const len = dx * dx + dz * dz;
        const t = len ? clamp(((x - ax) * dx + (z - az) * dz) / len, 0, 1) : 0;
        if (Math.hypot(x - (ax + t * dx), z - (az + t * dz)) <= radius) return true;
      }
      return false;
    },
  };
}

export function worldRunUrl(world) {
  const [kind, ...rest] = world.robot.split(":");
  const id = rest.join(":");
  const key = kind === "build" ? "build" : "project";
  return `index.html?${key}=${encodeURIComponent(id)}&world=${encodeURIComponent(world.id)}`;
}

export function distanceAhead(world, p, max = 200) {
  if (!world) return max;
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  const front = 9;
  const startX = p.x + fx * front, startZ = p.z + fz * front;
  const { width, depth } = sizeOf(world);
  for (let d = 0; d <= max; d += 0.5) {
    const x = startX + fx * d, z = startZ + fz * d;
    if (Math.abs(x) > width / 2 || Math.abs(z) > depth / 2) return d;
    for (const o of world.objects) {
      if (pieces(o).some((piece) => hits({ x, z, r: 0.1 }, piece))) return d;
    }
  }
  return max;
}

// Loads the models that an opened world shows, so it can be drawn straight away.
export async function withModels(edited) {
  const { prepareObjects } = await import("../../worlds/objects.js");
  await prepareObjects(edited.data.objects.map((o) => o.type)).catch((e) => console.warn(e));
  return edited;
}

export async function requestedWorld() {
  const params = new URLSearchParams(location.search);
  const built = params.get("build");
  if (built && !params.get("world")) {
    try {
      const saved = JSON.parse(localStorage.getItem("bb2-built-robots") || "null");
      const robot = saved?.robots?.find((r) => r.id === built);
      if (robot?.world) {
        // Load only the world that this robot uses.
        const templates = isWorld(robot.world.template)
          ? { [robot.world.template]: await loadWorld(robot.world.template) } : {};
        const world = validateWorld(robot.world, templates);
        return await withModels({ data: world, template: templates[world.template] });
      }
    } catch (e) {
      throw new Error("This robot's environment could not be opened. " + (e.message || ""));
    }
  }
  const id = params.get("world");
  if (!id) return null;
  const templates = await loadWorldTemplates();
  const data = loadWorlds(templates);
  const world = data.worlds.find((w) => w.id === id);
  if (!world) throw new Error("This world was not found in this browser. Open Worlds and choose another world.");
  return withModels({ data: world, template: templates[world.template] });
}

export const worldCamera = {
  position: [0, 120, 110], target: [0, 0, 0], minDistance: 15, maxDistance: 500, far: 1200,
};
