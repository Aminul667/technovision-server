// Forwards Stripe payment events to the local backend. Run with: pnpm stripe:listen
//
// Uses STRIPE_CLIENT_SECRET from .env (--api-key), so it always listens to
// the same Stripe account the backend charges — whichever account the Stripe
// CLI happens to be logged in to. Its signing secret matches
// STRIPE_WEBHOOK_SECRET in .env; check with:
//   stripe listen --api-key <key> --print-secret
//
// Requires the Stripe CLI on PATH. Keep it running while testing payments.
import "dotenv/config";
import { spawn } from "node:child_process";

const key = process.env.STRIPE_CLIENT_SECRET?.trim();
if (!key) {
  console.error("STRIPE_CLIENT_SECRET is missing from .env");
  process.exit(1);
}

// Must match the events handled in src/app/modules/Order/order.controller.ts
const EVENTS = ["payment_intent.succeeded", "payment_intent.payment_failed"];
const port = process.env.PORT || 5000;
const url = `localhost:${port}/api/v1/order/webhook`;

console.log(`Forwarding ${EVENTS.join(", ")} -> ${url}`);

const child = spawn(
  "stripe",
  ["listen", "--api-key", key, "--events", EVENTS.join(","), "--forward-to", url],
  { stdio: "inherit" },
);

child.on("error", () => {
  console.error("Could not start the Stripe CLI. Is `stripe` installed and on PATH?");
  process.exit(1);
});
child.on("exit", (code) => process.exit(code ?? 0));
