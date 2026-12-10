import { defaults, snapshotSchema } from "./settings-cache.mjs";

const columns = '"calendarView", "firstDay", "showWeekends", revision, "updatedAt"';

/** @param {any} row */
function snapshot(row) {
  if (!row) return snapshotSchema.parse({ settings: defaults, revision: "default", updatedAt: null });
  return snapshotSchema.parse({
    settings: {
      calendarView: row.calendarView,
      firstDay: row.firstDay,
      showWeekends: row.showWeekends,
    },
    revision: row.revision,
    updatedAt: new Date(row.updatedAt).toISOString(),
  });
}

/**
 * Each operation uses the restricted tenant transaction; save resolves only after commit.
 * @param {(id:number, callback:(client:import("pg").PoolClient)=>Promise<any>)=>Promise<any>} withTenant
 * @returns {import("./settings-cache.mjs").Store}
 */
export function createSettingsStore(withTenant) {
  return {
    getRevision: (id) => withTenant(id, async (client) => {
      const result = await client.query('SELECT revision FROM "TenantSettings" WHERE "tenantId" = $1', [id]);
      return result.rows[0]?.revision ?? "default";
    }),
    read: (id) => withTenant(id, async (client) => {
      const result = await client.query(`SELECT ${columns} FROM "TenantSettings" WHERE "tenantId" = $1`, [id]);
      return snapshot(result.rows[0]);
    }),
    save: (id, settings, revision) => withTenant(id, async (client) => {
      const values = [id, settings.calendarView, settings.firstDay, settings.showWeekends];
      const result = revision === "default"
        ? await client.query(`INSERT INTO "TenantSettings" ("tenantId", "calendarView", "firstDay", "showWeekends")
          VALUES ($1, $2, $3, $4) ON CONFLICT ("tenantId") DO NOTHING RETURNING ${columns}`, values)
        : await client.query(`UPDATE "TenantSettings" SET "calendarView" = $2, "firstDay" = $3, "showWeekends" = $4
          WHERE "tenantId" = $1 AND revision = $5::uuid RETURNING ${columns}`, [...values, revision]);
      return result.rows[0] ? snapshot(result.rows[0]) : null;
    }),
  };
}
