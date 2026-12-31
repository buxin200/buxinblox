// Graphics quality. "Low graphics" is remembered in this browser.
const KEY = "bb2-low-graphics";

export const lowGraphics = (() => {
  try { return localStorage.getItem(KEY) === "1"; } catch (e) { return false; }
})();

export function setLowGraphics(on) {
  try { localStorage.setItem(KEY, on ? "1" : "0"); } catch (e) { return false; }
  return true;
}

export const pixelRatio = () => Math.min(window.devicePixelRatio || 1, lowGraphics ? 1 : 1.5);

// In low graphics, every model gets plain materials and rounder shapes get fewer sides.
export function simplify(T) {
  if (T.simplified) return;
  T.simplified = true;
  const plain = ["color", "emissive", "emissiveIntensity", "map", "transparent", "opacity", "side", "depthWrite", "depthTest",
    "visible", "alphaTest", "vertexColors", "toneMapped", "blending", "polygonOffset", "polygonOffsetFactor", "polygonOffsetUnits"];
  const Lambert = T.MeshLambertMaterial;
  const material = function (options = {}) {
    const m = new Lambert(Object.fromEntries(Object.entries(options).filter(([k, v]) => plain.includes(k) && v !== undefined)));
    // Metal looks darker than plain paint, so keep the same colours as full graphics.
    const metal = options.metalness || 0;
    m.color.multiplyScalar(metal < 0.5 ? 1 - metal : 0.6);
    return m;
  };
  T.MeshStandardMaterial = material;
  T.MeshPhysicalMaterial = material;

  const half = (n, usual) => {
    const v = n ?? usual;
    return v <= 8 ? v : Math.max(8, Math.round(v / 2));
  };
  const { CylinderGeometry, SphereGeometry, TorusGeometry, ExtrudeGeometry } = T;
  T.CylinderGeometry = function (top, bottom, height, sides, ...rest) {
    return new CylinderGeometry(top, bottom, height, half(sides, 8), ...rest);
  };
  T.SphereGeometry = function (radius, w, h, ...rest) {
    return new SphereGeometry(radius, half(w, 8), Math.max(4, Math.round((h ?? 6) / 2)), ...rest);
  };
  T.TorusGeometry = function (radius, tube, r, t, ...rest) {
    return new TorusGeometry(radius, tube, Math.max(4, Math.round((r ?? 8) / 2)), half(t, 6), ...rest);
  };
  T.ExtrudeGeometry = function (shape, options = {}) {
    return new ExtrudeGeometry(shape, {
      ...options,
      curveSegments: Math.max(2, Math.round((options.curveSegments ?? 12) / 2)),
      ...(options.bevelSegments ? { bevelSegments: 1 } : {}),
    });
  };
}
