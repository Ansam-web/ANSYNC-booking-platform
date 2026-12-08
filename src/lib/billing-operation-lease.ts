import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { withBillingTransaction } from "@/lib/billing-admin-db";

export class BillingBusyError extends Error {
  constructor() {
    super("Another billing operation is in progress. Please retry.");
  }
}

type LeaseTransaction = <T>(callback: (client: PoolClient) => Promise<T>) => Promise<T>;

// All critical writes verify the lease token under a row lock. An abandoned
// lease expires, while a normal operation releases its lease in finally.
export async function withBillingLease<T>(
  tenantId: number,
  work: (transaction: LeaseTransaction) => Promise<T>
): Promise<T> {
  const token = randomUUID();
  const acquired = await withBillingTransaction(async (client) =>
    client.query(
      `INSERT INTO "BillingOperationLease" ("tenantId", token, "expiresAt")
       VALUES ($1, $2, NOW() + INTERVAL '15 minutes')
       ON CONFLICT ("tenantId") DO UPDATE
       SET token = EXCLUDED.token, "expiresAt" = EXCLUDED."expiresAt"
       WHERE "BillingOperationLease"."expiresAt" <= NOW()
       RETURNING token`,
      [tenantId, token]
    )
  );
  if (acquired.rowCount !== 1) throw new BillingBusyError();

  const transaction: LeaseTransaction = (callback) =>
    withBillingTransaction(async (client) => {
      const verified = await client.query(
        `UPDATE "BillingOperationLease"
         SET "expiresAt" = NOW() + INTERVAL '15 minutes'
         WHERE "tenantId" = $1 AND token = $2 AND "expiresAt" > NOW()
         RETURNING token`,
        [tenantId, token]
      );
      if (verified.rowCount !== 1) throw new BillingBusyError();
      return callback(client);
    });

  try {
    return await work(transaction);
  } finally {
    try {
      await withBillingTransaction(async (client) => {
        await client.query(
          'DELETE FROM "BillingOperationLease" WHERE "tenantId" = $1 AND token = $2',
          [tenantId, token]
        );
      });
    } catch {
      // A database outage must not hide the original result; the lease expires.
      console.error("Unable to release billing operation lease.");
    }
  }
}
