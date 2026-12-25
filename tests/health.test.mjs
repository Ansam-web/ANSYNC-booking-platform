import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateHealth } from "../src/lib/health.mjs";
const up = async () => true;
const down = async () => false;
const healthy = { database: up, tenantDatabase: up, redis: up, realtime: up };
test("all healthy: readiness 200", async () => {
  const result = await evaluateHealth(healthy);
  assert.equal(result.statusCode, 200);
  assert.equal(result.body.status, "healthy");
  assert.ok(Object.values(result.body.checks).every((v) => v === "up"));
});
test("Redis outage: application remains available in degraded mode", async () => {
  const result = await evaluateHealth({ ...healthy, redis: down });
  assert.deepEqual(result, { statusCode: 200, body: { status: "degraded",
    checks: { database: "up", tenantDatabase: "up", redis: "down", realtime: "up" } } });
});
test("realtime outage: bookings remain available", async () => {
  const result = await evaluateHealth({ ...healthy, realtime: down });
  assert.equal(result.statusCode, 200);
  assert.equal(result.body.status, "degraded");
});
test("database or tenant role failure: readiness 503 without exposing errors", async () => {
  for (const dependency of ["database", "tenantDatabase"]) {
    const result = await evaluateHealth({ ...healthy, [dependency]: async () => { throw Error("private credentials"); } });
    assert.equal(result.statusCode, 503);
    assert.equal(result.body.status, "unavailable");
    assert.equal(result.body.checks[dependency], "down");
    assert.doesNotMatch(JSON.stringify(result), /private credentials/);
  }
});
