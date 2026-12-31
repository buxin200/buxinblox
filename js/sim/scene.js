import { createShapes } from "./shapes.js";
import { createMainView, sharedRenderer } from "./view3d.js";
import { cursorZoom } from "./cursor-zoom.js";

const idleModel = { writePin() {}, reset() {} };

export function createScene(container, project, settings) {
  try {
    const T = THREE;
    const view = project.config.camera;
    const scene = new T.Scene();
    scene.background = new T.Color(project.config.background ?? 0xaedcff);
    const cam = new T.PerspectiveCamera(40, 1, 0.1, view.far ?? 200);
    const renderer = sharedRenderer();
    container.append(renderer.domElement);

    const orbit = new T.OrbitControls(cam, renderer.domElement);
    orbit.maxPolarAngle = 1.55;
    orbit.minDistance = view.minDistance ?? 5;
    orbit.maxDistance = view.maxDistance ?? 40;

    let moved = false; // True after the student turns or zooms the view.
    orbit.addEventListener("start", () => { moved = true; });
    cursorZoom(T, scene, cam, orbit, renderer.domElement, () => { moved = true; });

    const home = () => {
      cam.position.set(...view.position);
      orbit.target.set(...view.target);
      orbit.update();
    };
    home();

    scene.add(new T.HemisphereLight(0xffffff, 0x557744, 0.9));
    const sun = new T.DirectionalLight(0xffffff, 0.6);
    sun.position.set(5, 10, 8);
    scene.add(sun);

    const model = project.model.build({
      T, scene, shapes: createShapes(T, scene), settings,
      config: project.config,
      view: { cam, orbit, renderer, container, home },
    });

    const main = createMainView({ container, scene, cam, update: () => model.update?.() });
    return {
      model, scene, view: { cam, renderer, orbit },
      home: () => { moved = false; (model.resetView || home)(); main.redraw(); },
      // Fits the view again after a change of size, and keeps a view that the student chose.
      refit() { if (!moved && orbit.enabled) this.home(); },
      set afterRender(fn) { main.setAfter(fn); },
    };
  } catch (e) {
    console.error(e);
    container.textContent = "3D could not load. Check your internet and refresh.";
    return { model: idleModel, home() {}, refit() {} };
  }
}
