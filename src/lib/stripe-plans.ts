
import "server-only";
import { getStripeEnv } from "@/lib/env";
import type { PaidPlan } from "@/lib/billing-plans";

export function getStripePriceId(plan: PaidPlan): string {
  const env = getStripeEnv();

  const prices: Record<PaidPlan, string> = {
    PRO: env.STRIPE_PRO_PRICE_ID,
    BUSINESS: env.STRIPE_BUSINESS_PRICE_ID,
  };

  return prices[plan];
}

export function getPlanFromStripePrice(
  priceId: string
): PaidPlan | null {
  const env = getStripeEnv();

  if (priceId === env.STRIPE_PRO_PRICE_ID) {
    return "PRO";
  }

  if (priceId === env.STRIPE_BUSINESS_PRICE_ID) {
    return "BUSINESS";
  }

  return null;
}