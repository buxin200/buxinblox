export async function fetchPorts() {
  const r = await (await fetch("ports")).json();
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
