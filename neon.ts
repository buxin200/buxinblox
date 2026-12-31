import { defineConfig } from "@neon/config/v1";

// Seeded by `neon config init --from-branch` from production.
// The AI Gateway is not readable from a branch (always available, credential-gated), so add
// `aiGateway: true` if the policy should declare it.
export default defineConfig({
  auth: true,
  dataApi: true,
  functions: {
    pay: {
      name: "pay",
      source: "./backend",
      runtime: "python314",
      entrypoint: "pay:app",
      env: {
        NEON_AUTH_URL: { value: process.env.NEON_AUTH_URL, required: true },
        TOKEN_SECRET: { value: process.env.TOKEN_SECRET, required: true },
        FRONTEND_URL: { value: process.env.FRONTEND_URL, required: true },
        FRONTEND_ORIGINS: { value: process.env.FRONTEND_ORIGINS, required: true },
        ENABLE_LIVE_PAYMENTS: { value: process.env.ENABLE_LIVE_PAYMENTS, required: false },
        PAYMENT_CURRENCY: { value: process.env.PAYMENT_CURRENCY, required: true },
        GMD_INDIVIDUAL: { value: process.env.GMD_INDIVIDUAL, required: true },
        GMD_SCHOOL_20: { value: process.env.GMD_SCHOOL_20, required: true },
        GMD_SCHOOL_100: { value: process.env.GMD_SCHOOL_100, required: true },
        GMD_SCHOOL_ULTIMATE: { value: process.env.GMD_SCHOOL_ULTIMATE, required: true },
        MODEM_PUBLIC_KEY: { value: process.env.MODEM_PUBLIC_KEY, required: true },
        MODEM_LIVE_SECRET: { value: process.env.MODEM_LIVE_SECRET, required: true },
        MODEM_TEST_SECRET: { value: process.env.MODEM_TEST_SECRET, required: true },
        MODEM_WEBHOOK_SECRET: { value: process.env.MODEM_WEBHOOK_SECRET, required: true },
        MODEM_TEST_WEBHOOK_SECRET: { value: process.env.MODEM_TEST_WEBHOOK_SECRET, required: true },
        PAYPAL_LIVE_CLIENT_ID: { value: process.env.PAYPAL_LIVE_CLIENT_ID, required: true },
        PAYPAL_LIVE_SECRET: { value: process.env.PAYPAL_LIVE_SECRET, required: true },
        PAYPAL_SANDBOX_CLIENT_ID: { value: process.env.PAYPAL_SANDBOX_CLIENT_ID, required: true },
        PAYPAL_SANDBOX_SECRET: { value: process.env.PAYPAL_SANDBOX_SECRET, required: true },
      },
    },
  },
});
