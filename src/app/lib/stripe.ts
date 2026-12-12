import Stripe from "stripe";
import config from "../config/env";

export const stripe = new Stripe(config.stripe.stripe_client_secret as string, {
  apiVersion: "2026-03-25.dahlia",
});