// One line per project card.
// { id, packaged: true } loads a finished project.
// An object with a title is a "coming soon" placeholder.
export const registry = [
  { id: "traffic-light", packaged: true },
  { id: "line-follower", packaged: true },
  { id: "robot-arm", packaged: true },
  { title: "Smart Car", image: "assets/images/robot-car-smart.jpg", description: "Steer a car with blocks.", difficulty: "Medium", minutes: 15, goal: "Drive forward, turn and stop." },
  { id: "blinking-led", lesson: true },
  { id: "pedestrian-crossing", lesson: true },
  { id: "night-light", lesson: true },
  { id: "motion-alarm", lesson: true },
  { id: "automatic-door", lesson: true },
  { id: "parking-assistant", lesson: true },
  { id: "smart-window", lesson: true },
  { id: "weather-station", lesson: true },
  { id: "smart-plant-monitor", lesson: true },
  { id: "gas-detector", lesson: true, car: true },
  { id: "light-seeker", lesson: true, car: true },
  { id: "clap-and-go", lesson: true, car: true },
  { id: "obstacle-avoider", lesson: true, car: true },
  { id: "maze-solver", lesson: true, car: true },
  { id: "fire-finder", lesson: true, car: true },
  { id: "guard-robot", lesson: true, car: true },
  { id: "balance-guard", lesson: true, car: true },
  { id: "camera-explorer", lesson: true, car: true },
  { id: "lidar-mapper", lesson: true, car: true },
  { title: "Soccer Robot", image: "assets/images/robot-car-soccer.jpg", description: "Chase a ball and push it forward.", difficulty: "Hard", minutes: 20, goal: "Find the ball and score." },
];

export const projectId = (entry) => (typeof entry === "string" ? entry : entry.id);
export const isLesson = (id) => registry.some((entry) => entry && entry.id === id && entry.lesson);
export const isPackaged = (id) => registry.some((entry) => entry && entry.id === id && entry.packaged);
