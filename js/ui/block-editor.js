import { $, onPhone } from "./dom.js";
import { say } from "./toast.js";

const PREF = "bb2-code-panel";

export function setupBlockEditor({ ws, getCode, getToolbox }) {
  const editor = document.querySelector(".editor");
  const toolbar = document.createElement("div");
  toolbar.className = "block-tools";
  toolbar.innerHTML = `
    <div class="block-search">
      <input id="block-search" type="search" placeholder="Search blocks" aria-label="Search blocks" autocomplete="off">
      <div id="block-results" class="block-results" hidden></div>
    </div>
    <button id="block-undo" class="sm" title="Undo (Ctrl+Z)">↶ Undo</button>
    <button id="block-redo" class="sm" title="Redo (Ctrl+Y)">↷ Redo</button>
    <button id="block-duplicate" class="sm" title="Duplicate the selected block">Duplicate</button>
    <button id="block-delete" class="sm" title="Delete the selected block">Delete</button>
  `;
  editor.insertBefore(toolbar, $("bk"));

  const body = document.createElement("div");
  body.className = "editor-body";
  editor.insertBefore(body, $("bk"));
  body.append($("bk"));

  const panel = document.createElement("aside");
  panel.id = "code-panel";
  panel.className = "code-panel";
  panel.setAttribute("aria-label", "Arduino code");
  panel.innerHTML = `
    <div class="code-panel-head">
      <b>Arduino code</b>
      <button id="code-edit" class="sm" hidden>Edit and run</button>
      <button id="code-copy" class="sm">Copy</button>
      <button id="code-download" class="sm">Download</button>
      <button id="code-hide" class="sm" aria-label="Hide Arduino code">Hide</button>
    </div>
    <pre id="live-code" tabindex="0"></pre>
  `;
  body.append(panel);

  const issues = document.createElement("div");
  issues.id = "block-issues";
  issues.className = "block-issues";
  issues.setAttribute("role", "status");
  issues.hidden = true;
  editor.append(issues);

  let selected = null;
  let lastText = null;
  let lastMap = new Map();

  const selectBlock = (block) => {
    if (!block) return;
    if (Blockly.common?.setSelected) Blockly.common.setSelected(block);
    else if (typeof block.select === "function") block.select();
    selected = block.id;
    highlight();
  };

  function highlight() {
    const code = $("live-code");
    const ranges = selected ? lastMap.get(selected) || [] : [];
    let first = null;
    [...code.children].forEach((line, i) => {
      const on = ranges.some((r) => i >= r.start && i <= r.end);
      line.classList.toggle("selected", on);
      if (on && !first) first = line;
    });
    if (first && !panel.hidden) {
      const top = first.offsetTop;
      const bottom = top + first.offsetHeight;
      if (top < code.scrollTop || bottom > code.scrollTop + code.clientHeight) {
        code.scrollTop = Math.max(0, top - code.clientHeight / 3);
      }
    }
  }

  function refresh(issueList) {
    let code;
    try {
      code = getCode();
    } catch (e) {
      console.error(e);
      code = { text: "// The code could not be created. Check your blocks.", map: new Map() };
    }
    lastMap = code.map || new Map();
    if (code.text !== lastText) {
      lastText = code.text;
      const pre = $("live-code");
      const scroll = pre.scrollTop;
      pre.replaceChildren(...code.text.split("\n").map((text) => {
        const line = document.createElement("span");
        line.className = "code-line";
        line.textContent = text || " ";
        return line;
      }));
      pre.scrollTop = scroll;
    }
    highlight();

    if (issueList) {
      const unique = [];
      for (const i of issueList) {
        if (!unique.some((u) => u.message === i.message)) unique.push(i);
      }
      issues.hidden = !unique.length;
      issues.replaceChildren(...unique.map((i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = i.level === "warning" ? "warning" : "error";
        b.textContent = (i.level === "warning" ? "⚠ " : "! ") + i.message;
        b.onclick = () => {
          selectBlock(i.block);
          if (i.block && ws.centerOnBlock) ws.centerOnBlock(i.block.id);
        };
        return b;
      }));
    }
    $("block-undo").disabled = !ws.getUndoStack().length;
    $("block-redo").disabled = !ws.getRedoStack().length;
  }

  function setVisible(visible, remember = true) {
    panel.hidden = !visible;
    editor.classList.toggle("with-code", visible);
    $("see").textContent = visible ? "Hide code" : "View code";
    $("see").setAttribute("aria-expanded", String(visible));
    if (remember) {
      try { localStorage.setItem(PREF, visible ? "1" : "0"); } catch (e) {}
    }
    requestAnimationFrame(() => {
      Blockly.svgResize(ws);
      highlight();
    });
  }

  let initial = !matchMedia("(max-width: 1199px)").matches;
  try {
    const saved = localStorage.getItem(PREF);
    if (saved !== null) initial = saved === "1";
  } catch (e) {}
  setVisible(initial, false);

  $("see").onclick = () => {
    const visible = panel.hidden;
    setVisible(visible);
    if (visible && onPhone()) {
      document.querySelector('[data-mobile-tab="blocks"]')?.click();
    }
  };
  $("code-hide").onclick = () => setVisible(false);
  $("code-copy").onclick = () => {
    navigator.clipboard.writeText(getCode().text).then(
      () => say("Code copied."),
      () => say("Could not copy the code."),
    );
  };
  $("code-download").onclick = () => {
    const url = URL.createObjectURL(new Blob([getCode().text]));
    const a = document.createElement("a");
    a.href = url;
    a.download = "buxinblox.ino";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const current = () => {
    const selectedBlock = Blockly.common?.getSelected?.() || Blockly.getSelected?.();
    return selectedBlock || (selected && ws.getBlockById(selected));
  };

  $("block-undo").onclick = () => ws.undo(false);
  $("block-redo").onclick = () => ws.undo(true);
  $("block-duplicate").onclick = () => {
    const b = current();
    if (!b) return say("Select a block to duplicate.");
    if (b.type === "start") return say("A program has one start block.");
    const state = Blockly.serialization.blocks.save(b, { saveIds: false });
    delete state.next;
    Blockly.Events.setGroup(true);
    let copy;
    try {
      copy = Blockly.serialization.blocks.append(state, ws);
      const pos = b.getRelativeToSurfaceXY();
      const target = copy.getRelativeToSurfaceXY();
      copy.moveBy(pos.x - target.x + 30, pos.y - target.y + 60);
    } finally {
      Blockly.Events.setGroup(false);
    }
    selectBlock(copy);
  };
  $("block-delete").onclick = () => {
    const b = current();
    if (!b) return say("Select a block to delete.");
    if (!b.isDeletable()) return;
    Blockly.Events.setGroup(true);
    try {
      b.dispose(true);
    } finally {
      Blockly.Events.setGroup(false);
    }
    selected = null;
  };

  // Search only the blocks available in this robot's toolbox.
  const search = $("block-search");
  const results = $("block-results");

  function describe(item) {
    let b = null;
    try {
      const state = { type: item.type };
      if (item.fields) state.fields = item.fields;
      if (item.extraState) state.extraState = item.extraState;
      if (item.inputs) state.inputs = item.inputs;
      Blockly.Events.disable();
      try {
        b = Blockly.serialization.blocks.append(state, ws);
      } finally {
        Blockly.Events.enable();
      }
      return { text: b.toString(120), tooltip: b.tooltip || "" };
    } catch (e) {
      return { text: item.type.replace(/_/g, " "), tooltip: "" };
    } finally {
      if (b) {
        Blockly.Events.disable();
        try { b.dispose(false); } finally { Blockly.Events.enable(); }
      }
    }
  }

  let cache = null;
  function runSearch() {
    const q = search.value.trim().toLowerCase();
    if (!q) {
      results.hidden = true;
      results.replaceChildren();
      return;
    }
    if (!cache) {
      cache = [];
      for (const c of getToolbox().contents) {
        for (const item of c.contents || []) {
          if (item.kind === "block") cache.push({ item, category: c.name, ...describe(item) });
        }
        if (c.custom) {
          const callback = ws.getToolboxCategoryCallback?.(c.custom);
          for (const item of callback ? callback(ws) : []) {
            if (item.kind === "block") cache.push({ item, category: c.name, ...describe(item) });
          }
        }
      }
    }
    const words = q.split(/\s+/);
    const found = cache.filter((x) => {
      const text = `${x.text} ${x.category} ${x.tooltip}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
    results.replaceChildren(...found.slice(0, 30).map((x) => {
      const b = document.createElement("button");
      b.type = "button";
      const name = document.createElement("span");
      name.textContent = x.text;
      const cat = document.createElement("small");
      cat.textContent = x.category;
      b.append(name, cat);
      b.onclick = () => {
        Blockly.Events.setGroup(true);
        try { addFromSearch(); }
        finally { Blockly.Events.setGroup(false); }
      };
      const addFromSearch = () => {
        const state = { type: x.item.type };
        for (const key of ["fields", "extraState", "inputs"]) {
          if (x.item[key]) state[key] = JSON.parse(JSON.stringify(x.item[key]));
        }
        const block = Blockly.serialization.blocks.append(state, ws);
        const start = ws.getBlocksByType("start")[0];
        if (start && block.type === "bb_set_pins") {
          let previous = start;
          while (previous.getNextBlock()?.type === "bb_set_pins") previous = previous.getNextBlock();
          const next = previous.getNextBlock();
          if (next) previous.nextConnection.disconnect();
          previous.nextConnection.connect(block.previousConnection);
          if (next) block.nextConnection.connect(next.previousConnection);
        } else if (start && block.previousConnection) {
          let end = start;
          while (true) {
            if (end.getNextBlock()) end = end.getNextBlock();
            else if (end.type === "forever") {
              const inner = end.getInputTargetBlock("DO");
              if (inner) end = inner;
              else {
                end.getInput("DO").connection.connect(block.previousConnection);
                break;
              }
            } else break;
          }
          if (end.nextConnection && end.nextConnection.isConnected() === false) {
            end.nextConnection.connect(block.previousConnection);
          }
        }
        if (!block.getParent()) {
          const metrics = ws.getMetrics();
          block.moveTo(new Blockly.utils.Coordinate(
            (metrics.viewLeft || 0) + 80,
            (metrics.viewTop || 0) + 80,
          ));
        }
        selectBlock(block);
        search.value = "";
        results.hidden = true;
      };
      return b;
    }));
    if (!found.length) {
      const p = document.createElement("p");
      p.textContent = "No blocks found.";
      results.append(p);
    }
    results.hidden = false;
  }
  search.addEventListener("input", runSearch);
  search.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { search.value = ""; results.hidden = true; }
    if (e.key === "Enter") results.querySelector("button")?.click();
  });
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest(".block-search")) results.hidden = true;
  });

  ws.addChangeListener((e) => {
    if (String(e.type).startsWith("var_")) {
      cache = null;
    }
    if (e.type === Blockly.Events.SELECTED || e.type === "selected") {
      selected = e.newElementId || e.blockId || null;
      if (e.type === Blockly.Events.SELECTED && "newElementId" in e) selected = e.newElementId;
      highlight();
    }
  });

  return {
    refresh,
    invalidateSearch() { cache = null; if (search.value) runSearch(); },
    highlightRunning(block) {
      if (!block) return;
      selected = block.id;
      highlight();
    },
  };
}
