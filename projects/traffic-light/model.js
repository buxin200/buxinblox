import { assembleRobot, loadWorldPackage } from "../../js/core/robot.js";
import { startWorldScene } from "../../js/sim/world-view.js";
import { createShapes } from "../../js/sim/shapes.js";
import { pose } from "../../js/core/world-editor.js";

// Builds the Traffic Light scene from its world and robot parts.
export async function createModel(project, boardId = "uno") {
  const [robot, world] = await Promise.all([
    assembleRobot(project.robot, boardId),
    loadWorldPackage(project.world),
  ]);

  const partModels = {};
  await Promise.all(robot.instances.map(async (instance) => {
    if (!robot.parts[instance.part].hasModel) {
      partModels[instance.id] = null;
      return;
    }
    partModels[instance.id] = await import(`../../parts/${instance.part}/model.js`);
  }));

  return {
    robot,
    world,
    build(ctx) {
      const edited = project.editedWorld;
      let customWorld = null;
      if (edited) {
        customWorld = startWorldScene(ctx, edited);
        const group = new ctx.T.Group();
        const p = pose(edited.data);
        group.position.set(p.x, 0, p.z);
        group.rotation.y = p.heading;
        group.scale.setScalar(2);
        ctx.scene.add(group);
        ctx = { ...ctx, scene: group, shapes: createShapes(ctx.T, group) };
      } else {
        world.build(ctx);
      }

      const mounts = {};
      for (const instance of robot.instances) {
        const part = robot.parts[instance.part];
        for (const mount of part.mounts || []) {
          mounts[`${instance.id}.${mount.id}`] = mount;
        }
      }

      const lamps = [];
      // Structure first, so LED mounts exist before lamps are drawn.
      const order = [...robot.instances].sort((a, b) => {
        const rank = (p) => (robot.parts[p.part].category === "structure" ? 0 : 1);
        return rank(a) - rank(b);
      });

      for (const instance of order) {
        const mod = partModels[instance.id];
        if (!mod?.build) continue;
        const mountPoint = instance.mount
          ? mounts[`${instance.mount.on}.${instance.mount.point}`]
          : null;
        const result = mod.build(ctx, { ...instance, mountPoint }, robot) || {};
        if (result.set) lamps.push({ name: instance.id, set: result.set });
      }

      let framed = false;
      return {
        ...(customWorld ? {
          resetView: () => customWorld.home(),
          update() {
            if (!framed && ctx.view.container.clientWidth) {
              framed = true;
              ctx.view.cam.aspect = ctx.view.container.clientWidth / ctx.view.container.clientHeight;
              ctx.view.cam.updateProjectionMatrix();
              customWorld.home();
            }
          },
        } : {}),
        writePin(pin, on, level = 1) {
          for (const lamp of lamps) {
            if (ctx.settings.pin(lamp.name) == pin) lamp.set(on, level);
          }
        },
        reset() {
          lamps.forEach((lamp) => lamp.set(false));
        },
      };
    },
  };
}
