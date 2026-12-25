import "dotenv/config";
import pg from "pg";
import { bootstrapDatabase, verifyTenantConnection } from "./bootstrap-db.mjs";
import { migrateOnline } from "./online-migration.mjs";

const { DATABASE_URL, TENANT_DATABASE_URL } = process.env;
if (!DATABASE_URL || !TENANT_DATABASE_URL) throw new Error("Configure DATABASE_URL and TENANT_DATABASE_URL first.");
const client = new pg.Client({ connectionString: DATABASE_URL, connectionTimeoutMillis: 5000 });
try {
  await client.connect();
  console.log("Database:", await bootstrapDatabase(client, TENANT_DATABASE_URL));
  await verifyTenantConnection(TENANT_DATABASE_URL);
  console.log("Week 6 online index:", await migrateOnline(client));
} catch (error) {
  // Avoid logging connection strings or SQL containing credentials.
  console.error("Migration failed:", error.code ?? "CHECK_CONFIGURATION", error.code ? "Check database permissions and schema." : error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
