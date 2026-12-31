import { API_BASE, neonReady } from "./config.js";
import { neonClient, neonJwt, rpc, waitForSignIn } from "./neon.js";

const KEY = "bb-session";
const GUEST = "bb-guest";

function read() {
  try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; }
}
function write(value) {
  if (value) localStorage.setItem(KEY, JSON.stringify(value));
  else localStorage.removeItem(KEY);
}

export function session() { return read(); }
export function choice() { return localStorage.getItem("bb-choice") || ""; }
export function setChoice(value) { localStorage.setItem("bb-choice", value); }

export function saveSession(data) {
  write({ account: data.account, studentToken: data.studentToken || read()?.studentToken || null });
}
export function clearSession() { write(null); }

export function guestId() {
  let id = localStorage.getItem(GUEST);
  if (!id) {
    id = crypto.randomUUID().replace(/-/g, "");
    localStorage.setItem(GUEST, id);
  }
  return id;
}

export function pingRender() {
  fetch(API_BASE + "/health", { method: "GET", mode: "cors" }).catch(() => {});
}

export async function api(path, { method = "GET", body, token = true } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) {
    const jwt = neonReady() ? await neonJwt() : "";
    if (jwt) headers.Authorization = "Bearer " + jwt;
  }
  let res;
  try {
    res = await fetch(API_BASE + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error("The payment server could not be reached.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || "Something went wrong."), { status: res.status, data });
  return data;
}

export async function refreshAccount() {
  const saved = read();
  try {
    if (saved?.studentToken && neonReady()) {
      const account = await rpc("student_account", { token: saved.studentToken });
      if (!account) { write(null); return null; }
      write({ ...saved, account });
      return account;
    }
    if (!neonReady()) return saved?.account || null;
    const client = await neonClient();
    const current = await client.auth.getSession();
    if (!current?.data?.session) {
      if (saved?.account && !saved.studentToken) write(null);
      return saved?.studentToken ? saved.account : null;
    }
    let account = await rpc("account_state");
    if (!account) return saved?.account || null;
    write({ account });
    return account;
  } catch {
    return saved?.account || null;
  }
}

export function paid() {
  const account = read()?.account;
  return !!(account && account.paid);
}

export async function signInEmail(email, password, { requireAccount = true } = {}) {
  const client = await neonClient();
  const result = await client.auth.signIn.email({ email, password });
  if (result?.error) throw new Error(result.error.message || "Those details did not match.");
  await waitForSignIn();
  const account = await rpc("account_state");
  if (!account && requireAccount) throw new Error("This sign-in is not linked to a BuxinBlox account yet.");
  if (account) saveSession({ account });
  return account;
}

export async function neonPasswordSignUp(email, password, name) {
  const client = await neonClient();
  const result = await client.auth.signUp.email({ email, password, name: name || email });
  if (result?.error) throw new Error(result.error.message || "The account could not be created.");
  await waitForSignIn();
}

export async function signUpIndividual(email, password, name, country) {
  const client = await neonClient();
  const result = await client.auth.signUp.email({ email, password, name: name || email });
  if (result?.error) throw new Error(result.error.message || "The account could not be created.");
  await waitForSignIn();
  const account = await rpc("register_individual", { display_name: name, country });
  saveSession({ account });
  return account;
}

export async function signUpSchool(fields) {
  const client = await neonClient();
  const result = await client.auth.signUp.email({ email: fields.email, password: fields.password, name: fields.name });
  if (result?.error) throw new Error(result.error.message || "The school could not be registered.");
  await waitForSignIn();
  const account = await rpc("register_school", {
    school_name: fields.name, address: fields.address, phone: fields.phone, country: fields.country,
  });
  saveSession({ account });
  return account;
}

export async function signInStudent(schoolCode, name, studentId) {
  const data = await rpc("student_sign_in", { school_code: schoolCode, student_name: name, student_id: studentId });
  saveSession({ account: data.account, studentToken: data.token });
  return data.account;
}

export async function claimAccount(code) {
  const account = await rpc("claim_migrated", { claim_code: code });
  saveSession({ account });
  return account;
}

export async function sendReset(email) {
  const { NEON_AUTH_URL } = await import("./config.js");
  const base = NEON_AUTH_URL.replace(/\/?$/, "/");
  const res = await fetch(base + "request-password-reset", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, redirectTo: location.href.split("?")[0] + "?page=reset" }),
  });
  if (!res.ok) {
    const again = await fetch(base + "forget-password", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, redirectTo: location.href.split("?")[0] + "?page=reset" }),
    });
    if (!again.ok) throw new Error("The reset email could not be sent. Neon password reset may need the Auth reset page.");
  }
}

export async function finishReset(token, password) {
  const { NEON_AUTH_URL } = await import("./config.js");
  const base = NEON_AUTH_URL.replace(/\/?$/, "/");
  const res = await fetch(base + "reset-password", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, newPassword: password }),
  });
  if (!res.ok) throw new Error("That reset link did not work. Ask for a new one.");
}

export async function signOutRemote() {
  const saved = read();
  try {
    if (saved?.studentToken) await rpc("student_sign_out", { token: saved.studentToken });
    else if (neonReady()) {
      const client = await neonClient();
      await client.auth.signOut();
    }
  } catch {}
  clearSession();
}

export async function beat() {
  if (!neonReady()) return;
  const saved = read();
  try {
    await rpc("heartbeat", { guest_id: saved ? null : guestId(), student_token: saved?.studentToken || null });
  } catch {}
}

export async function pullProgress() {
  if (!neonReady() || !read()) return;
  try {
    const rows = await rpc("load_progress", { student_token: read()?.studentToken || null });
    for (const row of rows || []) {
      if (row.item_key && localStorage.getItem(row.item_key) == null) localStorage.setItem(row.item_key, row.body);
    }
  } catch {}
}

export async function pushProgress() {
  if (!neonReady() || !read()) return;
  const token = read()?.studentToken || null;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith("bb2")) continue;
    try { await rpc("save_progress", { item_key: key, body: localStorage.getItem(key) || "", student_token: token }); } catch {}
  }
}
