import { loadPart, loadRobot } from "./packages.js";

const partUrl = (path) => new URL(`../../${path}`, import.meta.url).href;

export const TYPE_LABEL = {
  robots: "Robot",
  boards: "Board",
  sensors: "Sensor",
  motors: "Motor",
  drivers: "Motor",
  outputs: "Output",
  power: "Power",
  structure: "Structure",
};

export function filterType(category) {
  return category === "drivers" ? "motors" : category;
}

export async function loadPartCatalog() {
  const { registry } = await import(partUrl("parts/registry.js"));
  return Promise.all(registry.map(async (id) => {
    const part = await loadPart(id);
    return { ...part, kind: "part", id, type: filterType(part.category) };
  }));
}

export async function loadRobotCatalog() {
  const { registry } = await import(partUrl("robots/registry.js"));
  return Promise.all(registry.map(async (id) => {
    const robot = await loadRobot(id);
    return {
      kind: "robot",
      id,
      name: robot.name,
      category: "robots",
      type: "robots",
      explain: robot.explain || "A robot made from the parts in this library.",
      robot,
    };
  }));
}

export async function loadLibrary() {
  const [parts, robots] = await Promise.all([loadPartCatalog(), loadRobotCatalog()]);
  return [...robots, ...parts];
}
