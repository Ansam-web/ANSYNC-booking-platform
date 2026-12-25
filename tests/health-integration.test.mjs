import "dotenv/config";
import { test } from "node:test";
import assert from "node:assert/strict";
const origin = new URL(process.env.APP_URL ?? "http://localhost:3000");
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname), "Run against local ANSYNC only.");

test("production HTTP liveness, readiness and not-found responses", async () => {
  const live = await fetch(new URL("/api/health/live", origin));
  assert.equal(live.status, 200);
  assert.deepEqual(await live.json(), { status: "alive" });
  assert.match(live.headers.get("cache-control") ?? "", /no-store/);
  for (const path of ["/api/health", "/api/health/ready"]) {
    const ready = await fetch(new URL(path, origin));
    assert.equal(ready.status, 200);
    const body = await ready.json();
    assert.deepEqual(body, { status: "healthy", checks: {
      database: "up", tenantDatabase: "up", redis: "up", realtime: "up",
    } });
  }
  const missing = await fetch(new URL("/week6-page-that-does-not-exist", origin));
  assert.equal(missing.status, 404);
  assert.match(await missing.text(), /Page not found/);
});
