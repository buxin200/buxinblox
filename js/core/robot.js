import { loadParts, loadRobot, loadWorld } from "./packages.js";

export const BOARD_PARTS = {
  uno: "board-uno",
  nano: "board-nano",
  nanoold: "board-nano",
  esp32: "board-esp32",
};

// Loads a robot description and its part packages.
// The board instance uses the board chosen in the header.
export async function assembleRobot(robotId, boardId = "uno") {
  const robot = await loadRobot(robotId);
  const boardPart = BOARD_PARTS[boardId] || BOARD_PARTS.uno;
  const instances = robot.parts.map((p) => (
    p.role === "board" ? { ...p, part: boardPart } : { ...p }
  ));
  const parts = await loadParts(instances.map((p) => p.part));
  return { ...robot, instances, parts, boardId };
}

export async function loadWorldPackage(worldId) {
  return loadWorld(worldId);
}

// Pin settings for the Settings panel, taken from the robot's connections.
export function robotPins(robot) {
  return (robot.connections || [])
    .filter((c) => c.setting)
    .map((c) => ({
      name: c.setting,
      label: c.label,
      default: c.pins.uno,
      esp32: c.pins.esp32,
      part: c.part,
    }));
}

// Finds the instance a connection belongs to, e.g. "red.in" -> instance "red".
export function connectionTarget(connection) {
  const [instance, pin] = connection.to.split(".");
  return { instance, pin };
}
