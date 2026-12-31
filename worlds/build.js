// Small helpers for the world files. Sizes are in centimetres.

// Straight walls from x1,z1 to x2,z2, made of one stretched piece each.
export function wall(type, length, thickness) {
  return (x1, z1, x2, z2) => {
    const d = Math.hypot(x2 - x1, z2 - z1) + thickness; // Reaches the far side of a corner.
    const n = Math.ceil(d / (length * 3)); // One piece can be up to three times its own length.
    const across = Math.abs(x2 - x1) >= Math.abs(z2 - z1);
    return Array.from({ length: n }, (_, i) => {
      const t = (i + 0.5) / n;
      const sx = Math.sign(x2 - x1) * thickness / 2, sz = Math.sign(z2 - z1) * thickness / 2;
      return {
        type, scaleX: d / n / length, rotation: across ? 0 : 90,
        x: x1 - sx + (x2 - x1 + 2 * sx) * t, z: z1 - sz + (z2 - z1 + 2 * sz) * t,
      };
    });
  };
}

export const roomWall = wall("room-wall", 24, 3);
export const mazeWall = wall("maze-wall", 30, 2);

// Four walls just inside the edges of a world.
export function outside(width, depth, make = roomWall, inset = 1.5) {
  const x = width / 2 - inset, z = depth / 2 - inset;
  return [...make(-x, -z, x, -z), ...make(-x, z, x, z), ...make(-x, -z, -x, z), ...make(x, -z, x, z)];
}

// Reads a maze drawn with +, -- and |. Every cell is 30 cm wide.
export function mazeWalls(rows, cell = 30) {
  const across = (rows[0].length - 1) / 3, down = (rows.length - 1) / 2;
  const X = (i) => (i - across / 2) * cell, Z = (j) => (j - down / 2) * cell;
  const walls = [];
  // Joins neighbouring pieces into one long wall.
  const runs = (count, filled, add) => {
    for (let i = 0; i < count; i++) {
      if (!filled(i)) continue;
      const from = i;
      while (i + 1 < count && filled(i + 1)) i++;
      add(from, i + 1);
    }
  };
  for (let j = 0; j <= down; j++) {
    runs(across, (i) => rows[j * 2][i * 3 + 1] === "-", (a, b) => walls.push(...mazeWall(X(a), Z(j), X(b), Z(j))));
  }
  for (let i = 0; i <= across; i++) {
    runs(down, (j) => rows[j * 2 + 1][i * 3] === "|", (a, b) => walls.push(...mazeWall(X(i), Z(a), X(i), Z(b))));
  }
  return walls;
}

export const camera = { position: [0, 120, 110], target: [0, 0, 0], minDistance: 15, maxDistance: 500, far: 1200 };

// Floor drawing helpers for the paint functions. The middle of the world is 0, 0.
export function tiles(c, width, depth, size, light, dark) {
  c.fillStyle = light;
  c.fillRect(-width / 2, -depth / 2, width, depth);
  c.fillStyle = dark;
  for (let i = 0; i * size < width; i++) for (let j = 0; j * size < depth; j++) {
    if ((i + j) % 2) c.fillRect(-width / 2 + i * size, -depth / 2 + j * size, size, size);
  }
}

export function stripes(c, x, z, w, d, colour = "#f5b301", other = "#1f2937") {
  c.save();
  c.beginPath();
  c.rect(x, z, w, d);
  c.clip();
  c.fillStyle = colour;
  c.fillRect(x, z, w, d);
  c.fillStyle = other;
  for (let i = -d; i < w + d; i += 6) {
    c.beginPath();
    c.moveTo(x + i, z); c.lineTo(x + i + 3, z); c.lineTo(x + i + 3 - d, z + d); c.lineTo(x + i - d, z + d);
    c.fill();
  }
  c.restore();
}

export function label(c, text, x, z, size = 5, colour = "#475569") {
  c.fillStyle = colour;
  c.font = `bold ${size}px Arial`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(text, x, z);
}
