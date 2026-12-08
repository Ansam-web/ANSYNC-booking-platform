
import { NextResponse } from "next/server";
import type Stripe from "stripe";
import type { PoolClient } from "pg";

import { getStripe } from "@/lib/stripe";
import { getStripeWebhookEnv } from "@/lib/env";
import { getPlanFromStripePrice } from "@/lib/stripe-plans";
import { withBillingTransaction } from "@/lib/billing-admin-db";
import { withBillingLease } from "@/lib/billing-operation-lease";

export const runtime = "nodejs";

function getCustomerId(
  customer: string | { id: string } | null
): string | null {
  if (!customer) return null;

  return typeof customer === "string"
    ? customer
    : customer.id;
}

async function fetchSubscriptions(stripe: Stripe, customerId: string) {
  const subscriptions: Stripe.Subscription[] = [];
  for await (const subscription of stripe.subscriptions.list({
    customer: customerId,
    status: "all",
    limit: 100,
  })) {
    subscriptions.push(subscription);
  }
  return subscriptions;
}

async function syncSubscription(
  client: PoolClient,
  subscriptions: Stripe.Subscription[],
  tenantId: number,
  customerId: string
) {
  const current = subscriptions.filter(
    (item) =>
      !["canceled", "incomplete_expired"].includes(item.status)
  );

  if (current.length > 1) {
    throw new Error("Multiple subscriptions detected.");
  }

  const subscription =
    current[0] ??
    subscriptions.sort((a, b) => b.created - a.created)[0];

  if (!subscription) return;

  const item = subscription.items.data[0];
  const priceId = item?.price.id ?? null;

  const mappedPlan = priceId
    ? getPlanFromStripePrice(priceId)
    : null;

  const hasPaidAccess = ["active", "trialing"].includes(
    subscription.status
  );

  const plan =
    hasPaidAccess &&
    subscription.items.data.length === 1 &&
    item?.quantity === 1
      ? mappedPlan ?? "FREE"
      : "FREE";

  const currentPeriodEnd = item?.current_period_end
    ? new Date(item.current_period_end * 1000)
    : null;

  await client.query(
    `UPDATE "Subscription"
     SET "stripeSubscriptionId" = $2,
         "stripePriceId" = $3,
         "plan" = $4,
         "status" = $5,
         "currentPeriodEnd" = $6,
         "cancelAtPeriodEnd" = $7,
         "updatedAt" = NOW()
     WHERE "tenantId" = $1
       AND "stripeCustomerId" = $8`,
    [
      tenantId,
      subscription.id,
      priceId,
      plan,
      subscription.status,
      currentPeriodEnd,
      subscription.cancel_at_period_end,
      customerId,
    ]
  );
}

async function syncInvoice(
  client: PoolClient,
  invoice: Stripe.Invoice,
  tenantId: number,
  customerId: string
) {

  if (getCustomerId(invoice.customer) !== customerId) {
    throw new Error("Invoice customer mismatch.");
  }

  const result = await client.query(
    `INSERT INTO "Invoice" (
       "tenantId",
       "stripeInvoiceId",
       "amountDue",
       "amountPaid",
       "currency",
       "status",
       "invoiceUrl",
       "invoicePdf",
       "createdAt"
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT ("stripeInvoiceId")
     DO UPDATE SET
       "amountDue" = EXCLUDED."amountDue",
       "amountPaid" = EXCLUDED."amountPaid",
       "currency" = EXCLUDED."currency",
       "status" = EXCLUDED."status",
       "invoiceUrl" = EXCLUDED."invoiceUrl",
       "invoicePdf" = EXCLUDED."invoicePdf",
       "updatedAt" = NOW()
     WHERE "Invoice"."tenantId" = EXCLUDED."tenantId"`,
    [
      tenantId,
      invoice.id,
      invoice.amount_due,
      invoice.amount_paid,
      invoice.currency,
      invoice.status ?? "draft",
      invoice.hosted_invoice_url ?? null,
      invoice.invoice_pdf ?? null,
      new Date(invoice.created * 1000),
    ]
  );

  if (result.rowCount !== 1) {
    throw new Error("Invoice tenant mismatch.");
  }
}

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");

  if (!signature) {
    return NextResponse.json(
      { error: "Missing Stripe signature." },
      { status: 400 }
    );
  }

  let stripe: Stripe;
  let secret: string;

  try {
    stripe = getStripe();
    secret = getStripeWebhookEnv().STRIPE_WEBHOOK_SECRET;
  } catch {
    console.error("Stripe webhook configuration is invalid.");

    return NextResponse.json(
      { error: "Webhook configuration error." },
      { status: 500 }
    );
  }

  let event: Stripe.Event;

  try {
    const body = await request.text();

    event = stripe.webhooks.constructEvent(
      body,
      signature,
      secret
    );
  } catch {
    return NextResponse.json(
      { error: "Invalid Stripe signature." },
      { status: 400 }
    );
  }

  // ANSYNC currently uses Stripe Sandbox only.
  if (event.livemode) {
    return NextResponse.json(
      { error: "Live events are not supported." },
      { status: 400 }
    );
  }

  try {
    // Avoid unnecessary calls for events that have already committed.
    const duplicate = await withBillingTransaction(async (client) => {
      const existing = await client.query(
        'SELECT 1 FROM "StripeWebhookEvent" WHERE "stripeEventId" = $1',
        [event.id]
      );
      return Boolean(existing.rowCount);
    });
    if (duplicate) {
      return NextResponse.json({ received: true, duplicate: true });
    }

    let customerId: string | null = null;
    let invoiceId: string | null = null;

    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
      case "checkout.session.async_payment_failed": {
        const session =
          event.data.object as Stripe.Checkout.Session;

        if (session.mode !== "subscription") break;

        customerId = getCustomerId(session.customer);
        break;
      }

      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
      case "customer.subscription.paused":
      case "customer.subscription.resumed": {
        const subscription =
          event.data.object as Stripe.Subscription;

        customerId = getCustomerId(subscription.customer);
        break;
      }

      case "invoice.finalized":
      case "invoice.paid":
      case "invoice.payment_failed":
      case "invoice.updated":
      case "invoice.voided":
      case "invoice.marked_uncollectible": {
        const invoice = event.data.object as Stripe.Invoice;

        customerId = getCustomerId(invoice.customer);
        invoiceId = invoice.id;
        break;
      }

      default:
        break;
    }

    // Keep the claim and every associated database write in one transaction.
    // If processing fails, rollback also removes the event claim.
    async function claim(client: PoolClient) {
      const inserted = await client.query(
        `INSERT INTO "StripeWebhookEvent" ("stripeEventId", "eventType")
         VALUES ($1, $2)
         ON CONFLICT ("stripeEventId") DO NOTHING
         RETURNING "stripeEventId"`,
        [event.id, event.type]
      );
      return inserted.rowCount === 1;
    }

    const ignore = () => withBillingTransaction(async (client) =>
      await claim(client) ? { ignored: true } : { duplicate: true }
    );

    const result = await (async () => {
      if (!customerId) return ignore();
      const trustedCustomerId = customerId;
      const tenant = await withBillingTransaction(async (client) => {
        const workspace = await client.query<{ tenantId: number }>(
          'SELECT "tenantId" FROM "Subscription" WHERE "stripeCustomerId" = $1',
          [trustedCustomerId]
        );
        return workspace.rows[0];
      });
      if (!tenant) return ignore();

      return withBillingLease(tenant.tenantId, async (transaction) => {
        const alreadyProcessed = await transaction(async (client) => {
          const existing = await client.query(
            'SELECT 1 FROM "StripeWebhookEvent" WHERE "stripeEventId" = $1',
            [event.id]
          );
          return Boolean(existing.rowCount);
        });
        if (alreadyProcessed) return { duplicate: true };

        // Network I/O runs outside all transactions. The shared lease
        // serializes snapshots and checkout for this workspace.
        const subscriptions = await fetchSubscriptions(stripe, trustedCustomerId);
        const invoice = invoiceId ? await stripe.invoices.retrieve(invoiceId) : null;

        return transaction(async (client) => {
          if (!(await claim(client))) return { duplicate: true };
          const mapping = await client.query(
            'SELECT 1 FROM "Subscription" WHERE "tenantId" = $1 AND "stripeCustomerId" = $2 FOR UPDATE',
            [tenant.tenantId, trustedCustomerId]
          );
          if (mapping.rowCount !== 1) throw new Error("Billing customer mapping changed.");

          await syncSubscription(client, subscriptions, tenant.tenantId, trustedCustomerId);
          if (invoice) {
            await syncInvoice(client, invoice, tenant.tenantId, trustedCustomerId);
          }
          return { processed: true };
        });
      });
    })();

    return NextResponse.json({
      received: true,
      ...result,
    });
  } catch {
    console.error("Webhook processing failed:", event.id, event.type);

    return NextResponse.json(
      { error: "Webhook processing failed." },
      { status: 500 }
    );
  }
}