import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { test } from "node:test";
import { createSettingsService, defaults, settingsKey, settingsSchema, SETTINGS_TTL_SECONDS } from "../src/lib/settings-cache.mjs";
import { createSettingsRedis } from "../src/lib/settings-redis.mjs";

const weekly = { ...defaults, calendarView: "timeGridWeek", firstDay: 1, showWeekends: false };
const daily = { ...defaults, calendarView: "timeGridDay" };
function fixture() {
  const rows = new Map(), cacheRows = new Map();
  let down = false, reads = 0;
  const store = {
    async getRevision(id) { return rows.get(id)?.revision ?? "default"; },
    async read(id) { reads++; return rows.get(id) ?? { settings: defaults, revision: "default", updatedAt: null }; },
    async save(id, settings, expected) {
      if ((rows.get(id)?.revision ?? "default") !== expected) return null;
      const row = { settings, revision: randomUUID(), updatedAt: new Date().toISOString() };
      rows.set(id, row);
      return row;
    },
  };
  const cache = {
    async get(key) { if (down) throw Error("offline"); return cacheRows.get(key) ?? null; },
    async set(key, value, ttl) { if (down) throw Error("offline"); assert.equal(ttl, SETTINGS_TTL_SECONDS); cacheRows.set(key, value); },
    async del(key) { if (down) throw Error("offline"); cacheRows.delete(key); },
  };
  return { store, cache, cacheRows, outage: (value) => { down = value; }, reads: () => reads,
    service: createSettingsService(store, cache) };
}

test("cold miss populates a TTL key; warm hit avoids full settings read", async () => {
  const f = fixture();
  assert.equal((await f.service.read(1)).cacheStatus, "MISS");
  assert.equal((await f.service.read(1)).cacheStatus, "HIT");
  assert.equal(f.reads(), 1);
});

test("save invalidates old key and primes the committed revision", async () => {
  const f = fixture();
  await f.service.read(1);
  const saved = await f.service.save(1, weekly, "default");
  assert.equal(saved.cacheStatus, "REFRESHED");
  assert.equal(f.cacheRows.has(settingsKey(1, "default")), false);
  assert.deepEqual((await f.service.read(1)).settings, weekly);
  assert.equal((await f.service.read(1)).cacheStatus, "HIT");
});

test("tenant keys and values are isolated", async () => {
  const f = fixture();
  await f.service.save(1, weekly, "default");
  assert.deepEqual((await f.service.read(2)).settings, defaults);
  await f.service.save(2, daily, "default");
  assert.deepEqual((await f.service.read(1)).settings, weekly);
  assert.deepEqual((await f.service.read(2)).settings, daily);
});

test("outage preserves reads and writes; stale keys surviving recovery are ignored", async () => {
  const f = fixture();
  const before = await f.service.read(1);
  f.outage(true);
  assert.equal((await f.service.read(1)).cacheStatus, "BYPASS");
  const saved = await f.service.save(1, weekly, before.revision);
  assert.equal(saved.cacheStatus, "BYPASS");
  assert.deepEqual((await f.service.read(1)).settings, weekly);
  assert.ok(f.cacheRows.has(settingsKey(1, before.revision)));
  f.outage(false);
  assert.equal((await f.service.read(1)).cacheStatus, "MISS");
  assert.deepEqual((await f.service.read(1)).settings, weekly);
  assert.equal((await f.service.read(1)).cacheStatus, "HIT");
});

test("concurrent editors cannot overwrite newer settings", async () => {
  const f = fixture();
  const writes = await Promise.all([
    f.service.save(1, daily, "default"), f.service.save(1, weekly, "default"),
  ]);
  assert.equal(writes.filter(Boolean).length, 1);
  const winner = writes.find(Boolean);
  assert.equal(await f.service.save(1, weekly, "default"), null);
  assert.deepEqual((await f.service.read(1)).settings, winner.settings);
});

test("a delayed cache fill cannot publish outdated data as the current revision", async () => {
  const f = fixture();
  let unblock, entered;
  const gate = new Promise((resolve) => { unblock = resolve; });
  const ready = new Promise((resolve) => { entered = resolve; });
  const delayedCache = { ...f.cache, async set(key, value, ttl) {
    if (key === settingsKey(1, "default")) { entered(); await gate; }
    return f.cache.set(key, value, ttl);
  } };
  const reader = createSettingsService(f.store, delayedCache);
  const pending = reader.read(1);
  await ready;
  await f.service.save(1, weekly, "default");
  unblock();
  await pending;
  assert.deepEqual((await f.service.read(1)).settings, weekly);
});

test("malformed cached JSON and mismatched revisions are repaired", async () => {
  const f = fixture();
  f.cacheRows.set(settingsKey(1, "default"), "invalid-json");
  assert.equal((await f.service.read(1)).cacheStatus, "MISS");
  f.cacheRows.set(settingsKey(1, "default"), JSON.stringify({ settings: daily, revision: randomUUID(), updatedAt: null }));
  assert.deepEqual((await f.service.read(1)).settings, defaults);
  assert.equal((await f.service.read(1)).cacheStatus, "HIT");
});

test("validation rejects unexpected fields and invalid calendar settings", () => {
  assert.equal(settingsSchema.safeParse(weekly).success, true);
  for (const invalid of [{ ...weekly, firstDay: 3 }, { ...weekly, showWeekends: "false" }, { ...weekly, calendarView: "unknown" }, { ...weekly, tenantId: 2 }]) {
    assert.equal(settingsSchema.safeParse(invalid).success, false);
  }
});

test("a PostgreSQL failure is not hidden by a cache hit", async () => {
  const f = fixture();
  await f.service.read(1);
  const broken = createSettingsService({ ...f.store, async getRevision() { throw Error("database unavailable"); } }, f.cache);
  await assert.rejects(broken.read(1), /database unavailable/);
});

test("Redis adapter fails fast when a server accepts TCP but never replies", async (t) => {
  const sockets = new Set();
  const server = createServer((socket) => { sockets.add(socket); socket.on("error", () => {}); });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => server.close(resolve));
  });
  const f = fixture();
  const cache = createSettingsRedis(`redis://127.0.0.1:${server.address().port}`);
  const service = createSettingsService(f.store, cache);
  const start = Date.now();
  assert.equal((await service.read(1)).cacheStatus, "BYPASS");
  assert.ok(Date.now() - start < 1500, "Redis should not delay DB fallback indefinitely");
  assert.equal((await service.save(1, weekly, "default")).cacheStatus, "BYPASS");
});
