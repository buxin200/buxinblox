export async function fetchPorts() {
  const response = await fetch("ports");
  const type = response.headers.get("content-type") || "";
  if (!response.ok || !type.includes("application/json")) throw Error("The local helper is not running.");
  const r = await response.json();
  if (r.error) throw Error(r.error);
  return r.ports;
}

export async function postUpload({ code, board, port }) {
  const response = await fetch("upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, board, port }),
  });
  return response.json();
}
