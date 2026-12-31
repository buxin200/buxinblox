export function segmentDistance(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const len = dx * dx + dz * dz;
  const t = len ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / len)) : 0;
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}

export function lineDistance(line, x, z) {
  let best = Infinity;
  const pts = line.points;
  for (let i = 0; i < pts.length - 1; i++) best = Math.min(best, segmentDistance(x, z, pts[i], pts[i + 1]));
  if (line.closed && pts.length > 2) best = Math.min(best, segmentDistance(x, z, pts[pts.length - 1], pts[0]));
  return best;
}
