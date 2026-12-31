// A live 2D map made from lidar distances: open floor, walls and the car's path.
const PX = 3; // Canvas pixels for each centimetre.

export function createLidarMap(parent, { width, depth }, onClose) {
  const element = document.createElement("figure");
  element.className = "world-window lidar-window";
  element.innerHTML = `<figcaption>LiDAR map (simulation) <button type="button" aria-label="Hide the map" title="Hide the map">×</button></figcaption>`;
  element.querySelector("button").onclick = onClose;
  if (getComputedStyle(parent).position === "static") parent.style.position = "relative";
  parent.append(element);

  const layer = () => {
    const canvas = document.createElement("canvas");
    canvas.width = width * PX;
    canvas.height = depth * PX;
    const c = canvas.getContext("2d");
    c.scale(PX, PX);
    c.translate(width / 2, depth / 2);
    return { canvas, c };
  };
  const view = layer(), floor = layer(), walls = layer();
  view.canvas.setAttribute("role", "img");
  view.canvas.setAttribute("aria-label", "Map of the walls the lidar has found and the path of the car");
  element.append(view.canvas);

  let path = [], last = null;
  const wipe = ({ c }) => c.clearRect(-width / 2, -depth / 2, width, depth);

  function draw() {
    const { c } = view;
    c.fillStyle = "#334155"; // Places the lidar has not seen yet.
    c.fillRect(-width / 2, -depth / 2, width, depth);
    for (const l of [floor, walls]) c.drawImage(l.canvas, -width / 2, -depth / 2, width, depth);
    if (!path.length) return;
    c.strokeStyle = "#0a73e8";
    c.lineWidth = 1.6;
    c.lineJoin = c.lineCap = "round";
    c.beginPath();
    path.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z)));
    c.stroke();
    c.save();
    c.translate(last.x, last.z);
    c.rotate(-last.heading);
    c.fillStyle = "#dc2626";
    c.beginPath();
    c.moveTo(0, 8); c.lineTo(5, -6); c.lineTo(-5, -6);
    c.fill();
    c.restore();
  }
  draw();

  return {
    element,
    get path() { return path; },
    moved: (x, z, heading) => !last || Math.hypot(x - last.x, z - last.z) > 0.3 || Math.abs(heading - last.heading) > 0.03,
    // points: where each beam ended, or null for a beam without an echo.
    add(x, z, heading, points) {
      last = { x, z, heading };
      const end = path.at(-1);
      if (!end || Math.hypot(end[0] - x, end[1] - z) > 1) path.push([x, z]);
      floor.c.fillStyle = "#f1f5f9";
      floor.c.beginPath();
      points.forEach((p) => floor.c.lineTo(p ? p.x : x, p ? p.z : z));
      floor.c.fill();
      walls.c.fillStyle = "#0f172a";
      for (const p of points) if (p) walls.c.fillRect(p.x - 0.8, p.z - 0.8, 1.6, 1.6);
      draw();
    },
    clear() {
      path = [];
      last = null;
      wipe(floor);
      wipe(walls);
      draw();
    },
  };
}
