import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID, createHmac } from "node:crypto";
import { test } from "node:test";
import pg from "pg";

const origin = new URL(process.env.APP_URL || "http://localhost:3000");
if (origin.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)) {
  throw new Error("Run this integration test against the local development server only.");
}
const secret = process.env.STRIPE_WEBHOOK_SECRET;
const databaseUrl = process.env.DATABASE_URL;
if (!secret || !databaseUrl) throw new Error("Configure the local .env before running billing tests.");
const database = new URL(databaseUrl);
if (!["localhost", "127.0.0.1", "[::1]"].includes(database.hostname)) {
  throw new Error("This test requires a local development PostgreSQL instance.");
}
const endpoint = new URL("/api/billing/webhook", origin);
const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });

function event() {
  return JSON.stringify({
    id: `evt_ansync_test_${randomUUID()}`,
    object: "event",
    created: Math.floor(Date.now() / 1000),
    livemode: false,
    type: "ansync.test",
    data: { object: {} },
  });
}

function sign(body, signingSecret = secret) {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", signingSecret).update(`${timestamp}.${body}`).digest("hex");
  return `t=${timestamp},v1=${signature}`;
}

async function send(body, signature) {
  const headers = { "content-type": "application/json" };
  if (signature) headers["stripe-signature"] = signature;
  const response = await fetch(endpoint, { method: "POST", headers, body });
  return { status: response.status, data: await response.json() };
}

async function count(id) {
  const result = await pool.query(
    'SELECT count(*)::integer AS count FROM "StripeWebhookEvent" WHERE "stripeEventId" = $1',
    [id]
  );
  return result.rows[0].count;
}

test("local Stripe webhook signature validation and atomic duplicate-event claim", async (t) => {
  const body = event();
  const id = JSON.parse(body).id;
  try {
    await t.test("missing signature is rejected without registering an event", async () => {
      assert.equal((await send(body)).status, 400);
      assert.equal(await count(id), 0);
    });

    await t.test("invalid signature and tampered payload are rejected", async () => {
      assert.equal((await send(body, sign(body, "invalid-test-secret"))).status, 400);
      assert.equal((await send(body + " ", sign(body))).status, 400);
      assert.equal(await count(id), 0);
    });

    await t.test("two concurrent valid deliveries claim a unique event exactly once", async () => {
      const responses = await Promise.all([send(body, sign(body)), send(body, sign(body))]);
      assert.deepEqual(responses.map((response) => response.status), [200, 200]);
      assert.equal(responses.filter((response) => response.data.ignored === true).length, 1);
      assert.equal(responses.filter((response) => response.data.duplicate === true).length, 1);
      assert.equal(await count(id), 1);
      const replay = await send(body, sign(body));
      assert.equal(replay.status, 200);
      assert.equal(replay.data.duplicate, true);
      assert.equal(await count(id), 1);
    });
  } finally {
    // Only the unique synthetic event created by this test is removed.
    try {
      await pool.query('DELETE FROM "StripeWebhookEvent" WHERE "stripeEventId" = $1', [id]);
    } finally {
      await pool.end();
    }
  }
});
