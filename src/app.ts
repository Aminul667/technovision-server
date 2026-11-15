import express, { Application } from "express";
import cors from "cors";
// import cookieParser from "cookie-parser";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./lib/auth";
import { notFound } from "./app/middlewares/notFound";
import errorHandler from "./app/middlewares/globalErrorHandler";
import { globalLimiter } from "./app/middlewares/rateLimiter";
import router from "./app/routes";
import config from "./config";
import path from "path";
import { installZodErrorMap } from "./helpers/zodErrorMap";

// Friendly fallback messages for every Zod schema in the app
installZodErrorMap();

console.log("app url", config.app_url);
const app: Application = express();

// Behind a proxy in production — without this req.ip is the proxy's address
// and every client would share a single rate-limit bucket.
app.set("trust proxy", 1);

app.set("view engine", "ejs");
app.set("views", path.resolve(process.cwd(), `src/app/templates`));

app.use(
  cors({
    origin: config.app_urls,
    credentials: true,
  })
);
// app.use(cookieParser());

// Global rate limit, mounted before the auth handler so auth routes are
// covered. The Stripe webhook is exempt: Stripe's retries come from few IPs
// and a 429 would delay event delivery.
app.use((req, res, next) => {
  if (req.path === "/api/v1/order/webhook") return next();
  return globalLimiter(req, res, next);
});

app.all("/api/auth/*splat", toNodeHandler(auth));

// Capture the raw body bytes on `req.rawBody` before JSON parsing so the Stripe
// webhook handler can verify the signature against the exact bytes Stripe signed.
app.use(
  express.json({
    verify: (req, _res, buf) => {
      (req as unknown as { rawBody: Buffer }).rawBody = buf;
    },
  })
);
// app.use(express.urlencoded({ extended: true }));

app.get("/", (req, res) => {
  res.send("Techno Vision server is running...");
});

app.use("/api/v1", router);

app.use(notFound);
app.use(errorHandler);

export default app;
