// Public addresses only. DATABASE_URL and payment secrets stay on Render.
// Paste the Neon Auth URL and Data API URL from the Neon Console. They are not secrets.
export const NEON_AUTH_URL = "";
export const NEON_DATA_API_URL = "";

const local = ["localhost", "127.0.0.1"].includes(location.hostname);
export const API_BASE = local ? "http://127.0.0.1:8020" : "https://buxinblox-api.onrender.com";

export function neonReady() {
  return Boolean(NEON_AUTH_URL && NEON_DATA_API_URL);
}
