
import "server-only";
import Stripe from "stripe";
import { getStripeEnv } from "@/lib/env";

let stripeClient: Stripe | undefined;

export function getStripe(): Stripe {
  if (!stripeClient) {
    const env = getStripeEnv();

    stripeClient = new Stripe(env.STRIPE_SECRET_KEY, {
      maxNetworkRetries: 2,
      timeout: 10000,
    });
  }

  return stripeClient;
}