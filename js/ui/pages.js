import { loadCards } from "../core/project-loader.js";
import { loadLibrary, TYPE_LABEL } from "../core/catalog.js";
import { createPreview } from "../sim/preview.js";
import { registry } from "../../projects/registry.js";
import { SENSOR_DEFS } from "../../parts/sensor-defs.js";
import { ELECTRONICS } from "../../parts/electronics-defs.js";
import { connectionsForPart } from "../core/connections.js";
import { mountWiringScreen } from "./wiring-screen.js";

const WIRE_BOARDS = [["uno", "Arduino Uno"], ["nano", "Arduino Nano"], ["esp32", "ESP32"]];
let wireBoard = "uno";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));

const plain = (value) => String(value ?? "").replace(/<br\s*\/?>/gi, " ");

export function markNav(page) {
  document.querySelectorAll("[data-nav]").forEach((link) => {
    link.classList.toggle("on", link.dataset.nav === page);
    if (link.dataset.nav === page) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

export function showHome(pages) {
  pages.innerHTML = `
    <section class="hero">
      <h1>Build a robot with blocks</h1>
      <p>Pick a project, try it on screen, then upload it to your board.</p>
      <div class="actions">
        <a class="big gold" href="index.html?project=pedestrian-crossing">Start Pedestrian Crossing</a>
        <a class="big" href="index.html?page=projects">See all projects</a>
        <a class="big" href="index.html?page=parts">Look at parts</a>
        <a class="big" href="index.html?page=build">Build my own robot</a>
        <a class="big" href="index.html?page=worlds">Make a world</a>
      </div>
      <div class="steps">
        <div><b>1. Open a project</b>It loads the robot, the world and the blocks.</div>
        <div><b>2. Press Run</b>Watch the 3D model follow your program.</div>
        <div><b>3. Upload</b>Send the same program to your Arduino or ESP32.</div>
      </div>
    </section>`;
}

function projectCard(card) {
  const title = esc(plain(card.title));
  const soon = card.comingSoon;
  const href = soon ? "" : `index.html?project=${encodeURIComponent(card.id)}`;
  const tag = `<span class="tag">${esc(card.difficulty || "Project")}</span>${soon ? `<span class="tag soon">Coming soon</span>` : ""}`;
  const time = card.minutes ? `<span class="tag">${esc(card.minutes)} min</span>` : "";
  const inner = `
    <img src="${esc(card.image)}" alt="">
    <div class="body">
      <h2>${title}</h2>
      <p>${esc(card.description || "")}</p>
      <div class="meta">${tag}${time}</div>
      <p class="goal"><b>Goal:</b> ${esc(card.goal || "")}</p>
    </div>`;
  if (soon) return `<article class="card-link soon-card">${inner}</article>`;
  return `<a class="card-link" href="${href}">${inner}</a>`;
}

export async function showProjects(pages) {
  const cards = await loadCards(registry);
  pages.innerHTML = `
    <section class="panel">
      <h1>Projects</h1>
      <p class="lead">Open a project to load its robot, world, blocks, 3D view and Arduino code.</p>
      <div class="tools">
        <input id="pq" type="search" placeholder="Search projects" aria-label="Search projects">
        <select id="pd" aria-label="Filter by difficulty">
          <option value="">All difficulties</option>
          <option>Easy</option>
          <option>Medium</option>
          <option>Hard</option>
          <option value="soon">Coming soon</option>
        </select>
      </div>
      <div id="pgrid" class="grid"></div>
      <p id="pempty" class="empty" hidden>No projects match that search.</p>
    </section>`;

  const draw = () => {
    const q = pages.querySelector("#pq").value.trim().toLowerCase();
    const difficulty = pages.querySelector("#pd").value;
    const shown = cards.filter((card) => {
      const hay = `${plain(card.title)} ${card.description || ""} ${card.goal || ""} ${card.difficulty || ""}`.toLowerCase();
      if (q && !hay.includes(q)) return false;
      if (difficulty === "soon") return card.comingSoon;
      if (difficulty && card.difficulty !== difficulty) return false;
      return true;
    });
    pages.querySelector("#pgrid").innerHTML = shown.map(projectCard).join("");
    pages.querySelector("#pempty").hidden = shown.length > 0;
  };
  pages.querySelector("#pq").oninput = draw;
  pages.querySelector("#pd").onchange = draw;
  draw();
}

function powerText(power = {}) {
  const bits = [];
  if (power.volts) bits.push(`${power.volts} V`);
  if (power.logicVolts) bits.push(`logic ${power.logicVolts} V`);
  if (power.motorVolts) bits.push(`motors ${power.motorVolts}`);
  if (power.supply) bits.push(power.supply);
  if (power.maxMilliAmps) bits.push(`up to ${power.maxMilliAmps} mA`);
  return bits.join(" · ") || "No power needed";
}

function pinText(pin) {
  const bits = [pin.name];
  if (pin.label) bits.push(pin.label);
  if (pin.kind) bits.push(pin.kind);
  if (pin.volts) bits.push(`${pin.volts} V`);
  if (pin.pwm) bits.push("PWM");
  return bits.join(" · ");
}

function robotDetails(item, library) {
  const used = item.robot.parts.map((p) => library.find((x) => x.kind === "part" && x.id === p.part)).filter(Boolean);
  const pins = (item.robot.connections || []).map((c) => `${c.label || c.to} · pin ${c.pins.uno}`);
  const volts = [...new Set(used.map((p) => powerText(p.power)).filter((t) => t !== "No power needed"))];
  const safety = [...new Set(used.flatMap((p) => p.safety || []))];
  const blocks = [...new Set(used.flatMap((p) => p.blocks || []))];
  return { pins, volts, safety, blocks, parts: [...new Set(used.map((p) => p.name))] };
}

function listHtml(items, selected) {
  return items.map((item) => `
    <button type="button" data-key="${esc(item.kind + ":" + item.id)}" aria-pressed="${item === selected}" class="${item === selected ? "on" : ""}">
      ${esc(item.name)}
      <small>${esc(TYPE_LABEL[item.category] || item.category)}</small>
    </button>`).join("");
}

export async function showParts(pages, selectedId) {
  pages.innerHTML = `<section class="account-stage wide shimmer-page" aria-busy="true" aria-label="Loading">
    <div class="shimmer-banner"><span class="shimmer-block shimmer-kicker"></span><span class="shimmer-block shimmer-title"></span><span class="shimmer-block shimmer-lead"></span></div>
    <div class="shimmer-grid">${Array.from({ length: 4 }, () => `<article class="shimmer-card"><span class="shimmer-block shimmer-kicker"></span><span class="shimmer-block shimmer-title"></span><span class="shimmer-block shimmer-lead"></span></article>`).join("")}</div>
  </section>`;
  const library = await loadLibrary();
  pages.innerHTML = `
    <section class="panel">
      <h1>Parts</h1>
      <p class="lead">Look at each part, what it does, and the blocks it adds. Drag the model to turn it.</p>
      <div class="tools">
        <input id="lq" type="search" placeholder="Search parts" aria-label="Search parts">
        <select id="lt" aria-label="Filter by type">
          <option value="">All types</option>
          <option value="robots">Robots</option>
          <option value="boards">Boards</option>
          <option value="sensors">Sensors</option>
          <option value="motors">Motors</option>
          <option value="outputs">Outputs</option>
          <option value="power">Power</option>
          <option value="structure">Structure</option>
        </select>
      </div>
      <div class="library">
        <div id="llist" class="list"></div>
        <div class="detail">
          <div>
            <div id="part3d" aria-label="3D preview"></div>
            <p id="pnote" class="note"></p>
          </div>
          <div id="pinfo" class="info"></div>
          <div id="pwire" class="info part-wiring"></div>
        </div>
      </div>
      <p id="lempty" class="empty" hidden>No parts match that search.</p>
    </section>`;

  const preview = createPreview(pages.querySelector("#part3d"));
  let current = library.find((item) => item.id === selectedId) || library[0];

  const visible = () => {
    const q = pages.querySelector("#lq").value.trim().toLowerCase();
    const type = pages.querySelector("#lt").value;
    return library.filter((item) => {
      const hay = `${item.name} ${item.explain || ""} ${item.category}`.toLowerCase();
      if (q && !hay.includes(q)) return false;
      if (type && item.type !== type) return false;
      return true;
    });
  };

  const paintInfo = (item) => {
    const info = pages.querySelector("#pinfo");
    pages.querySelector("#pwire").innerHTML = "";
    if (item.kind === "robot") {
      const extra = robotDetails(item, library);
      info.innerHTML = `
        <h2>${esc(item.name)}</h2>
        <h3>What it does</h3><p>${esc(item.explain)}</p>
        <h3>Pins</h3><ul>${extra.pins.map((p) => `<li>${esc(p)}</li>`).join("") || "<li>No pins listed</li>"}</ul>
        <h3>Voltage</h3><ul>${extra.volts.map((p) => `<li>${esc(p)}</li>`).join("") || "<li>See each part</li>"}</ul>
        <h3>Safety notes</h3><ul>${extra.safety.map((p) => `<li>${esc(p)}</li>`).join("") || "<li>No special safety notes.</li>"}</ul>
        <h3>Blocks it adds</h3><ul>${extra.blocks.map((p) => `<li>${esc(p)}</li>`).join("") || "<li>No extra blocks.</li>"}</ul>
        <h3>Parts</h3><p>${esc(extra.parts.join(", "))}</p>`;
      return;
    }
    const pins = (item.pins || []).map(pinText);
    info.innerHTML = `
      <h2>${esc(item.name)}</h2>
      <h3>What it does</h3><p>${esc(item.explain || "")}</p>
      <h3>Pins</h3><ul>${pins.map((p) => `<li>${esc(p)}</li>`).join("") || "<li>No pins</li>"}</ul>
      <h3>Voltage</h3><p>${esc(SENSOR_DEFS[item.id]?.power || powerText(item.power))}</p>
      <h3>Safety notes</h3><ul>${(item.safety || []).map((p) => `<li>${esc(p)}</li>`).join("") || "<li>No special safety notes.</li>"}</ul>
      <h3>Blocks it adds</h3><ul>${(item.blocks || []).map((p) => `<li>${esc(p)}</li>`).join("") || "<li>No extra blocks.</li>"}</ul>`;
    pages.querySelector("#pwire").innerHTML = `${connectionsForPart(item.id, "uno").length ? `<h3>Wiring</h3>
        <label class="part-wire-board">Board <select>${WIRE_BOARDS.map(([id, name]) => `<option value="${id}"${id === wireBoard ? " selected" : ""}>${name}</option>`).join("")}</select></label>
        <p>Default pins are shown. A project may use other free pins. Check the printed pin names on your module.</p>
        <div class="part-wire-host"></div>` : ""}`;
    const host = pages.querySelector(".part-wire-host");
    if (host) {
      const draw = () => mountWiringScreen(host, () => ({ board: wireBoard, list: connectionsForPart(item.id, wireBoard), title: item.name }));
      pages.querySelector(".part-wire-board select").onchange = (e) => { wireBoard = e.target.value; draw(); };
      draw();
    }
  };

  const drawList = () => {
    const shown = visible();
    const list = pages.querySelector("#llist");
    const scroll = list.scrollTop;
    list.innerHTML = listHtml(shown, current);
    list.scrollTop = scroll;
    pages.querySelector("#lempty").hidden = shown.length > 0;
    pages.querySelector(".detail").hidden = shown.length === 0;
    pages.querySelectorAll("#llist button").forEach((button) => {
      button.onclick = () => select(library.find((item) => `${item.kind}:${item.id}` === button.dataset.key));
    });
  };

  const select = async (item) => {
    if (!item) return;
    current = item;
    const url = new URL(location.href);
    url.search = `?page=parts&part=${encodeURIComponent(item.id)}${item.kind === "robot" ? "&kind=robot" : ""}`;
    history.replaceState(null, "", url);
    drawList();
    paintInfo(item);
    pages.querySelector("#pnote").textContent = "Loading 3D preview…";
    const note = await preview.show(item);
    if (note && current === item) {
      pages.querySelector("#pnote").textContent = note.text || "Drag to turn the model.";
    }
  };

  const filter = () => {
    const shown = visible();
    if (shown.length && !shown.includes(current)) select(shown[0]);
    else drawList();
  };
  pages.querySelector("#lq").oninput = filter;
  pages.querySelector("#lt").onchange = filter;
  if (new URLSearchParams(location.search).get("kind") === "robot") {
    current = library.find((item) => item.kind === "robot" && item.id === selectedId) || current;
  }
  drawList();
  if (current) await select(current);
}
