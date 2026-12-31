// The mouse wheel zooms towards the thing under the cursor, so that spot stays where it is on the screen.
const SAME_SPOT = 4; // Pixels. A cursor that stays here keeps its zoom point.
const PAUSE = 400; // Milliseconds. After a longer pause, look again at what is under the cursor.

// orbit.zoomMode can be "top" (a fixed view from above) or "follow" (only the distance changes, in orbit.followZoom).
export function cursorZoom(T, scene, cam, orbit, surface, onZoom = () => {}) {
  const ray = new T.Raycaster();
  let anchor = null, spot = null, at = 0;

  function find(e) {
    const r = surface.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    cam.updateMatrixWorld();
    ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam);
    const far = cam.position.distanceTo(orbit.target) * 3;
    const things = [];
    scene.traverseVisible((o) => { if (o.isMesh && o.material?.visible !== false) things.push(o); });
    const hit = ray.intersectObjects(things, false)[0];
    if (hit && hit.distance < far) return hit.point;
    // Over the sky: use the depth that the camera is looking at.
    const plane = new T.Plane().setFromNormalAndCoplanarPoint(cam.getWorldDirection(new T.Vector3()), orbit.target);
    return ray.ray.intersectPlane(plane, new T.Vector3());
  }

  const wheel = (e) => {
    const mode = orbit.zoomMode;
    if (!orbit.enabled && !mode) return;
    e.preventDefault();
    e.stopImmediatePropagation(); // The controls would zoom to the middle of the view.
    const pixels = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 300 : 1) * (e.ctrlKey ? 6 : 1);
    let f = Math.exp(Math.max(-150, Math.min(150, pixels)) * 0.0013);
    if (mode === "follow") {
      orbit.followZoom = Math.max(0.45, Math.min(4, (orbit.followZoom || 1) * f));
      onZoom();
      return;
    }
    const distance = cam.position.distanceTo(orbit.target);
    if (!distance) return;
    f = Math.max(orbit.minDistance, Math.min(orbit.maxDistance, distance * f)) / distance;
    if (Math.abs(f - 1) < 1e-4) return;
    const now = performance.now();
    if (!anchor || now - at > PAUSE || Math.hypot(e.clientX - spot.x, e.clientY - spot.y) > SAME_SPOT) {
      anchor = find(e);
      spot = { x: e.clientX, y: e.clientY };
    }
    at = now;
    if (!anchor) return;
    cam.position.sub(anchor).multiplyScalar(f).add(anchor);
    orbit.target.sub(anchor).multiplyScalar(f).add(anchor);
    if (mode !== "top") orbit.update();
    onZoom();
  };
  surface.addEventListener("wheel", wheel, { capture: true, passive: false });

  const dispose = orbit.dispose;
  orbit.dispose = () => {
    surface.removeEventListener("wheel", wheel, { capture: true });
    dispose.call(orbit);
  };
}
