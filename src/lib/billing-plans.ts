
export const BILLING_PLANS = {
  FREE: {
    name: "Free",
    amount: 0,
    currency: "usd",
    interval: "month",
  },

  PRO: {
    name: "Pro",
    amount: 1900,
    currency: "usd",
    interval: "month",
  },

  BUSINESS: {
    name: "Business",
    amount: 4900,
    currency: "usd",
    interval: "month",
  },
} as const;

export type BillingPlan = keyof typeof BILLING_PLANS;

export type PaidPlan = Exclude<BillingPlan, "FREE">;