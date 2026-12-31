import { TRACKS, buildTrack } from "./line-tracks/tracks.js";
import { buildClassroom } from "./line-tracks/classroom.js";

export default {
  id: "line-tracks",
  name: "Line tracks",
  version: 1,
  background: 0xdfe9f5,
  camera: { position: [0, 120, 110], target: [0, 0, 0], minDistance: 15, maxDistance: 500, far: 1200 },
  explain: "A classroom table with three line tracks: oval, curves and sharp turns.",
  track: { width: 120, depth: 80, lineWidth: 3.6 },
  tracks: TRACKS,
  buildTrack,

  build({ T, scene, shapes }) {
    return buildClassroom(T, scene, shapes, this.track);
  },
  editor: {
    ground: 0xf6f6f6,
    line: "oval",
    start: { x: 0, z: 0, rotation: 0 },
    objects: [],
  },
};
