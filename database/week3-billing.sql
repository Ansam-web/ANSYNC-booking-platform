
-- Week 3: Stripe subscriptions, billing and webhook processing

BEGIN;

-- Workspace subscription
CREATE TABLE IF NOT EXISTS "Subscription" (
    "tenantId" INTEGER PRIMARY KEY,
    "stripeCustomerId" TEXT UNIQUE,
    "stripeSubscriptionId" TEXT UNIQUE,
    "stripePriceId" TEXT,

    "plan" TEXT NOT NULL DEFAULT 'FREE'
        CHECK ("plan" IN ('FREE', 'PRO', 'BUSINESS')),

    "status" TEXT NOT NULL DEFAULT 'free'
        CHECK ("status" IN (
            'free',
            'incomplete',
            'incomplete_expired',
            'trialing',
            'active',
            'past_due',
            'canceled',
            'unpaid',
            'paused'
        )),

    "currentPeriodEnd" TIMESTAMPTZ,
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT FALSE,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY ("tenantId")
        REFERENCES "Tenant"("id") ON DELETE CASCADE
);

-- Billing history
CREATE TABLE IF NOT EXISTS "Invoice" (
    "id" SERIAL PRIMARY KEY,
    "tenantId" INTEGER NOT NULL,
    "stripeInvoiceId" TEXT NOT NULL UNIQUE,
    "amountDue" BIGINT NOT NULL DEFAULT 0,
    "amountPaid" BIGINT NOT NULL DEFAULT 0,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'usd',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "invoiceUrl" TEXT,
    "invoicePdf" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    FOREIGN KEY ("tenantId")
        REFERENCES "Tenant"("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS invoice_tenant_created_idx
ON "Invoice" ("tenantId", "createdAt" DESC);

-- Processed Stripe events
CREATE TABLE IF NOT EXISTS "StripeWebhookEvent" (
    "stripeEventId" TEXT PRIMARY KEY,
    "eventType" TEXT NOT NULL,
    "processedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable tenant isolation
ALTER TABLE "Subscription"
ENABLE ROW LEVEL SECURITY;

ALTER TABLE "Invoice"
ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS subscription_tenant_isolation
ON "Subscription";

CREATE POLICY subscription_tenant_isolation
ON "Subscription"
FOR ALL
TO ansync_app
USING (
    "tenantId" = NULLIF(
        current_setting('app.current_tenant_id', true), ''
    )::integer
)
WITH CHECK (
    "tenantId" = NULLIF(
        current_setting('app.current_tenant_id', true), ''
    )::integer
);

DROP POLICY IF EXISTS invoice_tenant_isolation
ON "Invoice";

CREATE POLICY invoice_tenant_isolation
ON "Invoice"
FOR ALL
TO ansync_app
USING (
    "tenantId" = NULLIF(
        current_setting('app.current_tenant_id', true), ''
    )::integer
)
WITH CHECK (
    "tenantId" = NULLIF(
        current_setting('app.current_tenant_id', true), ''
    )::integer
);

-- Restricted tenant role permissions
REVOKE ALL ON "Subscription" FROM PUBLIC;
REVOKE ALL ON "Subscription" FROM ansync_app;

GRANT SELECT
ON "Subscription"
TO ansync_app;

GRANT SELECT
ON "Invoice"
TO ansync_app;

-- Webhook records are managed by the trusted backend only
REVOKE ALL ON "StripeWebhookEvent" FROM PUBLIC;
REVOKE ALL ON "StripeWebhookEvent" FROM ansync_app;

-- Initialize existing workspaces with the free plan
INSERT INTO "Subscription" ("tenantId")
SELECT "id"
FROM "Tenant"
ON CONFLICT ("tenantId") DO NOTHING;


-- Initialize billing for newly created workspaces
CREATE OR REPLACE FUNCTION initialize_tenant_subscription()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    INSERT INTO public."Subscription" ("tenantId")
    VALUES (NEW."id")
    ON CONFLICT ("tenantId") DO NOTHING;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tenant_subscription_init
ON "Tenant";

CREATE TRIGGER tenant_subscription_init
AFTER INSERT ON "Tenant"
FOR EACH ROW
EXECUTE FUNCTION initialize_tenant_subscription();


-- Track pending Stripe Checkout sessions
ALTER TABLE "Subscription"
ADD COLUMN IF NOT EXISTS "stripeCheckoutSessionId" TEXT;

ALTER TABLE "Subscription"
ADD COLUMN IF NOT EXISTS "checkoutExpiresAt" TIMESTAMPTZ;

ALTER TABLE "Subscription"
ADD COLUMN IF NOT EXISTS "checkoutPlan" TEXT
CHECK ("checkoutPlan" IN ('PRO', 'BUSINESS'));

CREATE UNIQUE INDEX IF NOT EXISTS subscription_checkout_session_idx
ON "Subscription" ("stripeCheckoutSessionId")
WHERE "stripeCheckoutSessionId" IS NOT NULL;

COMMIT;