import { NEON_AUTH_URL, NEON_DATA_API_URL, neonReady } from "./config.js";

let clientPromise = null;

export function neonClient() {
  if (!neonReady()) return Promise.reject(new Error("Neon is not configured yet."));
  if (!clientPromise) {
    clientPromise = import("https://esm.sh/@neon/neon-js@0.10.3").then(({ createClient }) => createClient({
      auth: { url: NEON_AUTH_URL, allowAnonymous: true },
      dataApi: { url: NEON_DATA_API_URL },
    }));
  }
  return clientPromise;
}

export async function rpc(name, args = {}) {
  const client = await neonClient();
  const { data, error } = await client.rpc(name, args);
  if (error) throw new Error(error.message || "The account service could not finish that request.");
  return data;
}

export async function neonJwt() {
  const client = await neonClient();
  const session = await client.auth.getSession();
  return session?.data?.session?.token || session?.data?.session?.access_token || "";
}
