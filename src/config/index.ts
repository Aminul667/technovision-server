import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.join(process.cwd(), ".env") });

export default {
  env: process.env.NODE_ENV,
  port: process.env.PORT,
  better_auth_secret: process.env.BETTER_AUTH_SECRET,
  better_auth_url: process.env.BETTER_AUTH_URL,
  // Customer-facing brand name used in transactional emails. Override via
  // APP_NAME; falls back to a neutral default so nothing ships as a placeholder.
  app_name: process.env.APP_NAME || "Techno Vision",
  app_url: process.env.APP_URL,
  // Allow one or more comma-separated frontend origins (storefront, admin, …)
  // for CORS and better-auth trustedOrigins.
  app_urls: (process.env.APP_URL || "http://localhost:3000")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  // Credentials for the super admin account created by `pnpm seed:super-admin`
  // (src/scripts/seedSuperAdmin.ts).
  // Note: `email` doubles as the inbox that receives contact-form submissions
  // (falls back to the SMTP sender when unset).
  admin: {
    name: process.env.ADMIN_NAME,
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASS,
  },
  // Bearer token guarding cron-only routes. Vercel Cron sends it automatically
  // when a CRON_SECRET env var is set on the project.
  cron_secret: process.env.CRON_SECRET,
  google_client_id: process.env.GOOGLE_CLIENT_ID,
  google_client_secret: process.env.GOOGLE_CLIENT_SECRET,
  emailSender: {
    email: process.env.EMAIL_SENDER_SMTP_USER,
    app_pass: process.env.EMAIL_SENDER_SMTP_PASS,
    smtp_host: process.env.EMAIL_SENDER_SMTP_HOST,
    smtp_port: process.env.EMAIL_SENDER_SMTP_PORT,
    smtp_from: process.env.EMAIL_SENDER_SMTP_FROM,
  },
  stripe: {
    stripe_client_secret: process.env.STRIPE_CLIENT_SECRET,
    stripe_webhook_secret: process.env.STRIPE_WEBHOOK_SECRET,
  },
  gemini: {
    gemini_api_key: process.env.GEMINI_API_KEY,
  },
  // AI shopping assistant (src/app/modules/Rag). Without an API key the
  // assistant endpoints return 503 and product saves skip re-indexing; the
  // rest of the app is unaffected.
  openai: {
    api_key: process.env.OPENAI_API_KEY,
    // Changing the embedding model requires a full re-index; changing to a
    // model with a different dimension also needs a migration (rag.prisma).
    embedding_model: process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small",
    chat_model: process.env.OPENAI_CHAT_MODEL || "gpt-6-luna",
  },
  // Cloudflare R2 (S3-compatible). Files are uploaded straight from the
  // browser via presigned URLs; public_url is the bucket's custom domain
  // (e.g. https://media.example.com), without a trailing slash.
  r2: {
    account_id: process.env.R2_ACCOUNT_ID,
    access_key_id: process.env.R2_ACCESS_KEY_ID,
    secret_access_key: process.env.R2_SECRET_ACCESS_KEY,
    bucket_name: process.env.R2_BUCKET_NAME,
    public_url: process.env.R2_PUBLIC_URL?.replace(/\/+$/, ""),
  },
};
