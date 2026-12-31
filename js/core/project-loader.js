import { assembleRobot, robotPins } from "./robot.js";
import { loadWorld } from "./packages.js";
import { checkRobot } from "./safety.js";
import { isPackaged, isLesson } from "../../projects/registry.js";
import { importSite } from "../account/content.js";
import { LESSON_CARDS } from "../../projects/lesson-cards.js";

const projectFile = (id, file) => `projects/${id}/${file}`;

async function loadPackaged(id, projectMod) {
  const project = { ...projectMod.default };
  const { requestedWorld, worldCamera } = await import("./world-editor.js");
  const edited = await requestedWorld();
  if (edited) project.editedWorld = edited;
  const blocks = await importSite(projectFile(id, "blocks.js"));
  const robot = await assembleRobot(project.robot);
  const world = await loadWorld(project.world);
  const { createModel } = await importSite(projectFile(id, "model.js"));
  const composed = await createModel(project);

  return {
    id,
    format: "package",
    config: {
      title: project.title,
      heading: project.heading,
      image: project.image,
      examplePrompt: project.examplePrompt,
      pins: robotPins(robot),
      options: project.options || [],
      camera: edited ? worldCamera : world.camera,
      background: edited ? edited.template.background : world.background,
      difficulty: project.difficulty,
      minutes: project.minutes,
      goal: project.goal,
      mission: project.mission,
      version: project.version,
    },
    blocks,
    model: composed,
    robot,
    world,
    warnings: checkRobot(robot),
  };
}

async function loadLegacy(id) {
  const [config, blocks, model] = await Promise.all([
    importSite(projectFile(id, "config.js")),
    importSite(projectFile(id, "blocks.js")),
    importSite(projectFile(id, "model.js")),
  ]);
  return { id, format: "legacy", config: config.default, blocks, model };
}

export async function loadProject(id) {
  if (isLesson(id)) {
    const { loadLesson } = await import("../../projects/lessons/loader.js");
    return loadLesson(id);
  }
  if (id === "robot-arm" && isPackaged(id)) {
    const { loadArmProject } = await importSite("projects/robot-arm/model.js");
    return loadArmProject();
  }
  if (isPackaged(id)) {
    return loadPackaged(id, await importSite(projectFile(id, "project.js")));
  }
  return loadLegacy(id);
}

export async function loadCards(registry) {
  return Promise.all(registry.map(async (entry) => {
    if (typeof entry !== "string" && !entry.packaged && !entry.lesson) return { ...entry, comingSoon: true };
    const id = typeof entry === "string" ? entry : entry.id;
    if (isLesson(id)) {
      const p = LESSON_CARDS[id];
      return { id, title: p.title, image: `assets/images/lessons/${id}.jpg`, description: p.title,
        difficulty: p.difficulty, minutes: p.minutes, goal: p.goal, boards: p.boards || "", car: !!entry.car, comingSoon: false };
    }
    if (id === "line-follower") return { id, title: "Line Follower Robot", image: "assets/images/robot-car.jpg", description: "Help a robot follow a black line around the track.", difficulty: "Medium", minutes: 10, goal: "Follow the black line all the way around the track.", comingSoon: false };
    if (id === "robot-arm") return { id, title: "Robot Arm", image: "assets/images/robot-arm.jpg", description: "Move five servos and open and close a gripper.", difficulty: "Medium", minutes: 20, goal: "Move the arm.", comingSoon: false };
    if (isPackaged(id)) {
      const { default: project } = await importSite(projectFile(id, "project.js"));
      return {
        id,
        title: project.title,
        image: project.image,
        description: project.description,
        difficulty: project.difficulty,
        minutes: project.minutes,
        goal: project.goal,
        comingSoon: false,
      };
    }
    return { id, title: id, comingSoon: true };
  }));
}
