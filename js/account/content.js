import { rpc } from "./neon.js";
import { neonReady } from "./config.js";
import { session } from "./session.js";

const FREE = new Set([
  "projects/lessons/blinking-led.js",
  "projects/lessons/night-light.js",
  "projects/lessons/pedestrian-crossing.js",
  "projects/lessons/scenes/blinking-led.js",
  "projects/lessons/scenes/night-light.js",
  "projects/lessons/scenes/pedestrian-crossing.js",
  "projects/lessons/helpers.js",
  "projects/lessons/loader.js",
  "projects/lessons/scene.js",
  "projects/lessons/wires3d.js",
  "projects/line-follower/physics.js",
  "projects/robot-arm/config.js",
]);
const PAID = ["projects/lessons/", "projects/line-follower/", "projects/robot-arm/", "js/drone/", "worlds/drone/", "parts/drone/"];
const cache = new Map();

export function isPaidPath(path) {
  path = path.replace(/\\/g, "/");
  if (FREE.has(path) || path.endsWith(".css") || path.endsWith(".png") || path.endsWith(".jpg") || path.includes("/models/")) return false;
  return PAID.some((p) => path.startsWith(p)) && path.endsWith(".js");
}

function siteUrl(path) {
  return new URL(path, document.baseURI).href;
}

function resolve(from, spec) {
  const base = from.split("/").slice(0, -1);
  for (const part of spec.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") base.pop();
    else base.push(part);
  }
  return base.join("/");
}

async function blobFor(path) {
  if (cache.has(path)) return cache.get(path);
  const pending = (async () => {
    if (!neonReady()) throw new Error("Paid projects open after Neon is configured.");
    const sourceText = await rpc("paid_file", { path, student_token: session()?.studentToken || null });
    let source = String(sourceText || "");
    const specs = [...new Set([...source.matchAll(/(?:from\s*|import\s*\(\s*)["'](\.[^"']+)["']/g)].map((m) => m[1]))];
    const loaded = await Promise.all(specs.map(async (spec) => {
      const target = resolve(path, spec);
      const url = isPaidPath(target) ? await blobFor(target) : siteUrl(target);
      return [spec, url];
    }));
    for (const [spec, url] of loaded) {
      source = source.split(`"${spec}"`).join(`"${url}"`).split(`'${spec}'`).join(`'${url}'`);
    }
    source = source.replace(/import\.meta\.url/g, JSON.stringify(siteUrl(path)));
    return URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  })();
  cache.set(path, pending);
  return pending;
}

export async function importSite(path) {
  path = path.replace(/\\/g, "/").replace(/^\.\//, "");
  if (!isPaidPath(path)) return import(siteUrl(path));
  return import(await blobFor(path));
}

window.__buxinPaid = { import: (path) => importSite(path) };
