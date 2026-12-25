import { readFile } from "node:fs/promises";
import pg from "pg";

const legacyFiles = [
  "week6-bootstrap.sql", "rls.sql", "week2-idempotency.sql",
  "password-reset.sql", "week3-billing.sql", "week4-collaboration.sql",
  "services-management.sql", "billing-operation-lease.sql", "week5-settings.sql",
];
const baseTables = ["Tenant", "User", "Membership", "Service", "Booking"];
const requiredTables = [...baseTables, "BookingIdempotency", "PasswordResetToken",
  "Subscription", "Invoice", "StripeWebhookEvent", "BookingNote",
  "BillingOperationLease", "TenantSettings"];

async function tables(client) {
  const result = await client.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
  return new Set(result.rows.map((row) => row.tablename));
}

// A full Week 5 database is never reinitialized or subjected to legacy DDL.
export async function bootstrapDatabase(client, tenantUrl) {
  const url = new URL(tenantUrl);
  if (decodeURIComponent(url.username) !== "ansync_app" || !url.password || decodeURIComponent(url.password) === "YOUR_APP_ROLE_PASSWORD") {
    throw new Error("TENANT_DATABASE_URL must use the restricted ansync_app role and a password.");
  }
  await client.query("BEGIN");
  try {
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query("SELECT pg_advisory_xact_lock(60606, 1)");
    const present = await tables(client);
    const existing = requiredTables.every((name) => present.has(name));
    if (!existing && present.size !== 0) {
      throw new Error("Database is partially initialized. Apply the missing Week 1–5 SQL before Week 6; no data was changed.");
    }
    const role = (await client.query(
      "SELECT rolcanlogin, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolreplication FROM pg_roles WHERE rolname = 'ansync_app'"
    )).rows[0];
    if (role && (!role.rolcanlogin || role.rolsuper || role.rolbypassrls || role.rolcreaterole || role.rolcreatedb || role.rolreplication)) {
      throw new Error("ansync_app is not a restricted login role.");
    }
    if (!role) {
      if (existing) throw new Error("Existing database is missing the restricted role.");
      // PostgreSQL does not allow bound parameters in CREATE ROLE. Quote on the server.
      const sql = (await client.query(
        "SELECT format('CREATE ROLE ansync_app LOGIN PASSWORD %L NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION', $1::text) AS command",
        [decodeURIComponent(url.password)]
      )).rows[0].command;
      await client.query(sql);
    }
    if (!existing) {
      for (const file of legacyFiles) {
        const sql = await readFile(new URL("../database/" + file, import.meta.url), "utf8");
        // Legacy migrations use standalone transaction wrappers; keep one atomic bootstrap.
        await client.query(sql.replace(/^\s*(BEGIN|COMMIT);\s*$/gim, ""));
      }
    }
    await client.query("COMMIT");
    return existing ? "existing" : "initialized";
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

export async function verifyTenantConnection(tenantUrl) {
  const client = new pg.Client({ connectionString: tenantUrl, connectionTimeoutMillis: 3000, query_timeout: 3000 });
  try {
    await client.connect();
    const check = await client.query(`SELECT current_user AS role,
      row_security_active('public."Booking"'::regclass) AS rls,
      row_security_active('public."TenantSettings"'::regclass) AS settings_rls,
      (has_table_privilege(current_user, 'public."Booking"', 'SELECT') AND
        has_table_privilege(current_user, 'public."Booking"', 'INSERT') AND
        has_table_privilege(current_user, 'public."Booking"', 'UPDATE') AND
        has_table_privilege(current_user, 'public."Booking"', 'DELETE')) AS bookings,
      (has_table_privilege(current_user, 'public."TenantSettings"', 'SELECT') AND
        has_table_privilege(current_user, 'public."TenantSettings"', 'INSERT') AND
        has_table_privilege(current_user, 'public."TenantSettings"', 'UPDATE')) AS settings`);
    const row = check.rows[0];
    if (row.role !== "ansync_app" || !row.rls || !row.settings_rls || !row.bookings || !row.settings) {
      throw new Error("Restricted role or tenant RLS verification failed.");
    }
  } finally {
    await client.end();
  }
}
