
import { NextResponse } from "next/server";
import { z } from "zod";

import {
  BillingAccessError,
  requireBillingOwner,
} from "@/lib/billing-auth";

import {
  BillingBusyError,
  withBillingLease,
} from "@/lib/billing-operation-lease";

import { getStripe } from "@/lib/stripe";
import { getStripeEnv } from "@/lib/env";
import { getStripePriceId } from "@/lib/stripe-plans";

export const runtime = "nodejs";

const checkoutSchema = z.strictObject({
  tenantId: z.number().int().positive().max(2147483647),
  plan: z.enum(["PRO", "BUSINESS"]),
});

export async function POST(request: Request) {
  try {
    const env = getStripeEnv();

    if (
      request.headers.get("origin") !==
      new URL(env.APP_URL).origin
    ) {
      throw new BillingAccessError(
        403,
        "FORBIDDEN",
        "Invalid request origin."
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = checkoutSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid checkout information.",
          },
        },
        { status: 400 }
      );
    }

    const { tenantId, plan } = parsed.data;

    await requireBillingOwner(tenantId);

    const stripe = getStripe();
    const priceId = getStripePriceId(plan);

    const result = await withBillingLease(tenantId, async (transaction) => {
        const subscription = await transaction(async (client) => {
          const existing = await client.query(
            `SELECT * FROM "Subscription" WHERE "tenantId" = $1`,
            [tenantId]
          );
          return existing.rows[0];
        });

        if (!subscription) {
          throw new BillingAccessError(
            404,
            "SUBSCRIPTION_NOT_FOUND",
            "Workspace subscription not found."
          );
        }

        // Existing subscriptions must use billing management
        if (
          subscription.stripeSubscriptionId &&
          !["canceled", "incomplete_expired"].includes(
            subscription.status
          )
        ) {
          throw new BillingAccessError(
            409,
            "SUBSCRIPTION_EXISTS",
            "Manage your existing subscription instead."
          );
        }

        let customerId = subscription.stripeCustomerId;

        // Create one Stripe customer per workspace
        if (!customerId) {
          const tenantResult = await transaction((client) => client.query(
            `SELECT "name"
             FROM "Tenant"
             WHERE "id" = $1`,
            [tenantId]
          ));

          const tenant = tenantResult.rows[0];

          if (!tenant) {
            throw new BillingAccessError(
              404,
              "WORKSPACE_NOT_FOUND",
              "Workspace not found."
            );
          }

          await transaction(async () => undefined);
          const customer = await stripe.customers.create(
            {
              name: tenant.name,
              metadata: {
                tenantId: String(tenantId),
              },
            },
            {
              idempotencyKey: `ansync-customer-${tenantId}`,
            }
          );

          customerId = customer.id;

          await transaction((client) => client.query(
            `UPDATE "Subscription"
             SET "stripeCustomerId" = $2,
                 "updatedAt" = NOW()
             WHERE "tenantId" = $1`,
            [tenantId, customerId]
          ));
        }

        // Reuse an existing open checkout session
        if (subscription.stripeCheckoutSessionId) {
          const previousSession =
            await stripe.checkout.sessions.retrieve(
              subscription.stripeCheckoutSessionId
            );

          if (
            previousSession.status === "complete" &&
            !(
              subscription.stripeSubscriptionId &&
              ["canceled", "incomplete_expired"].includes(
                subscription.status
              )
            )
          ) {            throw new BillingAccessError(
              409,
              "CHECKOUT_COMPLETED",
              "Payment completed. Please wait for billing confirmation."
            );
          }

          if (previousSession.status === "open") {
            if (
              subscription.checkoutPlan === plan &&
              previousSession.url
            ) {
              return {
                checkoutUrl: previousSession.url,
                reused: true,
              };
            }

            throw new BillingAccessError(
              409,
              "CHECKOUT_PENDING",
              "Complete or cancel your existing checkout first."
            );
          }
        }

        // Check Stripe for existing subscriptions
        const subscriptions =
          await stripe.subscriptions.list({
            customer: customerId,
            status: "all",
            limit: 100,
          });

        if (
          subscriptions.data.some(
            (item) =>
              !["canceled", "incomplete_expired"].includes(
                item.status
              )
          )
        ) {
          throw new BillingAccessError(
            409,
            "SUBSCRIPTION_EXISTS",
            "This workspace already has a Stripe subscription."
          );
        }

        // Recover an open session if a previous DB write failed
        const openSessions =
          await stripe.checkout.sessions.list({
            customer: customerId,
            status: "open",
            limit: 100,
          });

        if (openSessions.data.length > 0) {
          const openSession = openSessions.data[0];

          if (
            openSessions.data.length !== 1 ||
            openSession.metadata?.tenantId !== String(tenantId) ||
            openSession.metadata?.plan !== plan ||
            !openSession.url
          ) {
            throw new BillingAccessError(
              409,
              "CHECKOUT_PENDING",
              "An existing checkout must be resolved first."
            );
          }

          await transaction((client) => client.query(
            `UPDATE "Subscription"
             SET "stripeCheckoutSessionId" = $2,
                 "checkoutExpiresAt" = $3,
                 "checkoutPlan" = $4,
                 "updatedAt" = NOW()
             WHERE "tenantId" = $1`,
            [
              tenantId,
              openSession.id,
              new Date(openSession.expires_at * 1000),
              plan,
            ]
          ));

          return {
            checkoutUrl: openSession.url,
            reused: true,
          };
        }

        await transaction(async () => undefined);
        const appUrl = new URL(env.APP_URL).origin;

        const session =
          await stripe.checkout.sessions.create(
            {
              mode: "subscription",
              customer: customerId,

              line_items: [
                {
                  price: priceId,
                  quantity: 1,
                },
              ],

              client_reference_id: String(tenantId),

              metadata: {
                tenantId: String(tenantId),
                plan,
              },

              subscription_data: {
                metadata: {
                  tenantId: String(tenantId),
                  plan,
                },
              },

              success_url:
                `${appUrl}/dashboard/billing?tenantId=${tenantId}&checkout=success`,

              cancel_url:
                `${appUrl}/dashboard/pricing?tenantId=${tenantId}&checkout=cancelled`,
            },
            {
              idempotencyKey:
                `ansync-checkout-${tenantId}-${plan}-${subscription.stripeCheckoutSessionId ?? "initial"}`,
            }
          );

        if (!session.url) {
          throw new Error("Stripe checkout URL is missing.");
        }

        await transaction((client) => client.query(
          `UPDATE "Subscription"
           SET "stripeCheckoutSessionId" = $2,
               "checkoutExpiresAt" = $3,
               "checkoutPlan" = $4,
               "updatedAt" = NOW()
           WHERE "tenantId" = $1`,
          [
            tenantId,
            session.id,
            new Date(session.expires_at * 1000),
            plan,
          ]
        ));

        return {
          checkoutUrl: session.url,
          reused: false,
        };
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof BillingBusyError) {
      return NextResponse.json(
        { error: { code: "BILLING_BUSY", message: error.message } },
        { status: 409 }
      );
    }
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

    console.error("Checkout error:", error);

    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Unable to create checkout session.",
        },
      },
      { status: 500 }
    );
  }
}