// Closed centre lines in centimetres, with the origin at the middle of the mat.

function oval() {
  const pts = [];
  const r = 22, half = 26;
  for (let i = 0; i <= 40; i++) {
    const a = -Math.PI / 2 + (i / 40) * Math.PI;
    pts.push([half + r * Math.cos(a), r * Math.sin(a)]);
  }
  for (let i = 0; i <= 40; i++) {
    const a = Math.PI / 2 + (i / 40) * Math.PI;
    pts.push([-half + r * Math.cos(a), r * Math.sin(a)]);
  }
  return pts;
}

function curves() {
  const pts = [];
  for (let i = 0; i < 360; i++) {
    const a = (i / 360) * Math.PI * 2;
    const wobble = 1 + 0.16 * Math.sin(3 * a) + 0.06 * Math.sin(5 * a + 1);
    pts.push([44 * wobble * Math.cos(a), 26 * wobble * Math.sin(a)]);
  }
  return pts;
}

function sharp() {
  return [
    [-46, -26], [-10, -26], [-10, -6], [14, -6], [14, -26], [46, -26],
    [46, 26], [20, 26], [0, 10], [-20, 26], [-46, 26],
  ];
}

export const TRACKS = [
  { id: "oval", name: "Oval (easy)", points: oval },
  { id: "curves", name: "Curves (medium)", points: curves },
  { id: "sharp", name: "Sharp turns (hard)", points: sharp },
];

const CELL = 0.2;

export function buildTrack(id, { width, depth, lineWidth }) {
  const def = TRACKS.find((t) => t.id === id) || TRACKS[0];
  const points = def.points();
  const cols = Math.round(width / CELL), rows = Math.round(depth / CELL);
  const cells = new Uint8Array(cols * rows);
  const radius = lineWidth / 2;
  const segments = [];
  let length = 0;

  for (let i = 0; i < points.length; i++) {
    const [ax, az] = points[i];
    const [bx, bz] = points[(i + 1) % points.length];
    const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz;
    if (!len2) continue;
    const len = Math.sqrt(len2);
    segments.push({ ax, az, dx, dz, len, len2, start: length });
    length += len;

    const c0 = Math.max(0, Math.floor((Math.min(ax, bx) - radius + width / 2) / CELL));
    const c1 = Math.min(cols - 1, Math.ceil((Math.max(ax, bx) + radius + width / 2) / CELL));
    const r0 = Math.max(0, Math.floor((Math.min(az, bz) - radius + depth / 2) / CELL));
    const r1 = Math.min(rows - 1, Math.ceil((Math.max(az, bz) + radius + depth / 2) / CELL));
    for (let r = r0; r <= r1; r++) {
      const z = (r + 0.5) * CELL - depth / 2;
      for (let c = c0; c <= c1; c++) {
        const x = (c + 0.5) * CELL - width / 2;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
        const ex = x - (ax + t * dx), ez = z - (az + t * dz);
        if (ex * ex + ez * ez <= radius * radius) cells[r * cols + c] = 1;
      }
    }
  }

  const isBlack = (x, z) => {
    const c = Math.floor((x + width / 2) / CELL), r = Math.floor((z + depth / 2) / CELL);
    return c >= 0 && r >= 0 && c < cols && r < rows && cells[r * cols + c] === 1;
  };

  // Distance along the loop of the nearest centre-line point.
  const progress = (x, z) => {
    let best = Infinity, along = 0;
    for (const s of segments) {
      const t = Math.max(0, Math.min(1, ((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.len2));
      const d = Math.hypot(x - (s.ax + t * s.dx), z - (s.az + t * s.dz));
      if (d < best) { best = d; along = s.start + t * s.len; }
    }
    return { along, offset: best };
  };

  const pointAt = (d) => {
    d = ((d % length) + length) % length;
    const s = segments.find((seg) => d <= seg.start + seg.len) || segments[segments.length - 1];
    const t = (d - s.start) / s.len;
    return [s.ax + t * s.dx, s.az + t * s.dz];
  };

  // Start a little way into the loop, facing along the line ahead.
  const [sx, sz] = pointAt(4);
  const [ax, az] = pointAt(11);
  const start = { x: sx, z: sz, heading: Math.atan2(ax - sx, az - sz) };

  return { id: def.id, name: def.name, points, cells, cols, rows, width, depth, length, start, isBlack, progress };
}
