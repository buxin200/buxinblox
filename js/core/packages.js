// Loads part, robot and world packages. Adding a package needs only its folder
// (or file) and one registry line. Core code does not change.

const url = (path) => new URL(`../../${path}`, import.meta.url).href;

async function loadPackage(kind, id) {
  const { registry, PROJECT_WORLDS = {} } = await import(url(`${kind}/registry.js`));
  if (!registry.includes(id) && !Object.hasOwn(PROJECT_WORLDS, id)) throw new Error(`Unknown ${kind.slice(0, -1)}: ${id}`);
  const file = kind === "parts" ? `parts/${id}/part.js` : `${kind}/${id}.js`;
  const mod = await import(url(file));
  return mod.default;
}

export const loadPart = (id) => loadPackage("parts", id);
export const loadRobot = (id) => loadPackage("robots", id);
export const loadWorld = (id) => loadPackage("worlds", id);

export async function loadParts(ids) {
  const unique = [...new Set(ids)];
  const entries = await Promise.all(unique.map(async (id) => [id, await loadPart(id)]));
  return Object.fromEntries(entries);
}
