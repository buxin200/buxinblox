export function createWorkspace(container, toolbox) {
  const ws = Blockly.inject(container, {
    toolbox,
    renderer: "zelos",
    trashcan: true,
    media: "https://cdn.jsdelivr.net/npm/blockly@11.2.2/media/", // Icons for the bin and the zoom buttons.
    sounds: false,
    grid: { spacing: 28, length: 3, colour: "#cdd6e4", snap: true },
    zoom: { controls: true, wheel: true, startScale: innerWidth < 700 ? 0.65 : 0.85 },
    move: { scrollbars: true, drag: true },
  });
  new ResizeObserver(() => Blockly.svgResize(ws)).observe(container);
  // Blockly reports loaded blocks a moment later, so remember that a load is still being reported.
  let loading = 0;

  return {
    ws,
    isLoading: () => loading > 0,
    loadReported() { loading = Math.max(0, loading - 1); },
    load(data) {
      loading++;
      ws.clear();
      try {
        Blockly.serialization.workspaces.load(data, ws);
      } catch (e) {
        loading--; // A failed load is never reported as finished.
        throw e;
      }
    },
    save: () => Blockly.serialization.workspaces.save(ws),
  };
}
