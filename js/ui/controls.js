import { $ } from "./dom.js";
import { say } from "./toast.js";

export const speed = () => $("speed").value;

export function showRunState({ running, paused, stepping }) {
  $("run").textContent = "▶ Run";
  $("run").disabled = running;
  $("pause").disabled = !running;
  $("stop").disabled = !running;
  $("pause").textContent = paused || stepping ? "▶ Resume" : "⏸ Pause";
}

export function setupControls({ workspace, interpreter, onExample, onResetView, onEdit, onReset, beforeRun, ignoreBlockChanges, startName = "when Arduino starts" }) {
  const { ws } = workspace;
  const run = () => {
    if (interpreter.isRunning()) return;
    if (beforeRun && !beforeRun()) return;
    if (!interpreter.toggle()) say(`Add a “${startName}” block first.`);
  };

  $("run").onclick = run;
  $("step").onclick = () => {
    if (!interpreter.isRunning() && beforeRun && !beforeRun()) return;
    if (!interpreter.step()) say(`Add a “${startName}” block first.`);
  };
  $("pause").onclick = interpreter.togglePause;
  $("stop").onclick = () => interpreter.stop();
  $("pick").onclick = onExample;
  $("cam").onclick = onResetView;
  $("reset").hidden = false;
  $("reset").onclick = () => {
    interpreter.stop();
    onReset?.();
  };

  ws.addChangeListener((e) => {
    // Loading blocks is not an edit, so a program that has just started keeps running.
    const loading = workspace.isLoading();
    if (e.type === "finished_loading") workspace.loadReported();
    if (ignoreBlockChanges?.()) {
      if (!e.isUiEvent) onEdit();
      return;
    }
    if (e.type == "click" && e.blockId && ws.getBlockById(e.blockId)?.type == "start") {
      if (interpreter.isRunning()) interpreter.stop();
      else run();
    }
    if (!e.isUiEvent) {
      if (!loading && interpreter.isRunning()) interpreter.stop();
      onEdit();
    }
  });

  document.querySelectorAll("[data-msg]").forEach((b) => (b.onclick = () => say(b.dataset.msg)));
}
