import { defineConfig } from "@neon/config/v1";
import { bundleApi } from "./neon/bundle-api.mjs";

// Final stack: Frontend on Netlify (ainoema.netlify.app) · Backend on Neon
// (this function) · Database on Supabase Postgres (DATABASE_URL is a Function
// secret — Supabase dashboard → Connect → Transaction pooler).
//
// Neon Auth and Neon Realtime are intentionally NOT enabled: identity lives in
// Noema's own tables on Supabase, and Realtime requires Neon Postgres.
export default defineConfig({
  // The AI Gateway is OpenAI-compatible and injected into the function as
  // NEON_AI_GATEWAY_BASE_URL + NEON_AI_GATEWAY_TOKEN (src/lib/noema/ai.ts
  // picks it up when OPENAI_* is unset). Needs prepaid credits on the org —
  // https://console.neon.tech billing — until then the app runs its demo AI.
  aiGateway: true,
  functions: {
    api: {
      name: "Noema AI API",
      source: "src/server/neon-function.ts",
      // Bundles the API + stages the linux-arm64 Prisma query engine next to
      // index.mjs (PRISMA_QUERY_ENGINE_LIBRARY points at it at runtime).
      bundler: bundleApi,
      dev: { port: 8787 },
      env: {
        // Supabase Postgres (Transaction pooler, port 6543):
        // postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1
        DATABASE_URL: { value: process.env.DATABASE_URL, required: true },
        // The origin allowed to call the API (the Netlify frontend).
        ALLOWED_ORIGIN: {
          value:
            process.env.ALLOWED_ORIGIN ?? "https://ainoema.netlify.app",
          required: false,
        },
        NODE_ENV: { value: "production", required: false },
        // --- Optional secrets (unset = graceful degradation) ---
        // Supabase service role key — enables Supabase Storage for knowledge
        // file uploads (bucket: noema-uploads). Without it uploads fall back
        // to the function's local disk (ephemeral on serverless).
        SUPABASE_SERVICE_ROLE_KEY: {
          value: process.env.SUPABASE_SERVICE_ROLE_KEY,
          required: false,
        },
        // Any OpenAI-compatible provider overrides the Neon AI Gateway.
        OPENAI_API_KEY: { value: process.env.OPENAI_API_KEY, required: false },
        OPENAI_BASE_URL: { value: process.env.OPENAI_BASE_URL, required: false },
        OPENAI_MODEL: { value: process.env.OPENAI_MODEL, required: false },
        // Transactional email (password reset + team invites) — Gmail SMTP:
        // SMTP_USER + SMTP_PASSWORD (app password). Without it, password
        // reset answers 503 with a clear message.
        SMTP_HOST: { value: process.env.SMTP_HOST, required: false },
        SMTP_PORT: { value: process.env.SMTP_PORT, required: false },
        SMTP_USER: { value: process.env.SMTP_USER, required: false },
        SMTP_PASSWORD: { value: process.env.SMTP_PASSWORD, required: false },
        EMAIL_FROM: { value: process.env.EMAIL_FROM, required: false },
        // Loops (loops.so) can take over per email kind instead of SMTP.
        LOOPS_API_KEY: { value: process.env.LOOPS_API_KEY, required: false },
        LOOPS_API_BASE: { value: process.env.LOOPS_API_BASE, required: false },
        LOOPS_TEMPLATE_OTP: { value: process.env.LOOPS_TEMPLATE_OTP, required: false },
        LOOPS_TEMPLATE_RESET: { value: process.env.LOOPS_TEMPLATE_RESET, required: false },
        LOOPS_TEMPLATE_INVITE: { value: process.env.LOOPS_TEMPLATE_INVITE, required: false },
      },
    },
  },
  // Branch policy: per-branch tuning
  branch: (branch) => {
    if (branch.isDefault) {
      // Default branch: no overrides, uses project defaults
      return {};
    }
    if (!branch.exists) {
      // New non-default branches: auto-expire
      // Run `neon checkout <name>` to create a new branch with these settings
      return { ttl: "7d" };
    }
    // Existing branch: no changes
    return {};
  },
});
