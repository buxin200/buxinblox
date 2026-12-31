import { $ } from "./dom.js";

export function setupTabs() {
  for (const [id, settings] of [["t1", 0], ["t2", 1]]) {
    $(id).onclick = () => {
      $("proj").hidden = !!settings;
      $("cust").hidden = !settings;
      $("t1").classList.toggle("blue", !settings);
      $("t2").classList.toggle("blue", !!settings);
    };
  }
}
