import { $ } from "./dom.js";

export function setupCodeDialog(getCode) {
  $("see").onclick = () => {
    $("src").textContent = getCode().text;
    $("copy").textContent = "Copy code";
    $("dlg").showModal();
  };
  $("close").onclick = () => $("dlg").close();
  $("copy").onclick = () =>
    navigator.clipboard.writeText($("src").textContent).then(() => ($("copy").textContent = "Copied"));
  $("dl").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([$("src").textContent]));
    a.download = "buxinblox.ino";
    a.click();
  };
}
