// One WebGL renderer for the whole page. Views draw only when something in them changes.
import { lowGraphics, pixelRatio } from "../core/quality.js";

const REST = 1000; // After this long without changes, look for changes less often.
const REST_CHECK = 100;
const LOW_FRAME = 30;

let renderer = null;
let main = null;
const views = new Set();
let frame = 0, timer = 0, activeAt = 0, lastTick = 0;

export function sharedRenderer() {
  if (renderer) return renderer;
  renderer = new window.THREE.WebGLRenderer({ antialias: !lowGraphics });
  renderer.setPixelRatio(pixelRatio());
  const canvas = renderer.domElement;
  canvas.style.cssText = "display:block;width:100%;height:100%";
  canvas.addEventListener("webglcontextrestored", () => views.forEach((v) => v.redraw()));
  // Lets tests read what is loaded and drawn.
  window.buxin3d = { renderer, get draws() { return drawCount; }, get views() { return views.size; } };
  return renderer;
}
let drawCount = 0;

// Lists everything that affects the picture, so it can be compared with the last drawn picture.
function readState(scene, cam, out) {
  let n = 0;
  const put = (v) => { out[n++] = v; };
  const colour = (c) => { put(c.r); put(c.g); put(c.b); };
  const place = (o) => {
    const p = o.position, q = o.quaternion, s = o.scale;
    put(p.x); put(p.y); put(p.z); put(q.x); put(q.y); put(q.z); put(q.w); put(s.x); put(s.y); put(s.z);
  };
  const material = (m) => {
    put(m.id); put(m.version); put(m.visible ? m.opacity : -1);
    if (m.color) colour(m.color);
    if (m.emissive) { colour(m.emissive); put(m.emissiveIntensity); }
    if (m.map) { put(m.map.id); put(m.map.version); put(m.map.offset.x); put(m.map.offset.y); }
  };
  const walk = (o) => {
    if (!o.visible) return;
    put(o.id);
    place(o);
    if (o.geometry) {
      const g = o.geometry;
      put(g.id); put(g.drawRange.count);
      put(g.attributes.position ? g.attributes.position.version : 0);
      if (o.isInstancedMesh) { put(o.count); put(o.instanceMatrix.version); }
    }
    if (o.material) {
      if (Array.isArray(o.material)) o.material.forEach(material);
      else material(o.material);
    }
    if (o.isLight) { colour(o.color); put(o.intensity); if (o.groundColor) colour(o.groundColor); }
    for (const child of o.children) walk(child);
  };
  place(cam);
  put(cam.fov); put(cam.aspect); put(cam.near); put(cam.far); put(cam.zoom);
  if (scene.background?.isColor) colour(scene.background);
  walk(scene);
  out.length = n;
  return out;
}

function same(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 1e-4) return false;
  return true;
}

function schedule(resting) {
  if (frame || document.hidden || !views.size) return;
  if (resting) {
    if (!timer) timer = setTimeout(() => { timer = 0; tick(performance.now()); }, REST_CHECK);
    return;
  }
  if (timer) { clearTimeout(timer); timer = 0; }
  frame = requestAnimationFrame((now) => { frame = 0; tick(now); });
}

function tick(now) {
  if (document.hidden) return;
  if (lowGraphics && now - lastTick < LOW_FRAME) { schedule(false); return; }
  lastTick = now;
  try {
    for (const v of [...views]) v.step(now);
  } finally {
    schedule(performance.now() - activeAt > REST);
  }
}

function wake() {
  activeAt = performance.now();
  schedule(false);
}

// People's actions can start a movement, so look for changes on every frame for a while.
for (const type of ["pointerdown", "pointerup", "wheel", "keydown", "input", "change", "click", "touchstart", "drop"]) {
  window.addEventListener(type, () => { views.forEach((v) => v.touched()); wake(); }, { capture: true, passive: true });
}
window.addEventListener("pointermove", (e) => { if (e.buttons) wake(); }, { capture: true, passive: true });
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = timer = 0;
  } else {
    views.forEach((v) => v.redraw());
  }
});

function makeView({ container, scene, cam, update, after, paint }) {
  let last = [], next = [], dirty = true, afterAt = 0, onScreen = true;
  const watcher = window.IntersectionObserver ? new IntersectionObserver((entries) => {
    onScreen = entries.at(-1).isIntersecting;
    if (onScreen) wake();
  }) : null;
  watcher?.observe(container);
  const shown = () => onScreen && container.clientWidth > 0 && container.clientHeight > 0;

  const v = {
    scene, cam,
    draw() {
      if (!shown()) { dirty = true; return; }
      dirty = false;
      readState(scene, cam, last);
      paint();
      drawCount++;
      if (after) { after(); afterAt = performance.now() + 120; }
    },
    step(now) {
      update?.();
      if (!shown()) { dirty = true; return; }
      readState(scene, cam, next);
      if (dirty || !same(next, last)) {
        activeAt = performance.now();
        v.draw();
      } else if (afterAt && now >= afterAt) {
        afterAt = 0;
        after();
      }
    },
    touched() { if (after) afterAt = performance.now() + 30; },
    redraw() { dirty = true; wake(); },
    setAfter(fn) { after = fn; v.redraw(); },
    stop() {
      watcher?.disconnect();
      views.delete(v);
    },
  };
  views.add(v);
  wake();
  return v;
}

// The page's main 3D view. It owns the visible WebGL canvas until it is closed.
export function createMainView({ container, host = container, scene, cam, update, after, onResize }) {
  const r = sharedRenderer();
  main?.close();
  host.append(r.domElement);
  const view = makeView({ container, scene, cam, update, after, paint: () => r.render(scene, cam) });
  const resize = () => {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    const size = r.getSize(new window.THREE.Vector2());
    const changed = size.x !== w || size.y !== h || r.getPixelRatio() !== pixelRatio();
    if (changed) {
      r.setPixelRatio(pixelRatio());
      r.setSize(w, h, false);
    }
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    onResize?.(w, h);
    if (changed) view.draw(); // A resized canvas is blank, so fill it straight away.
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  view.resize = resize;
  view.close = () => {
    observer.disconnect();
    view.stop();
    if (main === view) main = null;
    if (r.domElement.parentElement === host) r.domElement.remove();
    r.renderLists.dispose();
  };
  main = view;
  resize();
  return view;
}

// Draws a scene with the shared renderer and copies it to an ordinary canvas.
function paintTo(canvas, scene, cam, w, h) {
  const T = window.THREE;
  const r = sharedRenderer();
  const ratio = r.getPixelRatio();
  const size = r.getSize(new T.Vector2());
  const grow = w > size.x || h > size.y;
  if (grow) r.setSize(Math.max(w, size.x), Math.max(h, size.y), false);
  r.setViewport(0, 0, w, h);
  r.setScissor(0, 0, w, h);
  r.setScissorTest(true);
  r.render(scene, cam);
  const pw = Math.floor(w * ratio), ph = Math.floor(h * ratio);
  if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
  canvas.getContext("2d").drawImage(r.domElement, 0, r.domElement.height - ph, pw, ph, 0, 0, pw, ph);
  r.setScissorTest(false);
  if (grow && main) r.setSize(size.x, size.y, false);
  else {
    const now = r.getSize(new T.Vector2());
    r.setViewport(0, 0, now.x, now.y);
  }
  if (main) main.draw();
}

// A second view on the same page, such as the 3D wiring.
export function createSideView({ container, scene, cam, update }) {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "display:block;width:100%;height:100%";
  container.append(canvas);
  const view = makeView({
    container, scene, cam, update,
    paint: () => paintTo(canvas, scene, cam, container.clientWidth, container.clientHeight),
  });
  view.canvas = canvas;
  view.close = () => {
    view.stop();
    canvas.remove();
  };
  return view;
}

// Takes one still picture of an object and puts the object back where it was.
export function takePicture(object, direction, w = 360, h = 240) {
  const T = window.THREE;
  const parent = object.parent;
  const before = { p: object.position.clone(), q: object.quaternion.clone(), s: object.scale.clone() };
  const scene = new T.Scene();
  scene.background = new T.Color(0xf5f8fe);
  scene.add(new T.HemisphereLight(0xffffff, 0x667788, 1));
  const sun = new T.DirectionalLight(0xffffff, 0.65);
  sun.position.set(5, 10, 8);
  scene.add(sun);
  try {
    object.position.set(0, 0, 0);
    object.quaternion.identity();
    object.scale.setScalar(1);
    scene.add(object);
    const sphere = visibleBox(T, object).getBoundingSphere(new T.Sphere());
    const cam = new T.PerspectiveCamera(32, w / h, 0.1, 2000);
    cam.position.copy(sphere.center).addScaledVector(new T.Vector3(...direction).normalize(),
      Math.max(sphere.radius, 0.5) / Math.sin(T.MathUtils.degToRad(16)) * 0.95);
    cam.lookAt(sphere.center);
    const canvas = document.createElement("canvas");
    // Put the object back before the main view draws again.
    const shot = main;
    main = null;
    try { paintTo(canvas, scene, cam, w, h); } finally { main = shot; }
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    object.position.copy(before.p);
    object.quaternion.copy(before.q);
    object.scale.copy(before.s);
    if (parent) parent.add(object);
    else scene.remove(object);
    if (main) { main.resize(); main.draw(); }
  }
}

export function visibleBox(T, object) {
  const box = new T.Box3();
  object.updateMatrixWorld(true);
  object.traverseVisible((o) => {
    if (!o.isMesh || o.material?.visible === false) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
  });
  return box;
}

// Frees everything an object uses on the graphics card. Shared reflections stay loaded.
export function disposeAll(object) {
  object.traverse((o) => {
    if (o.userData.customModel) return;
    o.geometry?.dispose();
    for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
      m.map?.dispose();
      m.dispose();
    }
  });
}
