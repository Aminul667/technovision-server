import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.join(process.cwd(), ".env") });

const REQUIRED_ENV_VARS = [
  "DATABASE_URL",
  "BETTER_AUTH_SECRET",
  "STRIPE_CLIENT_SECRET",
] as const;

const RECOMMENDED_ENV_VARS = [
  "APP_URL",
  "BETTER_AUTH_URL",
  "STRIPE_WEBHOOK_SECRET",
  "EMAIL_SENDER_SMTP_USER",
  "EMAIL_SENDER_SMTP_PASS",
  "EMAIL_SENDER_SMTP_HOST",
  "EMAIL_SENDER_SMTP_PORT",
] as const;

const isMissing = (name: string) => !process.env[name]?.trim();

const missingRequired = REQUIRED_ENV_VARS.filter(isMissing);
if (missingRequired.length) {
  throw new Error(
    `Missing required environment variable(s): ${missingRequired.join(", ")}. See .env.example.`,
  );
}

const missingRecommended = RECOMMENDED_ENV_VARS.filter(isMissing);
if (missingRecommended.length) {
  console.warn(
    `Environment variable(s) not set: ${missingRecommended.join(", ")}. Related features will not work.`,
  );
}

export default {
  env: process.env.NODE_ENV,
  port: process.env.PORT,
  database_url: process.env.DATABASE_URL as string,
  better_auth_secret: process.env.BETTER_AUTH_SECRET,
  better_auth_url: process.env.BETTER_AUTH_URL,
  app_name: process.env.APP_NAME || "Techno Vision",
  app_url: process.env.APP_URL,
  app_urls: (process.env.APP_URL || "http://localhost:3000")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  admin: {
    name: process.env.ADMIN_NAME,
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASS,
  },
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
  openai: {
    api_key: process.env.OPENAI_API_KEY,
    embedding_model:
      process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small",
    chat_model: process.env.OPENAI_CHAT_MODEL || "gpt-6-luna",
  },
  r2: {
    account_id: process.env.R2_ACCOUNT_ID,
    access_key_id: process.env.R2_ACCESS_KEY_ID,
    secret_access_key: process.env.R2_SECRET_ACCESS_KEY,
    bucket_name: process.env.R2_BUCKET_NAME,
    public_url: process.env.R2_PUBLIC_URL?.replace(/\/+$/, ""),
  },
};
