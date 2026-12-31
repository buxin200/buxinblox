// Saved picture files for cards and lists. No 3D is needed to show them.
const FOLDER = "assets/images/models";
const KEY = "bb2-picture-";

const BASES = { "traffic-light-pole": "traffic-light", "robot-car": "line-follower", "arm-base": "robot-arm" };

export const robotImage = (id) => `${FOLDER}/robots/${id}.png`;
export const partImage = (base, id) => `${FOLDER}/parts/${base}/${id}.png`;
export const objectImage = (id) => `${FOLDER}/objects/${id}.png`;

const signature = (robot) => JSON.stringify([robot.base, robot.parts]);

// A student's own robot: the picture taken while it was open in 3D, or the picture of its base robot.
export function savedRobotImage(robot) {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY + robot.id) || "null");
    if (saved?.robot === signature(robot) && /^data:image\/jpeg/.test(saved.url)) return saved.url;
  } catch (e) {}
  return robotImage(BASES[robot.base] || "line-follower");
}

export function hasRobotPicture(robot) {
  return savedRobotImage(robot).startsWith("data:");
}

export function saveRobotPicture(robot, url) {
  try { localStorage.setItem(KEY + robot.id, JSON.stringify({ robot: signature(robot), url })); } catch (e) {}
}

export function removeRobotPicture(id) {
  try { localStorage.removeItem(KEY + id); } catch (e) {}
}

export const pictureDirection = (robot) => robot.base === "traffic-light-pole" ? [0.4, 0.35, 1.6] : [1.1, 1.1, 1.6];

// Swaps each placeholder for its picture file. The placeholder stays when a file is missing.
export function fillPictures(container, get) {
  for (const el of container.querySelectorAll("[data-picture]")) {
    const url = get(el.dataset.picture);
    if (!url) continue;
    const img = document.createElement("img");
    const placeholder = [...el.childNodes];
    img.alt = "";
    img.decoding = "async";
    img.draggable = false;
    img.onerror = () => el.replaceChildren(...placeholder);
    img.src = url;
    el.replaceChildren(img);
  }
}
