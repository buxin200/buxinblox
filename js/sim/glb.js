const LOADER = "https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js";

function loadScript() {
  if (THREE.GLTFLoader) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = LOADER;
    s.onload = resolve;
    s.onerror = () => reject(new Error("GLTFLoader could not load"));
    document.head.append(s);
  });
}

// Loads a .glb file. Returns null when the file is not there.
export async function loadGlb(url) {
  const response = await fetch(url);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.arrayBuffer();
  if (new TextDecoder().decode(data.slice(0, 4)) !== "glTF") {
    if ((response.headers.get("content-type") || "").includes("text/html")) return null;
    throw new Error("Not a .glb file");
  }
  await loadScript();
  return new Promise((resolve, reject) => {
    new THREE.GLTFLoader().parse(data, new URL(".", url).href, (gltf) => resolve(gltf.scene), reject);
  });
}

// part.glb is a path inside the part's folder. Returns null when the part does not list a file.
export function partModelUrl(part) {
  return part.glb ? new URL(`../../parts/${part.id}/${part.glb}`, import.meta.url).href : null;
}
