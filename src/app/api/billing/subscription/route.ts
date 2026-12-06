
import { NextResponse } from "next/server";
import { z } from "zod";

import {
  BillingAccessError,
  requireBillingOwner,
} from "@/lib/billing-auth";

import {
  getWorkspaceSubscription,
} from "@/lib/billing-db";

import { BILLING_PLANS } from "@/lib/billing-plans";

const querySchema = z.object({
  tenantId: z.coerce
    .number()
    .int()
    .positive()
    .max(2147483647),
});

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);

    const parsed = querySchema.safeParse({
      tenantId: searchParams.get("tenantId"),
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid workspace ID.",
          },
        },
        { status: 400 }
      );
    }

    const { tenantId } = parsed.data;

    await requireBillingOwner(tenantId);

    const subscription =
      await getWorkspaceSubscription(tenantId);

    if (!subscription) {
      return NextResponse.json(
        {
          error: {
            code: "SUBSCRIPTION_NOT_FOUND",
            message: "Workspace subscription not found.",
          },
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      subscription: {
        tenantId: subscription.tenantId,
        plan: subscription.plan,
        status: subscription.status,
        currentPeriodEnd: subscription.currentPeriodEnd,
        cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
        hasStripeCustomer: Boolean(
          subscription.stripeCustomerId
        ),
      },
      plans: BILLING_PLANS,
    });
  } catch (error) {
    if (error instanceof BillingAccessError) {
      return NextResponse.json(
        {
          error: {
            code: error.code,
            message: error.message,
          },
        },
        { status: error.status }
      );
    }

    console.error("Fetch subscription error:", error);

    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Unable to load subscription.",
        },
      },
      { status: 500 }
    );
  }
}