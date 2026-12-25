import "server-only";
import { Client } from "pg";
import { createClient } from "redis";
import { evaluateHealth } from "./health.mjs";

async function databaseCheck(url: string | undefined, tenant = false) {
  if (!url) return false;
  const client = new Client({ connectionString: url, connectionTimeoutMillis: 1500,
    query_timeout: 1500, statement_timeout: 1200 });
  client.on("error", () => {});
  try {
    await client.connect();
    const result = await client.query(tenant
      ? `SELECT current_user = 'ansync_app'
           AND row_security_active('public."Booking"'::regclass)
           AND row_security_active('public."TenantSettings"'::regclass)
           AND has_table_privilege(current_user,'public."Booking"','SELECT')
           AND has_table_privilege(current_user,'public."TenantSettings"','SELECT') AS ok`
      : `SELECT to_regclass('public."User"') IS NOT NULL
           AND to_regclass('public."Tenant"') IS NOT NULL
           AND to_regclass('public."Membership"') IS NOT NULL
           AND to_regclass('public."Service"') IS NOT NULL
           AND to_regclass('public."Booking"') IS NOT NULL
           AND to_regclass('public."BookingIdempotency"') IS NOT NULL
           AND to_regclass('public."PasswordResetToken"') IS NOT NULL
           AND to_regclass('public."Invoice"') IS NOT NULL
           AND to_regclass('public."StripeWebhookEvent"') IS NOT NULL
           AND to_regclass('public."Subscription"') IS NOT NULL
           AND to_regclass('public."BillingOperationLease"') IS NOT NULL
           AND to_regclass('public."BookingNote"') IS NOT NULL
           AND to_regclass('public."TenantSettings"') IS NOT NULL AS ok`);
    return result.rows[0]?.ok === true;
  } finally {
    await client.end().catch(() => {});
  }
}

async function redisCheck() {
  if (!process.env.REDIS_URL) return false;
  const client = createClient({ url: process.env.REDIS_URL, disableOfflineQueue: true,
    socket: { connectTimeout: 1000, reconnectStrategy: false } });
  client.on("error", () => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const operation = (async () => {
      await client.connect();
      return await client.ping() === "PONG";
    })();
    return await Promise.race([
      operation,
      new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), 1500); }),
    ]);
  } finally {
    clearTimeout(timer);
    if (client.isOpen) client.destroy();
  }
}

async function realtimeCheck() {
  const response = await fetch(process.env.REALTIME_HEALTH_URL ?? "http://127.0.0.1:3001/health", {
    cache: "no-store", signal: AbortSignal.timeout(1500),
  });
  return response.ok;
}

export function readiness() {
  return evaluateHealth({
    database: () => databaseCheck(process.env.DATABASE_URL),
    tenantDatabase: () => databaseCheck(process.env.TENANT_DATABASE_URL, true),
    redis: redisCheck,
    realtime: realtimeCheck,
  });
}
