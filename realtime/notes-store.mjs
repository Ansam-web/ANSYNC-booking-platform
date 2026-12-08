import { jwtVerify } from "jose";
import pg from "pg";

export function createNotesStore({ databaseUrl, tenantDatabaseUrl, sessionSecret }) {
  if (!databaseUrl || !tenantDatabaseUrl || !sessionSecret || sessionSecret.length < 32) {
    throw new Error("DATABASE_URL, TENANT_DATABASE_URL and SESSION_SECRET are required.");
  }

  const admin = new pg.Pool({ connectionString: databaseUrl, max: 5 });
  const tenant = new pg.Pool({ connectionString: tenantDatabaseUrl, max: 10 });
  const secret = new TextEncoder().encode(sessionSecret);

  async function withTenant(tenantId, callback) {
    const client = await tenant.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.current_tenant_id', $1, true)", [String(tenantId)]);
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

  async function authorize(cookie, tenantId) {
    const token = cookie?.split(";").map((part) => part.trim())
      .find((part) => part.startsWith("ansync_session="))?.slice("ansync_session=".length);
    if (!token) return null;
    let payload;
    try {
      ({ payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] }));
    } catch {
      return null;
    }
    if (!Number.isSafeInteger(payload.userId) || payload.userId <= 0 ||
        !Number.isSafeInteger(payload.sessionVersion) || payload.sessionVersion < 0) {
      return null;
    }

    const result = await admin.query(
      `SELECT u.id, u.name FROM "User" u
       JOIN "Membership" m ON m."userId" = u.id
       WHERE u.id = $1 AND u."sessionVersion" = $2 AND m."tenantId" = $3`,
      [payload.userId, payload.sessionVersion, tenantId]
    );
    return result.rows[0] ?? null;
  }

  const fields = 'content, version, "updatedBy", "updatedAt"';

  async function read(tenantId, bookingId) {
    return withTenant(tenantId, async (client) => {
      await client.query(
        `INSERT INTO "BookingNote" ("bookingId", "tenantId")
         SELECT id, "tenantId" FROM "Booking"
         WHERE id = $1 AND "tenantId" = $2
         ON CONFLICT ("bookingId") DO NOTHING`,
        [bookingId, tenantId]
      );
      const result = await client.query(
        `SELECT ${fields} FROM "BookingNote"
         WHERE "bookingId" = $1 AND "tenantId" = $2`,
        [bookingId, tenantId]
      );
      return result.rows[0] ?? null;
    });
  }

  async function save(tenantId, bookingId, userId, content, expectedVersion) {
    return withTenant(tenantId, async (client) => {
      // The version comparison and write happen in a single SQL statement.
      const changed = await client.query(
        `UPDATE "BookingNote"
         SET content = $3, version = version + 1, "updatedBy" = $4, "updatedAt" = NOW()
         WHERE "bookingId" = $1 AND "tenantId" = $2 AND version = $5
         RETURNING ${fields}`,
        [bookingId, tenantId, content, userId, expectedVersion]
      );
      if (changed.rows[0]) return { ok: true, note: changed.rows[0] };

      const current = await client.query(
        `SELECT ${fields} FROM "BookingNote"
         WHERE "bookingId" = $1 AND "tenantId" = $2`,
        [bookingId, tenantId]
      );
      if (!current.rows[0]) return { ok: false, code: "NOT_FOUND" };
      return { ok: false, code: "CONFLICT", note: current.rows[0] };
    });
  }

  return { authorize, read, save, close: () => Promise.all([admin.end(), tenant.end()]) };
}
