import { $ } from "./dom.js";

export function setupSettings(pins, options = []) {
  const inputs = {};
  const rows = pins.map((p) => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.id = p.name;
    input.type = "number";
    input.value = p.default;
    label.append(p.label + " ", input);
    inputs[p.name] = input;
    return label;
  });
  const toggles = {};
  for (const o of options) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.id = o.name;
    input.type = "checkbox";
    input.checked = !!o.default;
    label.append(o.label + " ", input);
    toggles[o.name] = input;
    rows.push(label);
  }
  $("cust").prepend(...rows);
  const other = new Map(); // Pins that have no setting on this page, such as breadboard parts.

  return {
    panel: $("cust"),
    pin: (name) => !inputs[name] ? other.get(name) ?? -1 : inputs[name].value === "" ? -1 : +inputs[name].value,
    setPin(name, value) {
      if (inputs[name]) inputs[name].value = value === null || value === undefined ? "" : String(value);
      else other.set(name, value);
    },
    hidePins() {
      for (const input of Object.values(inputs)) input.closest("label").hidden = true;
    },
    option: (name) => !!toggles[name]?.checked,
    testInput: () => $("btn").checked,
    applyBoardDefaults(esp32) {
      for (const p of pins) inputs[p.name].value = esp32 ? p.esp32 : p.default;
    },
  };
}
