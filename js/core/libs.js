// Loads the 3D and block libraries only on pages that use them.
import { lowGraphics, simplify } from "./quality.js";

const loading = new Map();

function script(src) {
  if (!loading.has(src)) {
    loading.set(src, new Promise((resolve) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = false; // Keep the order, because later files use earlier ones.
      // The page shows its own message when a library is missing.
      s.onload = s.onerror = resolve;
      document.head.append(s);
    }));
  }
  return loading.get(src);
}

export async function loadThree() {
  await Promise.all([
    script("https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"),
    script("https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js"),
  ]);
  if (window.THREE && lowGraphics) simplify(window.THREE);
}

export async function loadBlockly() {
  await Promise.all([
    script("https://cdn.jsdelivr.net/npm/blockly@11.2.2/blockly_compressed.js"),
    script("https://cdn.jsdelivr.net/npm/blockly@11.2.2/blocks_compressed.js"),
    script("https://cdn.jsdelivr.net/npm/blockly@11.2.2/msg/en.js"),
  ]);
}
