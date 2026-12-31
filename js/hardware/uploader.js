import { fetchPorts, postUpload } from "./local-helper.js";

// The only way the rest of the app talks to a board.
export const uploader = {
  // Resolves to [{ address, label }]; rejects if ports cannot be listed.
  listPorts: () => fetchPorts(),

  // Resolves to { ok, log }; rejects if the upload service cannot be reached.
  upload: (code, board, port) => postUpload({ code, board, port }),
};
