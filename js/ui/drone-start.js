// Build a Drone step 1 uses only the card pictures and names, so the page can open at once.
const KEY = "bb2-drone";
const PICTURES = "assets/images/models/drone-worlds";

export const DRONE_WORLD_CARDS = [
  { id: "training-hangar", name: "Training hangar", text: "Indoors, with metre marks, hoops and a crate to land on." },
  { id: "green-park", name: "Green park", text: "Fly over the pond and land on its island." },
  { id: "farm", name: "Farm", text: "Fly along the crop rows and land on the trailer." },
  { id: "warehouse", name: "Warehouse", text: "Fly between the shelves to pads A, B and C." },
  { id: "race-track", name: "Race track", text: "Fly through seven hoops in order and land at the finish." },
  { id: "city-rooftops", name: "City rooftops", text: "Start on a roof and land on other roofs, low and high." },
  { id: "harbour", name: "Harbour", text: "Fly over the sea and land on the ship or by the lighthouse." },
  { id: "mountain-valley", name: "Mountain valley", text: "Cross the river in the wind and land on three rocks." },
];

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const steps = (now) => `<ol class="flow-steps">${["Environment", "Assemble", "Program"].map((name, i) =>
  `<li class="${i + 1 === now ? "on" : ""}"${i + 1 === now ? ' aria-current="step"' : ""}><b>${i + 1}</b>${name}</li>`).join("")}</ol>`;

function savedDrone() {
  try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; }
}

function saveWorld(id) {
  const saved = savedDrone() || {};
  const parts = Array.isArray(saved.parts) && saved.parts.length ? saved.parts : ["frame"];
  try {
    localStorage.setItem(KEY, JSON.stringify({ world: id, parts }));
    return true;
  } catch {
    return false;
  }
}

export function showDroneWorlds(pages, say) {
  document.title = "Build a Drone · BuxinBlox";
  const world = savedDrone()?.world;
  pages.innerHTML = `<section class="flow wz-start">
    ${steps(1)}
    <h1>Choose where to fly</h1>
    <div class="wz-environments drone-worlds">${DRONE_WORLD_CARDS.map((w) => `
      <button type="button" class="flow-card${w.id === world ? " selected" : ""}" data-world="${esc(w.id)}">
        <span class="flow-art"><img src="${PICTURES}/${esc(w.id)}.jpg" alt=""></span>
        <span>${esc(w.name)}</span><small>${esc(w.text)}</small>
      </button>`).join("")}</div>
    <div class="flow-foot"><a class="flow-btn" href="index.html">← Back</a></div>
  </section>`;
  for (const b of pages.querySelectorAll("[data-world]")) b.onclick = () => {
    if (saveWorld(b.dataset.world)) location.href = "index.html?page=drone&step=2";
    else say("This browser could not save your choice.");
  };
}

export function showDroneWait(pages, step) {
  document.title = "Build a Drone · BuxinBlox";
  pages.innerHTML = `<section class="flow wz-start">
    ${steps(step)}
    <h1>${step === 2 ? "Assemble your drone" : "Build a Drone"}</h1>
    <p>Opening the next part…</p>
  </section>`;
}
