// Run only against a local PostgreSQL cluster. Seed a disposable database,
// not the application's database; test the exact Week 6 SQL and legacy schema.
import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { test } from "node:test";
import pg from "pg";
import { bootstrapDatabase, verifyTenantConnection } from "../scripts/bootstrap-db.mjs";
import { indexState, migrateOnline } from "../scripts/online-migration.mjs";

test("online migration preserves 100,000 bookings and concurrent tenant reads/writes", { timeout: 180000 }, async (t) => {
  const adminUrl = new URL(process.env.DATABASE_URL);
  const tenantUrl = new URL(process.env.TENANT_DATABASE_URL);
  for (const url of [adminUrl, tenantUrl]) {
    assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname), "Use a local PostgreSQL cluster.");
  }
  assert.equal(adminUrl.hostname, tenantUrl.hostname);
  assert.equal(adminUrl.port || "5432", tenantUrl.port || "5432");
  const name = "ansync_week6_test_" + randomBytes(8).toString("hex");
  const control = new pg.Client({ connectionString: adminUrl.href });
  const connections = [];
  let created = false;
  let online;
  let holder;
  t.after(async () => {
    if (holder) await holder.query("ROLLBACK").catch(() => {});
    if (online) await online.catch(() => {});
    await Promise.allSettled(connections.map((c) => c.end()));
    try { if (created) await control.query('DROP DATABASE "' + name + '" WITH (FORCE)'); }
    finally { await control.end(); }
  });
  await control.connect();
  assert.equal((await control.query("SELECT count(*)::int AS n FROM pg_roles WHERE rolname = 'ansync_app'")).rows[0].n, 1,
    "Initialize the development database with npm run db:migrate first.");
  await control.query('CREATE DATABASE "' + name + '"');
  created = true;
  adminUrl.pathname = "/" + name;
  tenantUrl.pathname = "/" + name;

  async function connect(url) {
    const client = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 3000 });
    await client.connect();
    connections.push(client);
    return client;
  }
  const seed = await connect(adminUrl);
  assert.equal(await bootstrapDatabase(seed, tenantUrl.href), "initialized");
  await verifyTenantConnection(tenantUrl.href);
  await seed.query(`
    INSERT INTO "Tenant" (name,slug) VALUES ('Test A','test-a'),('Test B','test-b');
    INSERT INTO "User" (name,email,"passwordHash") VALUES ('Synthetic User','week6@example.test','not-a-login-hash');
    INSERT INTO "Membership" ("tenantId","userId",role) VALUES (1,1,'OWNER'),(2,1,'OWNER');
    INSERT INTO "Service" ("tenantId",name,duration) VALUES (1,'Service A',30),(2,'Service B',30);
    INSERT INTO "Booking" ("tenantId","serviceId","userId","startTime","endTime",status)
      SELECT 1 + n % 2, 1 + n % 2, 1,
        TIMESTAMPTZ '2030-01-01' + n * INTERVAL '1 hour',
        TIMESTAMPTZ '2030-01-01' + n * INTERVAL '1 hour' + INTERVAL '30 minutes',
        CASE WHEN n % 10 = 0 THEN 'CANCELLED' ELSE 'PENDING' END
      FROM generate_series(1,100000) n;
    ANALYZE "Booking";
  `);
  const fingerprint = async () => (await seed.query(`SELECT count(*)::int AS count, sum(id)::text AS ids,
    sum(extract(epoch from "startTime"))::text AS starts FROM "Booking"`)).rows[0];
  const baseline = await fingerprint();
  assert.equal(baseline.count, 100000);

  // Hold an ordinary writer open to make concurrent-index progress observable.
  holder = await connect(adminUrl);
  await holder.query("BEGIN");
  await holder.query('UPDATE "Booking" SET status = status WHERE id = 1');
  const migration = await connect(adminUrl);
  const readerWriter = await connect(tenantUrl);
  await readerWriter.query("SET lock_timeout = '2s'");
  await readerWriter.query("SET statement_timeout = '5s'");
  const pid = (await migration.query("SELECT pg_backend_pid() AS pid")).rows[0].pid;
  let settled = false;
  const started = performance.now();
  online = migrateOnline(migration).finally(() => { settled = true; });
  // Attach a handler immediately; assert its outcome below.
  online.catch(() => {});
  let observed = false;
  for (let i = 0; i < 200 && !settled; i++) {
    const progress = await seed.query("SELECT phase FROM pg_stat_progress_create_index WHERE pid = $1", [pid]);
    if (progress.rows.length) { observed = true; break; }
    await sleep(25);
  }
  assert.ok(observed && !settled, "Observed CREATE INDEX CONCURRENTLY while another writer held a transaction.");

  async function probe() {
    const start = performance.now();
    await readerWriter.query("BEGIN");
    try {
      await readerWriter.query("SELECT set_config('app.current_tenant_id', '1', true)");
      assert.equal((await readerWriter.query('SELECT count(*)::int AS n FROM "Booking"')).rows[0].n, 50000);
      assert.equal((await readerWriter.query('SELECT count(*)::int AS n FROM "Booking" WHERE "tenantId"=2')).rows[0].n, 0);
      const inserted = await readerWriter.query(`INSERT INTO "Booking" ("tenantId","serviceId","userId","startTime","endTime")
        VALUES (1,1,1,'2050-01-01','2050-01-01 00:30') RETURNING id`);
      assert.equal((await readerWriter.query('DELETE FROM "Booking" WHERE id=$1', [inserted.rows[0].id])).rowCount, 1);
      await readerWriter.query("COMMIT");
    } catch (error) { await readerWriter.query("ROLLBACK"); throw error; }
    return performance.now() - start;
  }
  const duringMs = await probe();
  assert.equal(settled, false, "Read and write committed before the held writer released the migration.");
  await holder.query("COMMIT");
  let probes = 1;
  let peakMs = duringMs;
  while (!settled) {
    peakMs = Math.max(peakMs, await probe());
    probes++;
    await sleep(20);
  }
  assert.equal(await online, "created");
  const index = await indexState(seed);
  assert.ok(index.valid && index.ready);
  assert.deepEqual(await fingerprint(), baseline);
  assert.equal(await migrateOnline(migration), "already applied");
  await probe();
  console.log(JSON.stringify({ seededRows: baseline.count, finalRows: (await fingerprint()).count,
    concurrentSuccessfulReadWriteTransactions: probes, maxProbeMs: Math.round(peakMs),
    migrationMs: Math.round(performance.now() - started), indexValid: true, tenantIsolation: true,
    repeatMigration: "already applied" }));
});
