import OpenAI from "openai";
import httpStatus from "http-status";
import config from "../config/env";
import AppError from "../errorHelper/AppError";

// Created lazily so a missing OPENAI_API_KEY never crashes server startup —
// only the AI features are unavailable.
let client: OpenAI | null = null;

export const isOpenAIConfigured = () => Boolean(config.openai.api_key);

export const getOpenAI = (): OpenAI => {
  if (!config.openai.api_key) {
    throw new AppError(
      httpStatus.SERVICE_UNAVAILABLE,
      "The AI assistant is not configured on this server.",
    );
  }

  if (!client) {
    client = new OpenAI({
      apiKey: config.openai.api_key,
      // Fail fast instead of holding a serverless invocation open; the SDK
      // already retries 429/5xx twice by default.
      timeout: 30_000,
    });
  }

  return client;
};
