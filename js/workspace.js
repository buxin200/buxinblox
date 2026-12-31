import { loadProject } from "./core/project-loader.js";
import { generateArduino } from "./core/arduino-generator.js";
import { createInterpreter } from "./core/interpreter.js";
import { saveDraft, loadDraft, useDraftKey, backupDraft } from "./core/autosave.js";
import { defineBlocks } from "./blocks/definitions.js";
import { buildToolbox } from "./blocks/toolbox.js";
import { createWorkspace } from "./blocks/workspace.js";
import { isEsp32 } from "./hardware/boards.js";
import { $, onPhone } from "./ui/dom.js";
import { say } from "./ui/toast.js";
import { setupTabs } from "./ui/tabs.js";
import { setupSettings } from "./ui/settings.js";
import { defaultCalibration, normalizeCalibration } from "../../parts/robot-car/calibration.js";
import { setupBlockEditor } from "./ui/block-editor.js";
import { createPinSystem, pinLabel } from "./core/pin-blocks.js";
import { SENSOR_DEFS } from "../../parts/sensor-defs.js";
import { setupVariables } from "./ui/variables.js";
import { logicIssues } from "./blocks/logic.js";
import { setupCodeMode } from "./ui/code-mode.js";
import { setupUploadPanel, selectedBoard } from "./ui/upload-panel.js";
import { setupFullScreen } from "./ui/full-screen.js";
import { setupControls, showRunState, speed } from "./ui/controls.js";
import { EMPTY_PROGRAM } from "./ui/flow-art.js";

// The drone has no board and no pins, so its page has no wiring, sensor settings or upload.
const NO_COMPONENTS = { categories: (list) => list, attach() {}, arduino: () => ({ statement() {} }), simulate() {}, conflicts: () => [], render() {}, async changeBoard() {} };
const NO_SENSORS = { categories: (list) => list, attach() {}, arduino: () => ({ expression() {}, header: () => "" }), expression() {}, conflicts: () => [], render() {}, save: () => ({}) };

// The programming page: blocks, 3D view, settings and upload.
// The Breadboard Lab gives its own project and a stage: the breadboard takes the place of the 3D view.
export async function startWorkspace(id, ids, builtId, { markNav, startPages, project: given, stage }) {
  document.body.classList.remove("pages");
  $("pages").hidden = true;
  $("work").hidden = false;
  markNav(builtId ? "my-robots" : "");
  if (given) useDraftKey(given.draftKey || "bb2-lab-program");
  else if (builtId) useDraftKey(`bb2-built-${builtId}`);
  else if (id !== ids[0]) useDraftKey(`bb2-${id}`);

  let project = given;
  try {
    if (given) {
      // This project is ready.
    } else if (builtId) {
      const { loadBuiltProject } = await import("./core/built-project.js");
      project = await loadBuiltProject(builtId);
    } else {
      project = await loadProject(id);
    }
  } catch (e) {
    console.error(e);
    await startPages(builtId ? "my-robots" : "projects");
    say(e.message || "This project could not be opened.");
    return;
  }
  const { prepareSensors, createSensors, restoreSensorBlocks } = await import("./ui/sensors.js");
  const { config, blocks, circuit, drone } = project;
  const sensorDefinitions = drone ? [] : await prepareSensors(project);
  const fromCode = !!circuit || !!drone; // Block programs that run from their generated code.
  let connectionList = [];
  let connectionBoard = "uno";
  const { connectionsFor, connectionComments } = await import("./core/connections.js");
  const { mountWiringScreen, openWiringDialog, refreshWiringDialog } = await import("./ui/wiring-screen.js");

  $("title").textContent = "3D";
  document.title = `${config.heading} · BuxinBlox`;
  const settings = setupSettings(config.pins, config.options);
  const wiringState = () => ({ board: connectionBoard, list: connectionList, title: config.heading });
  window.buxinWiring = wiringState; // Lets tests read the connection list in use.
  if (!builtId && !fromCode && !project.lesson && project.id !== "line-follower" && !project.arm) {
    const diagram = document.createElement("div");
    diagram.className = "build-wiring";
    settings.panel.prepend(diagram);
  }
  const isCar = project.id === "line-follower" || project.built?.base === "robot-car" || project.robot?.parts?.["robot-car"] !== undefined;
  if (isCar) settings.carCalibration = defaultCalibration();
  if (project.lesson) $("board").value = project.built.board;
  if (builtId) {
    $("board").value = project.built.board;
    $("board").disabled = true;
    $("board").title = "Change the board with Edit robot.";
    for (const p of config.pins) $(p.name).readOnly = true;

    const info = document.createElement("div");
    info.className = "build-workspace-info";
    for (const warning of project.warnings) {
      const p = document.createElement("p");
      p.className = "build-warning";
      p.textContent = "Check: " + warning;
      info.append(p);
    }
    const details = document.createElement("details");
    details.open = true;
    const summary = document.createElement("summary");
    summary.textContent = "Wiring diagram";
    details.append(summary);
    const diagram = document.createElement("div");
    diagram.className = "build-wiring";
    details.append(diagram);
    info.append(details);
    settings.panel.prepend(info);
    if (project.warnings.length) say(`Check your robot before uploading:\n${project.warnings.join("\n")}`);
  }

  const scene = stage || (await import("./sim/scene.js")).createScene($("s3"), project, settings);
  const clock = scene.model.clock;
  const { createComponents, componentDefinitions } = await import("./ui/components.js");
  const components = drone ? NO_COMPONENTS : createComponents({ project, settings, scene });
  const sensors = drone ? NO_SENSORS : createSensors({ project, settings, scene });

  if (!window.Blockly) alert("Blocks could not load. Check your internet and refresh.");
  defineBlocks([...blocks.definitions, ...componentDefinitions, ...sensorDefinitions]);
  const pinSystem = createPinSystem(project, settings, $("board"));
  pinSystem.define();
  settings.hidePins();
  const getToolbox = () => buildToolbox(blocks.toolbox, pinSystem.toolboxCategories(components.categories(sensors.categories(blocks.categories || []))), true);
  const workspace = createWorkspace($("bk"), getToolbox());
  const { ws } = workspace;
  pinSystem.attach(ws);
  components.attach(ws, pinSystem);
  sensors.attach(ws, pinSystem);
  setupVariables(ws);

  const baseSimulate = blocks.simulate && (scene.model.robot || builtId || project.arm || project.lesson) ? blocks.simulate(scene.model.robot) : undefined;
  const wiring = {
    pinSystem,
    outputPin(block) {
      const name = blocks.outputName?.(block) ?? null;
      return name === null ? null : settings.pin(name);
    },
    arduino(api) {
      const base = blocks.arduino ? blocks.arduino(api, settings) || {} : {};
      const extra = components.arduino(api);
      const sensorCode = sensors.arduino(api);
      return {
        ...base,
        statement(b) {
          const sensor = sensorCode.statement?.(b);
          if (sensor !== undefined) return sensor;
          const own = extra.statement(b);
          return own !== undefined ? own : base.statement?.(b);
        },
        setup() {
          return [...(base.setup?.() || []), ...(extra.setup?.() || []), ...(sensorCode.setup?.() || [])];
        },
        expression(b) {
          const sensor = sensorCode.expression(b);
          if (sensor !== undefined) return sensor;
          const own = extra.expression?.(b);
          return own !== undefined ? own : base.expression?.(b);
        },
        header() {
          return (base.header?.() || "") + (extra.header?.() || "") + sensorCode.header();
        },
      };
    },
    simulate: {
      ...baseSimulate,
      expression(b, ev) { return sensors.expression(b, ev) ?? components.expression?.(b) ?? baseSimulate?.expression?.(b); },
      statement(b, ev) {
        sensors.statement?.(b, ev);
        components.simulate(b);
        baseSimulate?.statement?.(b, ev);
      },
    },
  };
  wiring.connectionComments = () => circuit ? circuit.comments() : connectionComments(connectionList);
  const getCode = () => generateArduino(ws, wiring, { esp32: isEsp32(selectedBoard()), inSetup: !!drone });

  const interpreter = createInterpreter(ws, wiring, {
    speed,
    testInput: settings.testInput,
    writePin: scene.model.writePin,
    reset: () => {
      pinSystem.resetLights();
      scene.model.reset();
      sensors.reset?.();
    },
    start: scene.model.start,
    highlight: (block) => editor?.highlightRunning(block),
    advance: clock?.advance,
    stepMs: clock?.stepMs,
    loopMs: clock?.loopMs,
    print: (value) => say("Serial: " + value),
    warn: (message) => say(message),
    onChange: showRunState,
  });

  const codeMode = setupCodeMode({ project, settings, pinSystem, scene, ws, board: $("board") });
  // Block programs on the breadboard run from their generated code, so blocks and code act on the same circuit.
  const activeRunner = () => fromCode || codeMode.isCode() ? codeMode.runtime : interpreter;
  const runBlocks = (step) => {
    const code = getCode();
    return !!code.start && codeMode.runBlocks(code, step);
  };
  const runner = {
    toggle: () => {
      if (codeMode.mode === "choose") return false;
      return codeMode.isCode() ? codeMode.runtime.start(codeMode.code().text) : fromCode ? runBlocks(false) : interpreter.toggle();
    },
    step: () => {
      if (codeMode.mode === "choose") return false;
      return codeMode.isCode() ? codeMode.runtime.step(codeMode.code().text) : fromCode ? runBlocks(true) : interpreter.step();
    },
    stop: () => activeRunner().stop(),
    togglePause: () => activeRunner().togglePause(),
    isRunning: () => interpreter.isRunning() || codeMode.runtime.isRunning(),
  };

  let ready = false;
  let lessonUI = null;
  let editor = null;
  let armSettings = null;
  let carSettings = null;
  const status = (ok) => {
    $("saved-state").textContent = ok ? "✓ Saved" : "Could not save";
  };
  const programData = () => {
    const bbCode = codeMode.save();
    return {
      ...workspace.save(), bbPins: pinSystem.metadata(), ...sensors.save(), ...(bbCode ? { bbCode } : {}),
      ...(lessonUI ? { bbLesson: lessonUI.save() } : project.savedLesson ? { bbLesson: project.savedLesson } : {}),
      ...(project.arm ? { bbArm: project.arm.save() } : {}),
      ...(isCar ? { bbCar: normalizeCalibration(settings.carCalibration) } : {}),
    };
  };
  const save = () => {
    if (!ready) return;
    const ok = saveDraft(programData);
    pinSystem.persistCustom();
    status(ok);
  };

  const loadExample = () => {
    if (confirm(config.examplePrompt || "Replace your blocks with the original project?")) {
      runner.stop();
      loadProgram(blocks.example);
      save();
      refreshEditor();
    }
  };

  setupControls({
    workspace,
    interpreter: runner,
    onExample: loadExample,
    onResetView: scene.home,
    onEdit: save,
    ignoreBlockChanges: () => codeMode.isCode(),
    onReset: scene.model.resetPosition,
    startName: project.startName,
    beforeRun: () => {
      if (codeMode.mode === "choose") {
        say("Choose Blocks or Arduino code first.");
        return false;
      }
      if (circuit) return circuitReady();
      if (codeMode.isCode()) return true;
      const errors = [...pinSystem.validate(), ...components.conflicts(), ...sensors.conflicts(), ...logicIssues(ws)].filter((i) => i.level === "error");
      if (!errors.length) return true;
      say(errors.map((i) => i.message).join("\n"));
      return false;
    },
  });
  setupTabs();

  const blockIssues = () => [...pinSystem.validate(), ...components.conflicts(), ...sensors.conflicts(), ...logicIssues(ws)];
  const unique = (list) => [...new Set(list)];
  // Pins in the program that do not agree with the wires on the breadboard.
  const circuitWarnings = () => unique(codeMode.isCode() ? codeMode.circuitIssues()
    : blockIssues().filter((i) => i.level === "warning").map((i) => i.message));
  // Checks power and pins before a program runs on the breadboard.
  function circuitReady() {
    const problem = circuit.canRun();
    const errors = codeMode.isCode() ? [] : unique(blockIssues().filter((i) => i.level === "error").map((i) => i.message));
    if (problem || errors.length) {
      say([problem, ...errors].filter(Boolean).join("\n"));
      return false;
    }
    const warnings = circuitWarnings();
    if (warnings.length) say("Check your wires:\n" + warnings.slice(0, 4).join("\n"));
    return true;
  }

  function loadProgram(data) {
    restoreSensorBlocks(data);
    const prepared = pinSystem.prepare(data);
    workspace.load(prepared);
    pinSystem.loaded(prepared);
    if (data.bbCode || circuit) codeMode.load(data.bbCode || { mode: "blocks" });
    if (isCar) {
      settings.carCalibration = normalizeCalibration(data.bbCar);
      carSettings?.load(data.bbCar);
    }
    if (project.arm) {
      if (armSettings) armSettings.load(data.bbArm);
      else if (data.bbArm) project.arm.applySettings(data.bbArm);
    }
  }

  if (circuit) {
    sensors.setParts(circuit.items());
    connectCircuit();
  }
  try {
    loadProgram(loadDraft());
    components.changeBoard().catch((e) => console.warn(e));
  } catch (x) {
    if (x.message !== "No saved program.") console.warn(x);
    backupDraft();
    loadProgram(builtId ? EMPTY_PROGRAM() : blocks.example);
  }
  ready = true;

  if (project.arm) {
    const { setupArmSettings } = await import("./ui/arm-settings.js");
    armSettings = setupArmSettings({
      project, settings, board: $("board"),
      stop: () => runner.stop(),
      save: () => { save(); refreshEditor(); },
    });
  }

  if (isCar) {
    const { setupCarSettings } = await import("./ui/car-settings.js");
    carSettings = setupCarSettings({
      project, settings,
      stop: () => runner.stop(),
      save: () => { save(); refreshEditor(); },
    });
  }

  // The breadboard uses these to keep the program equal to its parts and wires.
  let circuitSignature = "";
  function connectCircuit() {
    circuit.connect({
      sensors,
      running: () => runner.isRunning(),
      stop: () => { if (runner.isRunning()) runner.stop(); },
      program: programData,
      hasOwnCode: () => codeMode.hasOwnCode(),
      load(data) {
        runner.stop();
        for (const c of sensors.electronics.list) c.options = { ...(data.bbElectronics?.[c.id] || {}) };
        loadProgram(data);
        codeMode.apply();
        refreshEditor();
        save();
      },
      address: (p) => sensors.electronics.address(sensors.electronics.list.find((c) => c.mount === circuit.mountOf(p)) || { options: {} }),
      setAddress(p, value) {
        const c = sensors.electronics.list.find((x) => x.mount === circuit.mountOf(p));
        if (!c) return;
        c.options.address = value;
        document.dispatchEvent(new Event("bb-electronics-change"));
      },
      sync: syncCircuit,
    });
  }
  function syncCircuit() {
    const signature = JSON.stringify([circuit.boardId(), circuit.items(), circuit.groups().map((g) => [g.id, g.label, g.pins.map((p) => [p.wired, p.warn])]), circuit.categories(), circuit.comments()]);
    if (!editor || signature === circuitSignature) return;
    circuitSignature = signature;
    sensors.setParts(circuit.items());
    const board = circuit.board($("board").value);
    const boardChanged = board !== $("board").value;
    $("board").value = board;
    for (const o of $("board").options) o.disabled = circuit.board(o.value) !== o.value;
    $("board").title = circuit.hasBoard() ? "This is the board on your breadboard." : "Add a board to the breadboard first.";
    if (boardChanged) pinSystem.changeBoard(board);
    const changed = pinSystem.setGroups(circuit.groups());
    if ((changed || boardChanged) && runner.isRunning()) runner.stop();
    components.render();
    refreshEditor();
    save();
  }

  editor = setupBlockEditor({ ws, getCode, getToolbox });
  codeMode.connect({
    save,
    switch: () => runner.stop(),
    blockCode: () => getCode().text,
    onChange: showRunState,
    highlight: (block) => editor.highlightRunning(block),
  });
  codeMode.apply();
  if (builtId || fromCode || project.lesson || ["traffic-light", "line-follower", "robot-arm"].includes(project.id)) {
    $("code-edit").hidden = false;
    $("code-edit").onclick = () => {
      runner.stop();
      codeMode.editFromBlocks();
    };
  }
  let toolboxSignature = "";
  function refreshEditor() {
    pinSystem.sync();
    const issues = [...pinSystem.showWarnings(), ...components.conflicts(), ...sensors.conflicts(), ...logicIssues(ws)];
    components.render();
    sensors.render();
    const toolbox = getToolbox();
    const signature = JSON.stringify(toolbox);
    if (signature !== toolboxSignature) {
      if (toolboxSignature) {
        ws.updateToolbox(toolbox);
        editor.invalidateSearch();
      }
      toolboxSignature = signature;
    }
    editor.refresh(issues);
    codeMode.refresh();
    if (!fromCode) refreshWiring();
  }

  let wiringTurn = 0;
  let wiringSignature = "";
  async function refreshWiring() {
    const turn = ++wiringTurn;
    if (project.lesson) project.syncLesson?.($("board").value, pinSystem);
    const board = $("board").value;
    const list = await connectionsFor(project, board, (name) => pinSystem.pin(name));
    if (turn !== wiringTurn) return; // A newer change is already being drawn.
    const signature = JSON.stringify([board, list]);
    if (signature === wiringSignature) return;
    wiringSignature = signature;
    connectionList = list;
    connectionBoard = board;
    project.connectionBoard = board;
    project.connections = list;
    components.render();
    sensors.render();
    lessonUI?.refresh();
    armSettings?.refresh();
    settings.panel.querySelectorAll(".build-wiring").forEach((host) => mountWiringScreen(host, wiringState));
    refreshWiringDialog();
    project.lessonScene?.updateWires?.();
    editor.refresh([...pinSystem.showWarnings(), ...components.conflicts(), ...sensors.conflicts(), ...logicIssues(ws)]);
  }

  refreshEditor();
  if (circuit) syncCircuit();
  save();
  ws.addChangeListener((e) => {
    if (!e.isUiEvent) refreshEditor();
  });
  document.addEventListener("bb-electronics-change", () => {
    refreshEditor();
    save();
  });

  if (builtId) {
    const active = new Set(blocks.categories.flatMap((c) => c.blocks.map((b) => b.type)));
    for (const block of ws.getAllBlocks(false)) {
      if (block.type.startsWith("built_") && !active.has(block.type)) {
        block.setDisabledReason(true, "removed-part");
      } else if (block.type.startsWith("built_")) {
        block.setDisabledReason(false, "removed-part");
      } else if (project.arm && (block.type.startsWith("arm_"))) {
        block.setDisabledReason(!active.has(block.type), "removed-part");
      }
    }
  }

  const name = $("robot-name");
  name.value = config.heading;
  if (builtId) {
    let currentName = config.heading;
    name.oninput = () => {
      const value = name.value.trim().slice(0, 40);
      if (!value) return;
      try {
        const data = JSON.parse(localStorage.getItem("bb2-built-robots"));
        const robot = data.robots.find((r) => r.id === builtId);
        if (!robot) throw new Error("Robot not found");
        robot.name = value;
        localStorage.setItem("bb2-built-robots", JSON.stringify(data));
        currentName = value;
        document.title = `${value} · BuxinBlox`;
        status(true);
      } catch (e) {
        status(false);
      }
    };
    name.onblur = () => { if (!name.value.trim()) name.value = currentName; };
  } else {
    name.readOnly = true;
    name.classList.add("readonly");
    if (!circuit) {
      $("pick").hidden = false;
      settings.panel.append($("pick"));
    }
  }

  drone?.connect({ runner, scene });
  $("edit-robot").onclick = async () => {
    if (drone) {
      runner.stop();
      save();
      location.href = drone.editPage;
      return;
    }
    if (circuit) {
      runner.stop();
      save();
      location.href = "index.html";
      return;
    }
    if (project.arm) runner.stop();
    else interpreter.stop();
    save();
    if (builtId) {
      location.href = `index.html?page=create&robot=${encodeURIComponent(builtId)}&step=3`;
      return;
    }
    if (!confirm("Make a copy of this project to edit its robot? Your original project will stay as it is.")) return;
    $("edit-robot").disabled = true;
    try {
      const { copyProjectToRobot } = await import("./core/project-copy.js");
      const robot = await copyProjectToRobot(id, {
        ...workspace.save(), bbPins: pinSystem.metadata(),
        ...(isCar ? { bbCar: normalizeCalibration(settings.carCalibration) } : {}),
        ...(project.arm ? { bbArm: project.arm.save(), ...(codeMode.save() ? { bbCode: codeMode.save() } : {}) } : {}),
      }, selectedBoard(), settings);
      location.href = `index.html?page=create&robot=${encodeURIComponent(robot.id)}&step=3`;
    } catch (e) {
      $("edit-robot").disabled = false;
      say(e.message || "Could not edit this robot.");
    }
  };

  if (project.lesson) {
    const { setupLesson } = await import("./ui/lessons.js");
    lessonUI = await setupLesson({ project, scene, pinSystem, save, stop: () => runner.stop(), sensors });
    $("pick").onclick = () => {
      if (!confirm(`Reset ${project.lesson.title} to its original blocks, board, pins and test controls?`)) return;
      runner.stop();
      ready = false;
      try {
        localStorage.removeItem(`bb2-${id}`);
        location.reload();
      } catch (e) {
        ready = true;
        say("Could not reset this project.");
      }
    };
    save();
  }

  // Robots in a world with lamps, gas, flames, people or a clap button get controls for them.
  if (builtId && sensors.edited && scene.scene) {
    const { setupRobotWorld } = await import("./ui/world-controls.js");
    setupRobotWorld({ scene, edited: sensors.edited, robotId: builtId });
  }

  window.addEventListener("pagehide", save);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") save();
  });

  const work = $("work");
  document.querySelectorAll("[data-mobile-tab]").forEach((button) => {
    button.onclick = () => {
      work.dataset.mobile = button.dataset.mobileTab;
      document.querySelectorAll("[data-mobile-tab]").forEach((b) => {
        const on = b === button;
        b.classList.toggle("on", on);
        b.setAttribute("aria-selected", String(on));
      });
      requestAnimationFrame(() => {
        if (window.Blockly) Blockly.svgResize(ws);
        if (work.dataset.mobile === "stage") scene.home();
      });
    };
  });
  // The Breadboard Lab has its own full screen button.
  if (!circuit) setupFullScreen($("full"), $("s3"), () => scene.refit?.());
  $("wiring-open").onclick = () => {
    openWiringDialog(wiringState);
  };
  $("run").addEventListener("click", () => {
    if (codeMode.isCode() && runner.isRunning()) {
      $("t1").click();
    }
    if (onPhone() && runner.isRunning()) {
      document.querySelector('[data-mobile-tab="stage"]').click();
    }
  });

  if (drone) {
    $("work").dataset.ready = "true";
    return;
  }

  let boardInUse = pinSystem.metadata().board;
  const changeBoard = (board) => {
    if (builtId) return;
    boardInUse = board;
    if (runner.isRunning()) runner.stop();
    pinSystem.changeBoard(board);
    components.changeBoard().catch((e) => console.warn(e));
    refreshEditor();
    save();
  };
  setupUploadPanel(
    () => codeMode.isCode() ? codeMode.code() : getCode(),
    changeBoard,
    () => {
      if (codeMode.mode === "choose") {
        say("Choose Blocks or Arduino code first.");
        return false;
      }
      if (circuit && !circuit.hasBoard()) {
        say("Add a controller board to the breadboard before uploading.");
        return false;
      }
      const errors = codeMode.isCode() ? [] : [...pinSystem.validate(), ...components.conflicts(), ...sensors.conflicts(), ...logicIssues(ws)].filter((i) => i.level === "error");
      if (errors.length) {
        say(errors.map((i) => i.message).join("\n"));
        return false;
      }
      if (codeMode.isCode()) {
        const problems = codeMode.hardwareProblems();
        if (problems.length) {
          say(problems.join("\n") + "\nClick “Use this robot's pins” below the code editor.");
          return false;
        }
      }
      if (circuit) {
        const warnings = circuitWarnings();
        return !warnings.length || confirm(`The program and the wires do not agree:\n\n${warnings.slice(0, 6).join("\n")}\n\nUpload anyway?`);
      }
      if (project.arm && !builtId) {
        return confirm(`${project.powerWarning}${selectedBoard() === "esp32" ? "\n\n" + project.boardNote : ""}\n\nUpload to the board?`);
      }
      if (!builtId) return true;
      if (project.arm) {
        if (!project.hasBoard) {
          say("Add a board with Edit robot before uploading.");
          return false;
        }
        if (project.warnings.length) {
          return confirm(`Check your robot:\n\n${project.warnings.join("\n")}\n\n${project.powerWarning}\n\nUpload anyway?`);
        }
        return confirm(`${project.powerWarning}${selectedBoard() === "esp32" ? "\n\n" + project.boardNote : ""}\n\nUpload to the board?`);
      }
      if (!project.hasBoard) {
        say("Add a board with Edit robot before uploading.");
        return false;
      }
      return !project.warnings.length || confirm(`Check your robot:\n\n${project.warnings.join("\n")}\n\nUpload anyway?`);
    },
  );
  // Use a board that was chosen while the project was still opening.
  if ($("board").value !== boardInUse) changeBoard($("board").value);
  $("work").dataset.ready = "true";

  // Keep a small picture of a student's own robot for the My robots page.
  if (builtId && scene.scene) setTimeout(async () => {
    try {
      const { hasRobotPicture, pictureDirection, saveRobotPicture } = await import("./sim/pictures.js");
      if (hasRobotPicture(project.built) || runner.isRunning()) return;
      const { takePicture } = await import("./sim/view3d.js");
      const root = scene.scene.children.find((o) => o.userData.sensorRobot);
      if (root) saveRobotPicture(project.built, takePicture(root, pictureDirection(project.built)));
    } catch (e) { console.warn(e); }
  }, 1500);
}
