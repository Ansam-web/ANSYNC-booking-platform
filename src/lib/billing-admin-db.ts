
import "server-only";
import { Pool, type PoolClient } from "pg";
import { getServerEnv } from "@/lib/env";

const globalForBilling = globalThis as typeof globalThis & {
  billingPool?: Pool;
};

function getBillingPool(): Pool {
  if (!globalForBilling.billingPool) {
    globalForBilling.billingPool = new Pool({
      connectionString: getServerEnv().DATABASE_URL,
      max: 5,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30000,
    });
  }

  return globalForBilling.billingPool;
}

export async function withBillingTransaction<T>(
  callback: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await getBillingPool().connect();

  try {
    await client.query("BEGIN");

    const result = await callback(client);

    await client.query("COMMIT");

    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}