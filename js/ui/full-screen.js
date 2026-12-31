// Shows the 3D view on the whole screen. The Run, Stop, Reset and speed buttons stay above it.
export function setupFullScreen(button, area, refit, signal) {
  const root = document.documentElement;
  const isFull = () => document.body.classList.contains("view-full");
  let watcher = null, timer = 0;

  // Fits the world to its new size, unless the student has already chosen a view.
  const settle = () => {
    watcher?.disconnect();
    clearTimeout(timer);
    watcher = new ResizeObserver(() => refit());
    watcher.observe(area);
    timer = setTimeout(() => watcher.disconnect(), 1500);
  };
  const show = (on) => {
    if (on === isFull()) return;
    settle();
    document.body.classList.toggle("view-full", on);
    button.textContent = on ? "✕ Exit full screen" : "⛶ Full screen";
    button.setAttribute("aria-pressed", String(on));
  };

  button.onclick = () => {
    if (isFull()) {
      show(false);
      if (document.fullscreenElement === root) document.exitFullscreen().catch(() => {});
      return;
    }
    show(true);
    // Where the browser has no full screen, the view fills the page instead.
    root.requestFullscreen?.().catch(() => {});
  };
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) show(false); }, { signal });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isFull() && !document.fullscreenElement && !document.querySelector("dialog[open]")) show(false);
  }, { signal });
}
