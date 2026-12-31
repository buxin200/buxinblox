// One line per world. The file worlds/<id>.js builds it.
export const registry = ["line-tracks", "maze", "road", "soccer", "empty", "arm-table"];

// Worlds of the robot car projects. Their files are loaded only when someone opens them.
export const PROJECT_WORLDS = {
  "gas-factory": "Factory with gas leaks",
  "dark-room": "Dark room with lamps",
  stage: "Stage with a clap button",
  "obstacle-yard": "Obstacle yard",
  "maze-easy": "Maze: easy",
  "maze-hard": "Maze: hard",
  "training-house": "Fire training house",
  "night-museum": "Night museum",
  "ramps-hills": "Ramps and hills",
  "mini-city": "Mini city",
  apartment: "Apartment",
};
export const isWorld = (id) => registry.includes(id) || Object.hasOwn(PROJECT_WORLDS, id);
