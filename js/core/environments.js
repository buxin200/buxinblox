// The ready-made environments that suit a robot car.
import { newWorld, presetLine } from "./world-editor.js";
import { TRACKS } from "../../worlds/line-tracks/tracks.js";
import { PROJECT_WORLDS } from "../../worlds/registry.js";

const PICTURES = "assets/images/models/environments";
const NAMES = { empty: "Blank" };

export const environmentImage = (id) => `${PICTURES}/${id}.png`;

// One entry per world, and one per track for the line tracks. Blank comes first.
export function carEnvironments(templates) {
  const worlds = Object.values(templates).filter((t) => !PROJECT_WORLDS[t.id] && (!t.forBase || t.forBase === "robot-car"));
  worlds.sort((a, b) => (b.id === "empty") - (a.id === "empty"));
  return [
    ...worlds.flatMap((t) => t.id === "line-tracks"
      ? TRACKS.map((track) => ({ id: `track-${track.id}`, name: `Line track: ${track.name}`, template: t.id, track: track.id }))
      : [{ id: t.id, name: NAMES[t.id] || t.name, template: t.id }]),
    ...Object.entries(PROJECT_WORLDS).map(([id, name]) => ({ id, name, template: id })),
  ];
}

export function makeEnvironment(entry, templates, robotId) {
  const world = newWorld(templates[entry.template], `build:${robotId}`);
  if (entry.track) {
    const { line, start } = presetLine(entry.track);
    world.lines = [line];
    world.robots = [start];
  }
  world.name = entry.name;
  return world;
}

// Finds which ready-made environment a saved world came from.
export function environmentOf(world, list) {
  const same = list.filter((e) => e.template === world?.template);
  if (same.length < 2) return same[0] || null;
  const lengths = world.lines.map((l) => l.points.length);
  return same.find((e) => lengths.includes(TRACKS.find((t) => t.id === e.track)?.points().length)) || same[0];
}

const shape = (w) => JSON.stringify([
  w.objects.map(({ id, ...o }) => [o.type, o.x, o.z, o.rotation || 0, o.scale || 1, o.scaleX || 1, ...(o.off ? ["off"] : [])]),
  w.lines.map((l) => [l.points, !!l.closed]),
  w.robots.map((r) => [r.x, r.z, ((r.rotation % 360) + 360) % 360]),
]);

// True when objects, lines or the starting position differ from the ready-made version.
export function isChanged(world, entry, templates) {
  return shape(world) !== shape(makeEnvironment(entry, templates, ""));
}
