// Models for the lamps, leaks, flames, people, ramps, walls and furniture in the project worlds.
// Sizes match object-sizes.js. Sources have userData.setOn(on) to show whether they are switched on.
import { OBJECTS } from "./object-sizes.js";

function tools(T, g) {
  const materials = new Map();
  const mat = (color, extra = {}) => {
    const key = color + JSON.stringify(extra);
    if (!materials.has(key)) materials.set(key, new T.MeshStandardMaterial({ color, roughness: 0.8, ...extra }));
    return materials.get(key);
  };
  const put = (geometry, material, x, y, z, parent = g) => {
    const m = new T.Mesh(geometry, typeof material === "number" ? mat(material) : material);
    m.position.set(x, y, z);
    if (m.material.isMeshBasicMaterial && m.material.transparent) m.raycast = () => {}; // Light and gas can be clicked through.
    parent.add(m);
    return m;
  };
  return {
    mat, put,
    // y is the bottom of the piece.
    box: (w, h, d, c, x, y, z, parent) => put(new T.BoxGeometry(w, h, d), c, x, y + h / 2, z, parent),
    cyl: (top, bottom, h, c, x, y, z, parent) => put(new T.CylinderGeometry(top, bottom, h, 20), c, x, y + h / 2, z, parent),
    ball: (r, c, x, y, z, parent) => put(new T.SphereGeometry(r, 18, 12), c, x, y, z, parent),
    // A soft see-through shape. Sensors ignore these.
    haze: (color, opacity) => new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
    glow: (color) => new T.MeshBasicMaterial({ color }),
  };
}

const wall = (type, colour, top) => (T, g) => {
  const d = OBJECTS[type];
  const { box } = tools(T, g);
  box(d.width, d.height, d.depth, colour, 0, 0, 0);
  box(d.width + 0.02, 0.6, d.depth + 0.3, top, 0, d.height - 0.3, 0);
};

function picture(T, w, h, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext("2d"), w, h);
  return new T.CanvasTexture(canvas);
}

const sign = (colour, round, draw) => (T, g) => {
  const { cyl, put, mat } = tools(T, g);
  cyl(1.6, 2, 0.6, 0x555b63, 0, 0, 0);
  cyl(0.35, 0.35, 11, 0x9aa3ad, 0, 0, 0);
  const plate = put(new T.CylinderGeometry(3.6, 3.6, 0.4, round), colour, 0, 13.3, 0);
  plate.rotation.set(Math.PI / 2, round === 8 ? Math.PI / 8 : Math.PI / 4, 0);
  const face = new T.MeshStandardMaterial({
    transparent: true, roughness: 0.8,
    map: picture(T, 256, 256, (c) => {
      c.fillStyle = c.strokeStyle = "#ffffff";
      c.lineWidth = 22;
      c.lineCap = c.lineJoin = "round";
      c.textAlign = "center";
      c.textBaseline = "middle";
      draw(c);
    }),
  });
  for (const side of [1, -1]) {
    const m = put(new T.PlaneGeometry(5, 5), face, 0, 13.3, side * 0.24);
    if (side < 0) m.rotation.y = Math.PI;
  }
  mat(colour);
};

const arrow = (way) => (c) => {
  c.beginPath();
  c.moveTo(128 - way * 70, 200);
  c.lineTo(128 - way * 70, 110);
  c.lineTo(128 + way * 80, 110);
  c.moveTo(128 + way * 35, 62);
  c.lineTo(128 + way * 82, 110);
  c.lineTo(128 + way * 35, 158);
  c.stroke();
};

// A wedge that rises towards +Z.
function wedge(T, w, h, d) {
  const x = w / 2, z = d / 2;
  const p = [[-x, 0, -z], [x, 0, -z], [-x, 0, z], [x, 0, z], [-x, h, z], [x, h, z]];
  const faces = [[0, 4, 5], [0, 5, 1], [2, 3, 5], [2, 5, 4], [0, 2, 4], [1, 5, 3], [0, 1, 3], [0, 3, 2]];
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(faces.flat().flatMap((i) => p[i]), 3));
  geometry.computeVertexNormals();
  return geometry;
}

const ramp = (type, colour) => (T, g) => {
  const d = OBJECTS[type];
  const { put, box } = tools(T, g);
  put(wedge(T, d.width, d.height, d.depth), colour, 0, 0, 0);
  // Stripes show which way is up.
  const slope = Math.atan2(d.height, d.depth);
  for (const t of [0.25, 0.5, 0.75]) {
    const stripe = box(d.width - 4, 0.12, 0.9, 0xffffff, 0, 0, 0);
    stripe.position.set(0, d.height * t + 0.05, d.depth * (t - 0.5));
    stripe.rotation.x = -slope;
  }
};

export const SCENERY = {
  "room-wall": wall("room-wall", 0xc4bcab, 0x9c917c),
  "maze-wall": wall("maze-wall", 0x4f8f6b, 0x2f6b4a),

  "gas-leak"(T, g) {
    const { cyl, box, ball, haze, put } = tools(T, g);
    cyl(1.3, 1.6, 0.5, 0x8a94a8, 0, 0, 0);
    cyl(0.7, 0.7, 3, 0xd9a514, 0, 0, 0);
    const across = cyl(0.7, 0.7, 6, 0xd9a514, 0, 0, 0);
    across.rotation.z = Math.PI / 2;
    across.position.y = 3;
    box(0.5, 0.9, 0.5, 0x1f2937, 1, 3, 0);
    const cloud = new T.Group();
    g.add(cloud);
    for (const [r, x, y, z] of [[3.4, 0.5, 5, 0], [2.6, 3, 6.4, 1.5], [2.4, -2.6, 6, -1.4]]) ball(r, haze(0x86d36b, 0.4), x, y, z, cloud);
    // The coloured floor shows about where the program's warning level starts.
    const zone = put(new T.CircleGeometry(23, 48), haze(0x86d36b, 0.22), 0, 0.12, 0, cloud);
    zone.rotation.x = -Math.PI / 2;
    g.userData.setOn = (on) => { cloud.visible = on; };
  },

  lamp(T, g) {
    const { cyl, ball, haze, glow, put, mat } = tools(T, g);
    cyl(2.2, 2.5, 1, 0x374151, 0, 0, 0);
    cyl(0.35, 0.35, 7, 0x9aa3ad, 0, 1, 0);
    const bulb = ball(1.8, glow(0xfff2b0), 0, 9, 0);
    cyl(1.6, 3, 2.6, 0xf59e0b, 0, 10.2, 0);
    const light = new T.Group();
    g.add(light);
    ball(4, haze(0xffe9a0, 0.28), 0, 9, 0, light);
    for (const [r, a] of [[12, 0.22], [24, 0.13], [38, 0.08]]) {
      put(new T.CircleGeometry(r, 48), haze(0xffe28a, a), 0, 0.1 + r / 400, 0, light).rotation.x = -Math.PI / 2;
    }
    const dark = mat(0x4b5563);
    const lit = bulb.material;
    g.userData.setOn = (on) => { light.visible = on; bulb.material = on ? lit : dark; };
  },

  flame(T, g) {
    const { cyl, box, put, glow, haze } = tools(T, g);
    cyl(3.3, 3.5, 0.6, 0x6b7280, 0, 0, 0);
    for (const a of [0, 1.05, 2.1]) {
      const log = box(5.4, 1.2, 1.2, 0x7a5230, 0, 0.7, 0);
      log.rotation.y = a;
    }
    const fire = new T.Group();
    g.add(fire);
    put(new T.ConeGeometry(2.2, 7, 14), glow(0xff7a1a), 0, 5.2, 0, fire);
    put(new T.ConeGeometry(1.2, 4.6, 12), glow(0xffd23f), 0.5, 4.4, 0.9, fire);
    put(new T.ConeGeometry(1.1, 4.8, 12), glow(0xffa51f), -1.2, 4, -0.6, fire);
    put(new T.CircleGeometry(12, 40), haze(0xff9a3d, 0.22), 0, 0.1, 0, fire).rotation.x = -Math.PI / 2;
    g.userData.setOn = (on) => { fire.visible = on; };
  },

  "clap-button"(T, g) {
    const { box, cyl, put, haze } = tools(T, g);
    box(7, 5, 7, 0x334155, 0, 0, 0);
    cyl(2.7, 2.9, 0.7, 0xe5e7eb, 0, 5, 0);
    const cap = cyl(2.2, 2.2, 1.4, 0xe11d48, 0, 5.6, 0);
    const wave = put(new T.RingGeometry(5, 6.2, 40), haze(0xe11d48, 0.75), 0, 0.2, 0);
    wave.rotation.x = -Math.PI / 2;
    wave.visible = false;
    g.userData.clap = (t) => { // t runs from 0 to 1, or is negative when quiet.
      wave.visible = t >= 0;
      cap.position.y = t >= 0 ? 5.9 : 6.3;
      if (t >= 0) wave.scale.setScalar(1 + t * 4);
    };
    g.userData.clap(-1);
  },

  person(T, g) {
    const { box, cyl, ball } = tools(T, g);
    for (const x of [-1, 1]) {
      cyl(0.8, 0.8, 7, 0x26364d, x, 0, 0);
      box(1.6, 0.8, 2.6, 0x1f2937, x, 0, 0.4);
    }
    cyl(1.9, 2.1, 7, 0xd9480f, 0, 7, 0);
    for (const x of [-2.6, 2.6]) cyl(0.65, 0.6, 6, 0xd9480f, x, 7.6, 0);
    ball(2, 0xd9a77c, 0, 16.2, 0);
    ball(2.05, 0x3b2a20, 0, 16.9, -0.4);
    box(0.7, 0.5, 0.6, 0xc58f66, 0, 15.9, 1.9); // The nose shows which way the person walks.
    g.userData.setOn = (on) => { g.visible = on; };
  },

  ramp: ramp("ramp", 0x5b8def),
  "steep-ramp": ramp("steep-ramp", 0xe2553d),
  platform(T, g) {
    const d = OBJECTS.platform;
    const { box } = tools(T, g);
    box(d.width, d.height, d.depth, 0x5b8def, 0, 0, 0);
  },
  hill(T, g) {
    const d = OBJECTS.hill, r = d.width / 2;
    const { put } = tools(T, g);
    const points = Array.from({ length: 17 }, (_, i) =>
      new T.Vector2(r * (1 - i / 16) + 0.001, d.height * (1 - Math.cos(Math.PI * i / 16)) / 2 + 0.05));
    put(new T.LatheGeometry(points, 40), 0x7fb35a, 0, 0, 0).material.side = T.DoubleSide;
  },

  barrel(T, g) {
    const { cyl } = tools(T, g);
    cyl(3.3, 3.3, 10, 0x2563eb, 0, 0, 0);
    for (const y of [0.4, 4.6, 8.8]) cyl(3.5, 3.5, 0.7, 0x1e40af, 0, y, 0);
  },
  tank(T, g) {
    const { cyl, ball, box } = tools(T, g);
    cyl(7, 7, 16, 0xcfd6df, 0, 0, 0);
    ball(7, 0xb7c0cc, 0, 16, 0).scale.y = 0.55;
    cyl(7.1, 7.1, 1.4, 0xf59e0b, 0, 9, 0);
    box(1.4, 15, 0.5, 0x64748b, 0, 0, 7);
  },
  machine(T, g) {
    const { box, cyl } = tools(T, g);
    box(18, 11, 12, 0x64748b, 0, 0, 0);
    box(8, 5, 8, 0x475569, -4, 11, 0);
    cyl(1.4, 1.4, 5, 0x334155, 6, 11, 0);
    box(6, 3.6, 0.3, 0x0f172a, 3, 5, 6);
    box(1, 1, 0.3, 0x22c55e, 1.4, 6.2, 6.15);
    box(1, 1, 0.3, 0xef4444, 3.2, 6.2, 6.15);
  },
  sofa(T, g) {
    const { box } = tools(T, g);
    box(24, 7, 11, 0x3f6fb5, 0, 0, 0);
    box(24, 16, 3, 0x33598f, 0, 0, -4);
    for (const x of [-10.5, 10.5]) box(3, 10, 11, 0x33598f, x, 0, 0);
  },
  bed(T, g) {
    const { box } = tools(T, g);
    box(20, 6, 28, 0x8d6543, 0, 0, 0);
    box(19, 2.4, 26, 0xf4f1ea, 0, 6, 0.6);
    box(19.4, 2.7, 16, 0x7c9fd1, 0, 6, 5.6);
    box(20, 16, 1.6, 0x74502f, 0, 0, -13.2);
    box(12, 2, 5, 0xffffff, 0, 8.4, -9.5);
  },
  cupboard(T, g) {
    const { box, ball } = tools(T, g);
    box(18, 22, 8, 0xa9794c, 0, 0, 0);
    box(0.25, 20, 0.2, 0x6d4a2b, 0, 1, 4);
    for (const x of [-1.2, 1.2]) ball(0.4, 0x3b2a20, x, 11, 4.2);
  },
  "kitchen-unit"(T, g) {
    const { box, cyl } = tools(T, g);
    box(26, 16, 9, 0xe5e7eb, 0, 0, 0);
    box(26.4, 1, 9.4, 0x475569, 0, 16, 0);
    for (const x of [-9, -5]) cyl(1.5, 1.5, 0.2, 0x111827, x, 17, 0);
    for (const x of [-4.4, 4.4]) box(0.2, 14, 0.2, 0x9aa3ad, x, 1, 4.5);
  },
  plant(T, g) {
    const { cyl, ball } = tools(T, g);
    cyl(2.6, 1.9, 6, 0xb45f3c, 0, 0, 0);
    ball(3.2, 0x3f8f45, 0, 10.5, 0);
    ball(2.4, 0x4fa34e, 1.3, 13.6, 0.7);
  },
  statue(T, g) {
    const { box, cyl, ball } = tools(T, g);
    box(8, 6, 8, 0x6b7280, 0, 0, 0);
    cyl(1.7, 2.8, 9, 0xe7e2d6, 0, 6, 0);
    ball(2, 0xe7e2d6, 0, 17.4, 0);
    const arm = cyl(0.6, 0.6, 7, 0xe7e2d6, 2.6, 10, 0);
    arm.rotation.z = -0.7;
  },
  "display-case"(T, g) {
    const { box, put, haze } = tools(T, g);
    box(14, 10, 12, 0x5b3a24, 0, 0, 0);
    box(13, 7, 11, haze(0xbfe3f5, 0.35), 0, 10, 0);
    put(new T.OctahedronGeometry(2.2), 0xf0b429, 0, 13, 0);
  },

  "stop-sign": sign(0xc81e1e, 8, (c) => { c.font = "bold 84px Arial"; c.fillText("STOP", 128, 134, 220); }),
  "left-sign": sign(0x1d4ed8, 24, arrow(-1)),
  "right-sign": sign(0x1d4ed8, 24, arrow(1)),
  "park-sign": sign(0x0f766e, 4, (c) => { c.font = "bold 190px Arial"; c.fillText("P", 134, 140); }),
};
