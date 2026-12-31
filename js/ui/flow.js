import { loadCatalogParts, loadBuilds, saveBuilds } from "../core/builder.js";
import { fillPictures, robotImage, savedRobotImage, removeRobotPicture } from "../sim/pictures.js";
import { ART, CHOICES, HOME_BOARD, esc } from "./flow-art.js";
import { registry } from "../../projects/registry.js";
import { APPS } from "./home-apps.js";
import { say } from "./toast.js";
import { loadCards } from "../core/project-loader.js";
import { paid, session } from "../account/session.js";

const FREE = new Set(["pedestrian-crossing", "blinking-led", "night-light"]);
const locked = () => !(paid() || session()?.account?.role === "platform_admin");
const lockCard = (html, pro) => pro && locked()
  ? `<div class="pro-lock">${html.replace("<a ", "<a aria-disabled=\"true\" ").replace(/href="[^"]*"/, 'href="index.html?page=pay"')}<span class="pro-badge">Pro</span></div>`
  : html;

const back = `<div class="flow-foot"><a class="flow-btn" href="index.html">← Back</a></div>`;

export function showFlowHome(pages) {
  const app = (a) => {
    const inside = `<span class="home-app-icon"><svg viewBox="0 0 24 24" aria-hidden="true">${a.icon}</svg></span><span>${esc(a.name)}</span>`;
    return /^https?:\/\//.test(a.url)
      ? `<a class="home-app" style="--app:${a.colour}" href="${esc(a.url)}" target="_blank" rel="noopener">${inside}</a>`
      : `<button type="button" class="home-app" style="--app:${a.colour}" data-soon="${esc(a.name)}: this link is coming soon.">${inside}</button>`;
  };
  const card = (page, art, name, text) => `<a class="start-card" href="index.html?page=${page}">
        <span class="start-art ${page}">${art}</span><span class="start-text"><b>${name}</b><small>${text}</small></span></a>`;
  const picture = (id) => `<img src="${robotImage(id)}" alt="">`;
  pages.innerHTML = `<section class="start">
    <div class="start-top">
      <svg class="start-traces" viewBox="0 0 1400 212" aria-hidden="true">
        <path d="M-900 34H210L262 86H330M-900 178H96L140 222M-900 62H60L112 114V240M2300 50H1150L1108 92H1060M2300 82H1240L1166 156H1080M2300 178H1290L1250 218"/>
        <circle cx="1052" cy="50" r="7"/><path d="M1059 50H1110L1140 20H2300M394 26H440"/><circle cx="387" cy="26" r="7"/><circle cx="447" cy="26" r="7"/>
        <path class="power" pathLength="1" d="M-900 106H150L190 146H300"/>
      </svg>
      <h1>What do you want to do?</h1>
    </div>
    <div class="start-in">
      <div class="start-cards">
        ${card("lab", HOME_BOARD, "Breadboard Lab", "Build and test a circuit")}
        ${card("projects", `<img src="assets/images/lessons/pedestrian-crossing.jpg" alt="">`, "Pick a Project", "Follow a ready-made lesson")}
        ${lockCard(card("create", picture("line-follower"), "Create a Robot", "Choose parts and program it"), true)}
        ${lockCard(card("drone", picture("drone"), "Build a Drone", "Assemble it and fly it in 3D"), true)}
      </div>
      <section class="home-apps" aria-labelledby="home-apps-title">
        <h2 id="home-apps-title">Apps</h2>
        <div class="home-apps-grid">${APPS.map(app).join("")}</div>
      </section>
    </div>
  </section>`;
  for (const b of pages.querySelectorAll("[data-soon]")) b.onclick = () => say(b.dataset.soon);
}

export async function showFlowProjects(pages) {
  pages.innerHTML = `<section class="account-stage wide shimmer-page" aria-busy="true" aria-label="Loading">
    <div class="shimmer-banner"><span class="shimmer-block shimmer-kicker"></span><span class="shimmer-block shimmer-title"></span><span class="shimmer-block shimmer-lead"></span></div>
    <div class="shimmer-grid">${Array.from({ length: 4 }, () => `<article class="shimmer-card"><span class="shimmer-block shimmer-kicker"></span><span class="shimmer-block shimmer-title"></span><span class="shimmer-block shimmer-lead"></span></article>`).join("")}</div>
  </section>`;
  const lessonIds = registry.filter((entry) => entry.lesson);
  const cards = await loadCards(lessonIds);
  const group = (title, list) => list.length ? `<h2>${title}</h2><div class="lesson-grid">${list.map((p) => `
      ${lockCard(`<a class="lesson-card" href="index.html?project=${encodeURIComponent(p.id)}" data-lesson="${esc(p.id)}">
        <img src="${esc(p.image)}" alt="${esc(p.title)} 3D scene" loading="lazy">
        <h3>${esc(p.title)}</h3>
        <div class="lesson-meta"><span class="lesson-level ${esc(p.difficulty)}">${esc(p.difficulty)}</span><span>About ${p.minutes} minutes</span></div>
        <p><b>Goal:</b> ${esc(p.goal)}</p>
        ${p.boards ? `<p class="lesson-board"><b>Board:</b> ${esc(p.boards)}</p>` : ""}
      </a>`, !FREE.has(p.id))}`).join("")}</div>` : "";
  pages.innerHTML = `<section class="flow flow-home flow-lessons">
    <h1>Pick a Project</h1>
    <div class="flow-cards flow-three">
      <a class="flow-card" href="index.html?project=pedestrian-crossing"><span class="flow-art"><img src="assets/images/lessons/pedestrian-crossing.jpg" alt=""></span><span>Pedestrian Crossing</span></a>
      ${lockCard(`<a class="flow-card" href="index.html?project=traffic-light"><span class="flow-art" data-picture="traffic-light">${ART.light}</span><span>Traffic Light</span></a>`, true)}
      ${lockCard(`<a class="flow-card" href="index.html?project=line-follower"><span class="flow-art" data-picture="line-follower">${ART.car}</span><span>Line Follower</span></a>`, true)}
      ${lockCard(`<a class="flow-card" href="index.html?project=robot-arm"><span class="flow-art" data-picture="robot-arm">${ART.arm}</span><span>Robot Arm</span><small class="arm-card-description">Move five servos and open and close a gripper.</small><small class="arm-card-difficulty">Medium · 20 minutes</small></a>`, true)}
    </div>
    ${group("Robot car projects", cards.filter((p) => p.car))}
    ${group("Learn with electronics", cards.filter((p) => !p.car))}
    ${back}
  </section>`;
  fillPictures(pages, robotImage);
}

function legacyWorlds(robots) {
  let worlds = [];
  try {
    worlds = JSON.parse(localStorage.getItem("bb2-built-worlds") || "null")?.worlds || [];
  } catch (e) {}
  worlds = worlds.filter((w) => w && w.id && !robots.some((r) => r.legacyWorld === w.id));
  if (!worlds.length) return "";
  return `<section class="flow-legacy"><h2>Earlier environments</h2><div class="wz-row">
    ${worlds.map((w) => `<a class="flow-small" href="index.html?page=worlds&world=${encodeURIComponent(w.id)}">${esc(w.name || "Environment")}</a>`).join("")}
  </div></section>`;
}

export async function showMyRobots(pages) {
  pages.innerHTML = `<section class="account-stage wide shimmer-page" aria-busy="true" aria-label="Loading">
    <div class="shimmer-banner"><span class="shimmer-block shimmer-kicker"></span><span class="shimmer-block shimmer-title"></span><span class="shimmer-block shimmer-lead"></span></div>
    <div class="shimmer-grid">${Array.from({ length: 4 }, () => `<article class="shimmer-card"><span class="shimmer-block shimmer-kicker"></span><span class="shimmer-block shimmer-title"></span><span class="shimmer-block shimmer-lead"></span></article>`).join("")}</div>
  </section>`;
  const parts = await loadCatalogParts();
  const render = () => {
    const data = loadBuilds(parts);
    const robots = [...data.robots].reverse();
    pages.innerHTML = `<section class="flow">
      <h1>My robots</h1>
      ${robots.length ? `<div class="flow-saved-grid">${robots.map((r) => {
        const choice = CHOICES.find((c) => c.id && c.base === r.base);
        const href = r.draft
          ? `index.html?page=create&robot=${encodeURIComponent(r.id)}&step=3`
          : `index.html?build=${encodeURIComponent(r.id)}`;
        return `<article class="flow-saved-card">
          <a class="flow-saved-open" href="${href}">
            <span class="flow-art" data-picture="${esc(r.id)}">${ART[choice?.art || "car"]}</span>
            <span>${esc(r.name)}</span>
          </a>
          <div class="flow-saved-actions">
            <a class="flow-small" href="index.html?page=create&robot=${encodeURIComponent(r.id)}&step=3">Edit robot</a>
            <button class="flow-small danger" data-delete="${esc(r.id)}">Delete</button>
          </div>
        </article>`;
      }).join("")}</div>` : `<div class="flow-empty"><p>No robots yet.</p><a class="flow-btn primary" href="index.html?page=create">Create a Robot</a></div>`}
      ${legacyWorlds(robots)}
      ${back}
    </section>`;
    fillPictures(pages, (id) => {
      const r = robots.find((x) => x.id === id);
      return r ? savedRobotImage(r) : "";
    });
    pages.querySelectorAll("[data-delete]").forEach((b) => {
      b.onclick = () => {
        const current = loadBuilds(parts);
        const r = current.robots.find((x) => x.id === b.dataset.delete);
        if (!r || !confirm(`Delete “${r.name}” and its program?`)) return;
        current.robots = current.robots.filter((x) => x.id !== r.id);
        if (current.current === r.id) current.current = current.robots[0]?.id || null;
        if (saveBuilds(current)) {
          try { localStorage.removeItem(`bb2-built-${r.id}`); } catch (e) {}
          removeRobotPicture(r.id);
        }
        render();
      };
    });
  };
  render();
}
