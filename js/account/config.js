// Public addresses only. DATABASE_URL and payment secrets stay on the Neon Function.
// These URLs are not secrets.
export const NEON_AUTH_URL = "https://ep-curly-glade-bod0d7hf.neonauth.c-11.us-east-2.aws.neon.tech/neondb/auth";
export const NEON_DATA_API_URL = "https://ep-curly-glade-bod0d7hf.apirest.c-11.us-east-2.aws.neon.tech/neondb/rest/v1";

export const API_BASE = "https://br-lively-hat-bo3p71vj-pay.compute.c-11.us-east-2.aws.neon.tech";

export function neonReady() {
  return Boolean(NEON_AUTH_URL && NEON_DATA_API_URL);
}
