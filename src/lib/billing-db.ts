
import "server-only";
import { withTenant } from "@/lib/tenant-db";
import type { BillingPlan } from "@/lib/billing-plans";

export interface WorkspaceSubscription {
  tenantId: number;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  stripePriceId: string | null;
  plan: BillingPlan;
  status: string;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export async function getWorkspaceSubscription(
  tenantId: number
): Promise<WorkspaceSubscription | null> {
  return withTenant(tenantId, async (client) => {
    const result = await client.query<WorkspaceSubscription>(
      `SELECT *
       FROM "Subscription"
       WHERE "tenantId" = $1`,
      [tenantId]
    );

    return result.rows[0] ?? null;
  });
}