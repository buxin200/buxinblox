import { $ } from "./dom.js";
import { say } from "./toast.js";
import { uploader } from "../hardware/uploader.js";
import { pinWarning } from "../hardware/boards.js";

export const selectedBoard = () => $("board").value;
let helperAvailable = true;
let uploading = false;

function status(ok) {
  $("con").textContent = ok ? "● Connected" : "● Not connected";
  $("con").style.background = ok ? "#16a34a" : "#8a94a8";
}

function updateUpload() {
  $("up").disabled = uploading || !helperAvailable;
  $("up").title = helperAvailable ? "" : "Start the local helper to upload. You can still download the code from View code.";
}

async function refreshPorts(showError = true) {
  status(0);
  try {
    const ports = await uploader.listPorts();
    helperAvailable = true;
    $("port").replaceChildren(...ports.map((p) => new Option("🔌 " + p.address, p.address)));
    if (!ports.length) $("port").add(new Option("No port", ""));
    status(ports.length);
  } catch (e) {
    helperAvailable = false;
    $("port").replaceChildren(new Option("No helper", ""));
    if (showError) say("Cannot list ports. Start the local helper, then refresh ports.");
  }
  updateUpload();
}

export function setupUploadPanel(getCode, onBoardChange, beforeUpload = null) {
  $("board").onchange = () => onBoardChange(selectedBoard());
  $("ref").onclick = () => refreshPorts(true);
  $("up").onclick = async () => {
    const c = getCode();
    if (!c.start) return say("Add a “when Arduino starts” block first.");
    if (!$("port").value) return say("Select a port first.");
    const warning = pinWarning(selectedBoard(), c.used);
    if (warning) return say(warning);
    if (beforeUpload && !beforeUpload()) return;
    uploading = true;
    updateUpload();
    say("Compiling and uploading, please wait...");
    try {
      const r = await uploader.upload(c.text, selectedBoard(), $("port").value);
      say((r.ok ? "Uploaded.\n" : "Upload failed.\n") + r.log);
    } catch (e) {
      say("Upload failed. Check that server.py is running.");
    }
    uploading = false;
    updateUpload();
  };
  // Looking for boards starts another program, so let the page finish opening first.
  status(0);
  $("port").replaceChildren(new Option("Looking for boards…", ""));
  let asked = false;
  $("ref").addEventListener("click", () => { asked = true; });
  setTimeout(() => { if (!asked) refreshPorts(false); }, 2500);
}
