// Requires the local development database, Week 5 SQL and Redis.
// Creates two temporary tenants and removes only its own test data and keys.
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Pool } from "pg";
import { createClient } from "redis";
import { createSettingsStore } from "../src/lib/settings-store.mjs";
import { createSettingsRedis } from "../src/lib/settings-redis.mjs";
import { createSettingsService, defaults, settingsKey } from "../src/lib/settings-cache.mjs";

test("real PostgreSQL RLS, Redis TTL, concurrency, invalidation, fallback and recovery", async (t) => {
  const { DATABASE_URL, TENANT_DATABASE_URL, REDIS_URL } = process.env;
  assert.ok(DATABASE_URL && TENANT_DATABASE_URL && REDIS_URL, "Configure the three local development URLs first.");
  for (const url of [DATABASE_URL, TENANT_DATABASE_URL, REDIS_URL]) {
    assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname),
      "Run only against local development databases and Redis.");
  }
  const admin = new Pool({ connectionString: DATABASE_URL });
  const app = new Pool({ connectionString: TENANT_DATABASE_URL });
  const namespace = `ansync:test:${randomUUID()}`;
  const ids = [];
  const inspect = createClient({ url: REDIS_URL, socket: { connectTimeout: 2000, reconnectStrategy: false } });
  inspect.on("error", () => {});
  const cache = createSettingsRedis(REDIS_URL);
  t.after(async () => {
    cache.close();
    try {
      if (inspect.isReady) {
        for await (const keys of inspect.scanIterator({ MATCH: `${namespace}:*` })) {
          if (keys.length) await inspect.del(keys);
        }
      }
    } finally {
      if (inspect.isOpen) inspect.destroy();
      try {
        if (ids.length) await admin.query('DELETE FROM "Tenant" WHERE id = ANY($1::integer[])', [ids]);
      } finally { await Promise.all([admin.end(), app.end()]); }
    }
  });

  await inspect.connect();
  for (let n = 0; n < 2; n++) {
    const result = await admin.query('INSERT INTO "Tenant" (name, slug) VALUES ($1, $2) RETURNING id', ["Week 5 test tenant", `settings-test-${randomUUID()}`]);
    ids.push(result.rows[0].id);
  }
  const [a, b] = ids;
  const withTenant = async (tenantId, callback) => {
    const c = await app.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.current_tenant_id', $1, true)", [String(tenantId)]);
      const result = await callback(c);
      await c.query("COMMIT");
      return result;
    } catch (err) { await c.query("ROLLBACK"); throw err; }
    finally { c.release(); }
  };
  const store = createSettingsStore(withTenant);
  const service = createSettingsService(store, cache, namespace);
  const weekly = { ...defaults, calendarView: "timeGridWeek", firstDay: 1, showWeekends: false };
  const daily = { ...defaults, calendarView: "timeGridDay" };

  assert.equal((await service.read(a)).cacheStatus, "MISS");
  assert.equal((await service.read(a)).cacheStatus, "HIT");
  const oldKey = settingsKey(a, "default", namespace);
  assert.ok(await inspect.ttl(oldKey) > 0);
  const first = await service.save(a, weekly, "default");
  assert.equal(first.cacheStatus, "REFRESHED");
  assert.equal(await inspect.exists(oldKey), 0);
  assert.deepEqual((await service.read(a)).settings, weekly);
  assert.deepEqual((await service.read(b)).settings, defaults);
  await service.save(b, daily, "default");

  // Querying a different tenant through a restricted connection exposes no rows.
  assert.equal(await withTenant(a, async (c) => (await c.query('SELECT * FROM "TenantSettings" WHERE "tenantId" = $1', [b])).rowCount), 0);
  assert.equal(await withTenant(a, async (c) => (await c.query('UPDATE "TenantSettings" SET "firstDay" = 6 WHERE "tenantId" = $1', [b])).rowCount), 0);

  const race = await Promise.all([service.save(a, daily, first.revision), service.save(a, weekly, first.revision)]);
  assert.equal(race.filter(Boolean).length, 1);
  const winner = race.find(Boolean);
  assert.equal((await service.read(a)).revision, winner.revision);
  // Simulate an outage while the old revision physically remains in real Redis.
  const unavailable = createSettingsRedis(undefined);
  const fallback = createSettingsService(store, unavailable, namespace);
  assert.equal((await fallback.read(a)).cacheStatus, "BYPASS");
  const saved = await fallback.save(a, weekly, winner.revision);
  assert.equal(saved.cacheStatus, "BYPASS");
  assert.equal(await inspect.exists(settingsKey(a, winner.revision, namespace)), 1);
  assert.equal((await service.read(a)).revision, saved.revision);
  assert.equal((await service.read(a)).cacheStatus, "HIT");
  assert.deepEqual((await service.read(b)).settings, daily);

  // Direct SQL updates also rotate the revision (trigger).
  await admin.query('UPDATE "TenantSettings" SET "firstDay" = 6 WHERE "tenantId" = $1', [a]);
  const latest = await service.read(a);
  assert.notEqual(latest.revision, saved.revision);
  assert.equal(latest.settings.firstDay, 6);
});
