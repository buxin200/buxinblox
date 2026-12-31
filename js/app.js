import { registry, projectId } from "../projects/registry.js";
import { loadBlockly, loadThree } from "./core/libs.js";
import { lowGraphics, setLowGraphics } from "./core/quality.js";
import { $ } from "./ui/dom.js";
import { say } from "./ui/toast.js";
import { importSite } from "./account/content.js";
import { guestLocked, mountAccountBar, needsStart, remind, showAdmin, showClaim, showIdCard, showIndividualRegister, showPaid, showPay, showProfile, showReset, showSchool, showSchoolRegister, showSignIn, showStart } from "./account/pages.js";
import { showDroneWait, showDroneWorlds } from "./ui/drone-start.js";
import { beat, pingRender, pullProgress, pushProgress, refreshAccount } from "./account/session.js";

const HOME_CSS = new Set(["css/base.css", "css/layout.css", "css/pages.css", "css/flow.css", "css/home.css", "css/feedback.css", "css/account.css", "css/screens.css"]);

function loadRestCss() {
  document.querySelectorAll("link[data-later]").forEach((link) => {
    link.rel = "stylesheet";
  });
}

const FREE = new Set(["traffic-light", "blinking-led", "night-light"]);

function markNav(page) {
  document.body.classList.toggle("at-home", page === "home"); // The home page has a plain top bar.
  document.querySelectorAll("[data-nav]").forEach((link) => {
    link.classList.toggle("on", link.dataset.nav === page);
    if (link.dataset.nav === page) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

// Each page loads only the code and libraries that it uses.
async function openWorkspace(id, ids, builtId = null) {
  const [{ startWorkspace }] = await Promise.all([import("./workspace.js"), loadThree(), loadBlockly(), import("./sim/scene.js")]);
  await startWorkspace(id, ids, builtId, { markNav, startPages });
}

// The Breadboard Lab shows the breadboard first, and then loads the shared block editor beside it.
async function openLab(ids) {
  const work = $("work"), view = work.querySelector(".view"), blocks = $("bk");
  document.body.classList.remove("pages");
  $("pages").hidden = true;
  work.hidden = false;
  work.classList.add("lab-work");
  markNav("");
  document.title = "Breadboard Lab · BuxinBlox";
  $("edit-robot").textContent = "← Back";
  $("edit-robot").onclick = () => { location.href = "index.html"; };
  $("robot-name").value = "Breadboard Lab";
  work.dataset.mobile = "stage";
  for (const tab of work.querySelectorAll("[data-mobile-tab]")) {
    const on = tab.dataset.mobileTab === "stage";
    if (on) tab.textContent = "Breadboard";
    tab.classList.toggle("on", on);
    tab.setAttribute("aria-selected", String(on));
    tab.onclick = () => { work.dataset.mobile = tab.dataset.mobileTab; };
  }
  const { mountBreadboardLab } = await import("./lab/index.js");
  const lab = mountBreadboardLab(view);
  const wait = document.createElement("p");
  wait.className = "lab-wait";
  wait.textContent = "Loading blocks…";
  blocks.append(wait);
  const start = [...work.querySelectorAll("#run, #step")];
  for (const b of start) b.disabled = true;
  await new Promise((resolve) => setTimeout(resolve, 30)); // Lets the breadboard appear and react first.
  const problem = (text) => { wait.textContent = text; if (!wait.isConnected) blocks.replaceChildren(wait); };
  try {
    const [{ startWorkspace }] = await Promise.all([import("./workspace.js"), loadBlockly()]);
    if (!window.Blockly) {
      problem("The blocks could not load. Check your internet connection and refresh the page. You can still build and test circuits.");
      return;
    }
    wait.remove();
    const stage = { model: { writePin() {}, reset() {}, start() {}, resetPosition() {} }, home: lab.fit };
    await startWorkspace("breadboard-lab", ids, null, { markNav, startPages, project: lab.project, stage });
    for (const b of start) b.disabled = false;
  } catch (e) {
    console.error(e);
    problem("The blocks could not open. Refresh the page to try again. Your circuit is saved.");
  }
}

async function openDrone(ids, params) {
  const step = Number(params.get("step")) || 1;
  document.body.classList.add("pages");
  $("work").hidden = true;
  $("pages").hidden = false;
  markNav("drone");
  if (step === 1) {
    showDroneWorlds($("pages"), say);
    return;
  }
  showDroneWait($("pages"), step === 3 ? 3 : 2);
  const drone = await importSite("js/drone/page.js");
  if (step === 3) await drone.openDroneProgram(ids, { markNav, startPages });
  else await drone.showDronePages($("pages"), step);
}

async function openLegacyWorld(params) {
  const { loadWorldTemplates, loadWorlds } = await import("./core/world-editor.js");
  const templates = await loadWorldTemplates();
  const worlds = loadWorlds(templates).worlds;
  const world = worlds.find((w) => w.id === params.get("world"));
  if (!world) {
    const robot = params.get("robot");
    if (robot) {
      location.replace(`index.html?page=create&robot=${encodeURIComponent(robot)}&step=3`);
      return;
    }
    await startPages("my-robots");
    return;
  }
  const { importLegacyWorld } = await import("./core/project-copy.js");
  const robot = await importLegacyWorld(world);
  location.replace(`index.html?page=create&robot=${encodeURIComponent(robot.id)}&step=3`);
}

async function startPages(page) {
  document.body.classList.add("pages");
  $("work").hidden = true;
  $("pages").hidden = false;
  markNav(page);
  const params = new URLSearchParams(location.search);
  if (page === "parts") {
    if (guestLocked("pro")) { lockPage(pages, "Parts are Pro. Sign in to open them."); return; }
    const [{ showParts }] = await Promise.all([import("./ui/pages.js"), loadThree()]);
    await showParts($("pages"), params.get("part"));
    return;
  }
  if (page === "create") {
    const { showWizard } = await import("./ui/wizard.js");
    await showWizard($("pages"), params);
    return;
  }
  const flow = await import("./ui/flow.js");
  if (page === "projects") await flow.showFlowProjects($("pages"));
  else if (page === "my-robots") await flow.showMyRobots($("pages"));
  else flow.showFlowHome($("pages"));
}

function lockPage(pages, text) {
  document.body.classList.add("pages");
  $("work").hidden = true;
  $("pages").hidden = false;
  pages.innerHTML = `<section class="account-card"><h1>Pro</h1><p>${text}</p><a class="big gold" href="index.html?page=signin">Sign in</a></section>`;
}

async function start() {
  mountAccountBar();
  pingRender();
  const checking = refreshAccount().then(async (account) => {
    remind(account);
    mountAccountBar();
    await pullProgress();
    pushProgress();
    beat();
    setInterval(beat, 30000);
    return account;
  });
  const ids = registry.map(projectId).filter(Boolean);
  const params = new URLSearchParams(location.search);
  const requested = params.get("project");
  const builtId = params.get("build");
  const page = params.get("page");
  const pages = $("pages");
  if (page && page !== "start") loadRestCss();
  if (requested || builtId || page === "lab" || page === "drone" || page === "create") loadRestCss();
  if (page === "start" || (needsStart() && !page && !requested && !builtId)) {
    document.body.classList.add("pages");
    $("work").hidden = true;
    pages.hidden = false;
    showStart(pages);
    checking.catch(() => {});
    return;
  }
  if (["signin", "school-register", "individual-register", "reset", "claim", "pay", "paid", "school", "admin", "id-card", "profile"].includes(page)) {
    document.body.classList.add("pages");
    $("work").hidden = true;
    pages.hidden = false;
    if (page === "signin") showSignIn(pages);
    else if (page === "school-register") showSchoolRegister(pages);
    else if (page === "individual-register") showIndividualRegister(pages);
    else if (page === "reset") showReset(pages, params.get("token"));
    else if (page === "claim") showClaim(pages);
    else if (page === "pay") await showPay(pages);
    else if (page === "paid") await showPaid(pages, params.get("payment"));
    else if (page === "school") await showSchool(pages);
    else if (page === "id-card") await showIdCard(pages);
    else if (page === "profile") await showProfile(pages);
    else await showAdmin(pages);
    return;
  }
  checking.catch(() => {});
  if (builtId) {
    if (guestLocked("pro")) { lockPage(pages, "Saved robots need a paid account."); return; }
    await openWorkspace(`built-${builtId}`, ids, builtId);
    return;
  }
  if (requested && ids.includes(requested)) {
    if (!FREE.has(requested) && guestLocked("pro")) { lockPage(pages, "This project is Pro. Sign in to open it."); return; }
    await openWorkspace(requested, ids);
    return;
  }
  if (page === "build") {
    const robot = params.get("robot");
    location.replace(robot ? `index.html?page=create&robot=${encodeURIComponent(robot)}&step=3` : "index.html?page=my-robots");
    return;
  }
  if (page === "worlds") {
    await openLegacyWorld(params);
    return;
  }
  if (page === "drone") {
    if (guestLocked("pro")) { lockPage(pages, "Build a Drone is Pro. Sign in to open it."); return; }
    await openDrone(ids, params);
    return;
  }
  if (page === "lab") {
    await openLab(ids);
    return;
  }
  if (page === "create" || page === "my-robots") {
    if (guestLocked("pro")) { lockPage(pages, "This page is Pro. Sign in to open it."); return; }
  }
  await startPages(["projects", "create", "my-robots", "parts"].includes(page) ? page : "home");
}

const low = $("low-graphics");
low.checked = lowGraphics;
low.onchange = () => {
  if (setLowGraphics(low.checked)) location.reload(); // The page saves its work before it closes.
  else {
    low.checked = lowGraphics;
    say("This browser could not remember the setting.");
  }
};

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
start();
void HOME_CSS;
