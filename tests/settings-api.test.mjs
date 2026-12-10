// Local HTTP acceptance test. Start ANSYNC first; requires an applied Week 5 migration.
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Pool } from "pg";
import { SignJWT } from "jose";

test("settings API authenticates and authorizes before cache access", async (t) => {
  const { DATABASE_URL, SESSION_SECRET } = process.env;
  const origin = new URL(process.env.APP_URL || "http://localhost:3000");
  const local = (url) => ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);
  assert.ok(DATABASE_URL && SESSION_SECRET && local(DATABASE_URL) && local(origin) && origin.protocol === "http:",
    "Use a running local development app, database and session secret.");
  const pool = new Pool({ connectionString: DATABASE_URL });
  const tenants = [], users = [];
  const suffix = randomUUID();
  t.after(async () => {
    try {
      if (users.length) await pool.query('DELETE FROM "Membership" WHERE "userId" = ANY($1::integer[])', [users]);
      if (tenants.length) await pool.query('DELETE FROM "Tenant" WHERE id = ANY($1::integer[])', [tenants]);
      if (users.length) await pool.query('DELETE FROM "User" WHERE id = ANY($1::integer[])', [users]);
    } finally { await pool.end(); }
  });

  for (const role of ["owner", "member"]) {
    const tenant = await pool.query('INSERT INTO "Tenant" (name, slug) VALUES ($1, $2) RETURNING id',
      ["Settings API test", `settings-api-${role}-${suffix}`]);
    tenants.push(tenant.rows[0].id);
    const user = await pool.query('INSERT INTO "User" (name, email, "passwordHash") VALUES ($1, $2, $3) RETURNING id, "sessionVersion"',
      ["Settings API test", `settings-api-${role}-${suffix}@example.test`, "not-a-login-password"]);
    users.push(user.rows[0].id);
    assert.equal(user.rows[0].sessionVersion, 0);
  }
  const [a, b] = tenants;
  const [owner, member] = users;
  await pool.query('INSERT INTO "Membership" ("tenantId", "userId", role) VALUES ($1,$2,\'OWNER\'),($1,$3,\'MEMBER\')', [a, owner, member]);
  async function cookie(id) {
    return "ansync_session=" + await new SignJWT({ userId: id, sessionVersion: 0 })
      .setProtectedHeader({ alg: "HS256" }).setExpirationTime("5m")
      .sign(new TextEncoder().encode(SESSION_SECRET));
  }
  const ownerCookie = await cookie(owner), memberCookie = await cookie(member);
  async function call(tenant, session, body) {
    const response = await fetch(new URL(`/api/settings?tenantId=${tenant}`, origin), {
      method: body ? "PATCH" : "GET",
      headers: { ...(session ? { cookie: session } : {}), ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    assert.match(response.headers.get("cache-control") || "", /no-store/);
    return [response.status, await response.json()];
  }
  const payload = { settings: { calendarView: "timeGridWeek", firstDay: 1, showWeekends: false }, expectedRevision: "default" };
  assert.equal((await call(a, null))[0], 401);
  assert.equal((await call(b, ownerCookie))[0], 403);
  assert.equal((await call(b, ownerCookie, payload))[0], 403);
  assert.equal((await call(a, memberCookie, payload))[0], 403);
  assert.equal((await call(a, ownerCookie, { ...payload, settings: { ...payload.settings, firstDay: 3 } }))[0], 400);
  assert.equal((await call(a, memberCookie))[0], 200);
  const [status, saved] = await call(a, ownerCookie, payload);
  assert.equal(status, 200);
  assert.ok(["REFRESHED", "BYPASS"].includes(saved.cacheStatus));
  assert.deepEqual((await call(a, memberCookie))[1].settings, payload.settings);
  assert.equal((await call(a, ownerCookie, payload))[0], 409);
  const page = await fetch(new URL(`/dashboard/settings?tenantId=${a}`, origin), { headers: { cookie: ownerCookie } });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Workspace settings/);
});
