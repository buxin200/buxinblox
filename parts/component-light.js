// Soft reflections for metal parts, applied only to the detailed components.
let environment = null;

export function addReflections(T, root) {
  if (!environment) {
    const faces = [];
    for (let i = 0; i < 6; i++) {
      const c = document.createElement("canvas");
      c.width = c.height = 64;
      const g = c.getContext("2d");
      const gradient = g.createLinearGradient(0, 0, 0, 64);
      if (i === 2) {
        gradient.addColorStop(0, "#ffffff");
        gradient.addColorStop(1, "#e8edf2");
      } else if (i === 3) {
        gradient.addColorStop(0, "#7d858e");
        gradient.addColorStop(1, "#6b737c");
      } else {
        gradient.addColorStop(0, "#ffffff");
        gradient.addColorStop(0.45, "#d5dce3");
        gradient.addColorStop(0.55, "#8e979f");
        gradient.addColorStop(1, "#b5bcc3");
      }
      g.fillStyle = gradient;
      g.fillRect(0, 0, 64, 64);
      faces.push(c);
    }
    environment = new T.CubeTexture(faces);
    environment.mapping = T.CubeReflectionMapping;
    environment.needsUpdate = true;
  }
  root.traverse((o) => {
    if (!o.material) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m.isMeshStandardMaterial && m.metalness >= 0.5) {
        m.envMap = environment;
        m.envMapIntensity = 0.8;
      }
    }
  });
}
