import { numberShadow as n } from "../blocks/program.js";

export function setupVariables(ws) {
  const dialog = document.createElement("dialog");
  dialog.className = "flow-dialog variable-dialog";
  dialog.id = "variable-dialog";
  document.body.append(dialog);
  let listMode = false;

  const kind = () => listMode ? "List" : "";
  const noun = () => listMode ? "list" : "variable";
  const current = () => ws.getVariablesOfType(kind());

  function refreshFlyout() {
    ws.getToolbox()?.refreshSelection();
  }

  function checkName(value, except = null) {
    const name = value.trim().replace(/\s+/g, " ").slice(0, 30);
    if (!name) return { error: `Type a name for the ${noun()}.` };
    const exists = ws.getAllVariables().find((v) => v !== except && v.name.toLowerCase() === name.toLowerCase());
    if (exists) return { error: `“${exists.name}” already exists. Choose another name.` };
    return { name };
  }

  function render(message = "") {
    dialog.replaceChildren();
    const title = document.createElement("h2");
    title.textContent = listMode ? "Lists" : "Variables";
    const help = document.createElement("p");
    help.textContent = listMode
      ? "A list stores several numbers. Each list holds up to 20 numbers."
      : "A variable remembers a value, such as a score or a count.";
    dialog.append(title, help);

    const error = document.createElement("p");
    error.className = "variable-error";
    error.setAttribute("role", "alert");
    error.textContent = message;

    const form = document.createElement("form");
    form.className = "variable-row";
    const input = document.createElement("input");
    input.id = "variable-new-name";
    input.maxLength = 30;
    input.placeholder = listMode ? "For example: readings" : "For example: score";
    input.setAttribute("aria-label", `New ${noun()} name`);
    const create = document.createElement("button");
    create.type = "submit";
    create.className = "flow-small";
    create.id = "variable-create";
    create.textContent = `Create ${noun()}`;
    form.append(input, create);
    form.onsubmit = (e) => {
      e.preventDefault();
      const result = checkName(input.value);
      if (result.error) { error.textContent = result.error; return; }
      ws.createVariable(result.name, kind());
      refreshFlyout();
      render();
      dialog.querySelector("#variable-new-name")?.focus();
    };
    dialog.append(form, error);

    const list = document.createElement("div");
    list.className = "variable-list";
    for (const v of current()) {
      const row = document.createElement("div");
      row.className = "variable-row";
      row.dataset.variable = v.name;
      const field = document.createElement("input");
      field.value = v.name;
      field.maxLength = 30;
      field.setAttribute("aria-label", `Name of ${v.name}`);
      const rename = document.createElement("button");
      rename.type = "button";
      rename.className = "flow-small variable-rename";
      rename.textContent = "Rename";
      rename.onclick = () => {
        const result = checkName(field.value, v);
        if (result.error) { error.textContent = result.error; return; }
        ws.renameVariableById(v.getId(), result.name);
        refreshFlyout();
        render();
      };
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "flow-small danger variable-delete";
      remove.textContent = "Delete";
      remove.onclick = () => {
        const uses = ws.getVariableUsesById(v.getId());
        if (uses.length && !confirm(`Delete “${v.name}” and the ${uses.length} block(s) that use it?`)) return;
        Blockly.Events.setGroup(true);
        try {
          for (const b of uses) if (!b.isDisposed?.()) b.dispose(true);
          ws.getVariableMap().deleteVariable(v);
        } finally {
          Blockly.Events.setGroup(false);
        }
        refreshFlyout();
        render();
      };
      row.append(field, rename, remove);
      list.append(row);
    }
    if (!current().length) {
      const empty = document.createElement("p");
      empty.textContent = `Create your first ${noun()} above.`;
      list.append(empty);
    }
    dialog.append(list);

    const close = document.createElement("button");
    close.type = "button";
    close.className = "flow-btn primary";
    close.id = "variable-done";
    close.textContent = "Done";
    close.onclick = () => dialog.close();
    dialog.append(close);
  }

  function open(isList) {
    listMode = isList;
    render();
    if (!dialog.open) dialog.showModal();
    dialog.querySelector("#variable-new-name")?.focus();
  }

  ws.registerButtonCallback("BB_MANAGE_VARIABLES", () => open(false));
  ws.registerButtonCallback("BB_MANAGE_LISTS", () => open(true));

  function contents(isList) {
    const result = [{
      kind: "button",
      text: isList ? "Create, rename or delete lists" : "Create, rename or delete variables",
      callbackKey: isList ? "BB_MANAGE_LISTS" : "BB_MANAGE_VARIABLES",
    }];
    const vars = ws.getVariablesOfType(isList ? "List" : "");
    for (const v of vars) {
      const id = { id: v.getId() };
      result.push({ kind: "label", text: v.name });
      if (isList) {
        result.push(
          { kind: "block", type: "bb_list_add", fields: { LIST: id }, inputs: { VALUE: n(1) } },
          { kind: "block", type: "bb_list_set", fields: { LIST: id }, inputs: { INDEX: n(1), VALUE: n(1) } },
          { kind: "block", type: "bb_list_get", fields: { LIST: id }, inputs: { INDEX: n(1) } },
          { kind: "block", type: "bb_list_length", fields: { LIST: id } },
          { kind: "block", type: "bb_list_remove", fields: { LIST: id }, inputs: { INDEX: n(1) } },
          { kind: "block", type: "bb_list_clear", fields: { LIST: id } },
        );
      } else {
        result.push(
          { kind: "block", type: "variables_set", fields: { VAR: id }, inputs: { VALUE: n(0) } },
          { kind: "block", type: "math_change", fields: { VAR: id }, inputs: { DELTA: n(1) } },
          { kind: "block", type: "variables_get", fields: { VAR: id } },
        );
      }
    }
    return result;
  }

  ws.registerToolboxCategoryCallback("BB_VARIABLES", () => contents(false));
  ws.registerToolboxCategoryCallback("BB_LISTS", () => contents(true));
  return { open };
}
