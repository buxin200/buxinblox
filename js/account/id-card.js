const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function initials(name) {
  return String(name || "S").trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase() || "S";
}

function drawCard(card) {
  const canvas = document.createElement("canvas");
  canvas.width = 1012;
  canvas.height = 638;
  const g = canvas.getContext("2d");
  g.fillStyle = "#f4f7fc";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = "#0b3d91";
  g.fillRect(0, 0, canvas.width, 118);
  g.fillStyle = "#ffc41f";
  g.fillRect(0, 118, canvas.width, 10);
  g.fillStyle = "#ffffff";
  g.font = "700 42px Segoe UI, sans-serif";
  g.fillText("BuxinBlox", 42, 58);
  g.font = "600 22px Segoe UI, sans-serif";
  g.fillText("Student identity card", 42, 94);
  g.fillStyle = "#0b3d91";
  g.beginPath();
  g.arc(860, 59, 34, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#ffc41f";
  g.font = "800 28px Segoe UI, sans-serif";
  g.textAlign = "center";
  g.fillText("BB", 860, 69);
  g.textAlign = "left";

  g.fillStyle = "#ffffff";
  g.strokeStyle = "#d5e2f5";
  g.lineWidth = 3;
  roundRect(g, 42, 168, 220, 250, 22);
  g.fill();
  g.stroke();
  g.fillStyle = "#0b5fc4";
  g.beginPath();
  g.arc(152, 268, 62, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#ffffff";
  g.font = "800 48px Segoe UI, sans-serif";
  g.textAlign = "center";
  g.fillText(initials(card.name), 152, 284);
  g.textAlign = "left";

  g.fillStyle = "#14265c";
  g.font = "800 40px Segoe UI, sans-serif";
  g.fillText(card.name || "Student", 300, 220);
  g.fillStyle = "#4a5d85";
  g.font = "600 24px Segoe UI, sans-serif";
  g.fillText(card.schoolName || "School", 300, 262);

  label(g, "Student ID", card.studentCode || "", 300, 320);
  label(g, "School code", card.schoolCode || "", 300, 400);

  g.fillStyle = "#0b3d91";
  g.fillRect(0, 548, canvas.width, 90);
  g.fillStyle = "#ffffff";
  g.font = "600 22px Segoe UI, sans-serif";
  g.fillText("Keep this card for sign-in. Use the school code, name and student ID.", 42, 600);
  return canvas;
}

function label(g, title, value, x, y) {
  g.fillStyle = "#4a5d85";
  g.font = "700 18px Segoe UI, sans-serif";
  g.fillText(title, x, y);
  g.fillStyle = "#14265c";
  g.font = "800 34px Consolas, monospace";
  g.fillText(value, x, y + 40);
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function fileBase(card) {
  return `${(card.name || "student").replace(/[^\w]+/g, "-")}-id-card`;
}

export function downloadIdPng(card) {
  drawCard(card).toBlob((blob) => blob && download(blob, `${fileBase(card)}.png`), "image/png");
}

export function downloadIdPdf(card) {
  const canvas = drawCard(card);
  const jpeg = canvas.toDataURL("image/jpeg", 0.92);
  const binary = atob(jpeg.split(",")[1]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const pdf = jpegPdf(bytes, canvas.width, canvas.height);
  download(new Blob([pdf], { type: "application/pdf" }), `${fileBase(card)}.pdf`);
}

function jpegPdf(jpeg, width, height) {
  const pageW = 842;
  const pageH = 595;
  const drawW = 760;
  const drawH = Math.round(drawW * height / width);
  const x = Math.round((pageW - drawW) / 2);
  const y = Math.round((pageH - drawH) / 2);
  const encoder = new TextEncoder();
  const chunks = [];
  const offsets = [0];
  const add = (text) => chunks.push(typeof text === "string" ? encoder.encode(text) : text);
  const mark = () => offsets.push(chunks.reduce((n, part) => n + part.length, 0));
  add("%PDF-1.4\n");
  mark(); add("1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n");
  mark(); add("2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n");
  mark(); add(`3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Contents 4 0 R /Resources << /XObject << /Im0 5 0 R >> >> >> endobj\n`);
  const content = `q ${drawW} 0 0 ${drawH} ${x} ${y} cm /Im0 Do Q`;
  mark(); add(`4 0 obj << /Length ${content.length} >> stream\n${content}\nendstream endobj\n`);
  mark(); add(`5 0 obj << /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >> stream\n`);
  add(jpeg);
  add("\nendstream endobj\n");
  const xref = chunks.reduce((n, part) => n + part.length, 0);
  add(`xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map((n) => String(n).padStart(10, "0") + " 00000 n ").join("\n")}\n`);
  add(`trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  const out = new Uint8Array(chunks.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of chunks) { out.set(part, at); at += part.length; }
  return out;
}

export function idCardHtml(card) {
  return `<article class="id-card">
    <header><b>BuxinBlox</b><span>Student identity card</span></header>
    <div class="id-card-body">
      <div class="id-card-photo" aria-hidden="true">${esc(initials(card.name))}</div>
      <div>
        <h2>${esc(card.name || "Student")}</h2>
        <p>${esc(card.schoolName || "School")}</p>
        <p><small>Student ID</small><b>${esc(card.studentCode || "")}</b></p>
        <p><small>School code</small><b>${esc(card.schoolCode || "")}</b></p>
      </div>
    </div>
    <footer>Use the school code, name and student ID to sign in.</footer>
  </article>`;
}

export function bindIdCardButtons(root, card) {
  root.querySelector("[data-id-png]")?.addEventListener("click", () => downloadIdPng(card));
  root.querySelector("[data-id-pdf]")?.addEventListener("click", () => downloadIdPdf(card));
}
