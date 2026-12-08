-- Serialize billing operations per workspace without holding a database connection
-- during Stripe API calls. Only the billing administrator uses this table.
BEGIN;
CREATE TABLE IF NOT EXISTS public."BillingOperationLease" (
  "tenantId" integer PRIMARY KEY REFERENCES public."Tenant"(id) ON DELETE CASCADE,
  token text NOT NULL,
  "expiresAt" timestamptz NOT NULL
);
REVOKE ALL ON public."BillingOperationLease" FROM PUBLIC, ansync_app;
COMMIT;
