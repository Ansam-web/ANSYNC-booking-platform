
import { NextResponse } from "next/server";
import { z } from "zod";
import type Stripe from "stripe";

import {
  BillingAccessError,
  requireBillingOwner,
} from "@/lib/billing-auth";

import { getWorkspaceSubscription } from "@/lib/billing-db";
import { getStripe } from "@/lib/stripe";
import { getStripeEnv } from "@/lib/env";
import { getStripePriceId } from "@/lib/stripe-plans";

export const runtime = "nodejs";

const portalSchema = z.strictObject({
  tenantId: z.number().int().positive().max(2147483647),
  action: z.enum(["MANAGE", "FREE", "PRO", "BUSINESS"])
    .default("MANAGE"),
});

export async function POST(request: Request) {
  try {
    const appOrigin = new URL(getStripeEnv().APP_URL).origin;

    if (request.headers.get("origin") !== appOrigin) {
      throw new BillingAccessError(
        403,
        "FORBIDDEN",
        "Invalid request origin."
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = portalSchema.safeParse(body);

    if (!parsed.success) {
      throw new BillingAccessError(
        400,
        "VALIDATION_ERROR",
        "Invalid billing portal request."
      );
    }

    const { tenantId, action } = parsed.data;

    await requireBillingOwner(tenantId);

    const workspace = await getWorkspaceSubscription(tenantId);

    if (!workspace?.stripeCustomerId) {
      throw new BillingAccessError(
        404,
        "CUSTOMER_NOT_FOUND",
        "Stripe customer was not found."
      );
    }

    const stripe = getStripe();

    const returnUrl =
      `${appOrigin}/dashboard/billing?tenantId=${tenantId}`;

    const params: Stripe.BillingPortal.SessionCreateParams = {
      customer: workspace.stripeCustomerId,
      return_url: returnUrl,
    };

    if (action !== "MANAGE") {
      if (!workspace.stripeSubscriptionId) {
        throw new BillingAccessError(
          409,
          "SUBSCRIPTION_NOT_FOUND",
          "No subscription is available to manage."
        );
      }

      const subscription = await stripe.subscriptions.retrieve(
        workspace.stripeSubscriptionId
      );

      const customerId =
        typeof subscription.customer === "string"
          ? subscription.customer
          : subscription.customer.id;

      if (customerId !== workspace.stripeCustomerId) {
        throw new BillingAccessError(
          403,
          "FORBIDDEN",
          "Subscription ownership mismatch."
        );
      }

      if (!["active", "trialing"].includes(subscription.status)) {
        throw new BillingAccessError(
          409,
          "INVALID_SUBSCRIPTION_STATE",
          "Manage your subscription before changing plans."
        );
      }

      if (action === "FREE") {
        params.flow_data = {
          type: "subscription_cancel",
          subscription_cancel: {
            subscription: subscription.id,
          },
          after_completion: {
            type: "redirect",
            redirect: {
              return_url: returnUrl,
            },
          },
        };
      } else {
        if (subscription.items.data.length !== 1) {
          throw new BillingAccessError(
            409,
            "INVALID_SUBSCRIPTION",
            "Unsupported subscription configuration."
          );
        }

        const item = subscription.items.data[0];
        const newPriceId = getStripePriceId(action);

        if (item.price.id === newPriceId) {
          throw new BillingAccessError(
            409,
            "SAME_PLAN",
            "You are already subscribed to this plan."
          );
        }

        params.flow_data = {
          type: "subscription_update_confirm",
          subscription_update_confirm: {
            subscription: subscription.id,
            items: [
              {
                id: item.id,
                price: newPriceId,
                quantity: 1,
              },
            ],
          },
          after_completion: {
            type: "redirect",
            redirect: {
              return_url: returnUrl,
            },
          },
        };
      }
    }

    const session = await stripe.billingPortal.sessions.create(
      params
    );

    return NextResponse.json(
      {
        portalUrl: session.url,
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      }
    );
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

    console.error("Billing portal creation failed.");

    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Unable to open billing portal.",
        },
      },
      { status: 500 }
    );
  }
}