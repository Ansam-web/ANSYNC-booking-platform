import { readFile } from "node:fs/promises";

const NAME = "booking_active_overlap_v6_idx";
const createSQL = await readFile(new URL("../database/week6-online-index.sql", import.meta.url), "utf8");

export async function indexState(client) {
  const result = await client.query(`
    SELECT i.indisvalid AS valid, i.indisready AS ready,
           i.indrelid = 'public."Booking"'::regclass AS correct_table,
           NOT i.indisunique AS nonunique,
           am.amname AS method,
           pg_get_expr(i.indpred, i.indrelid) AS predicate,
           ARRAY(SELECT pg_get_indexdef(i.indexrelid, n, true)
                 FROM generate_series(1, i.indnatts) n) AS columns
    FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
    JOIN pg_namespace ns ON ns.oid = c.relnamespace
    JOIN pg_am am ON am.oid = c.relam
    WHERE c.relname = $1 AND ns.nspname = 'public'`, [NAME]);
  return result.rows[0] ?? null;
}

function matches(state) {
  return state.correct_table && state.nonunique && state.method === "btree" &&
    state.predicate === "(status <> 'CANCELLED'::text)" &&
    state.columns.map((value) => value.replaceAll('"', '')).join(",") === "tenantId,serviceId,startTime,endTime";
}

// Dedicated autocommit connection. A session lock serializes migration runners,
// not application transactions. A cancelled concurrent build can leave an invalid index.
export async function migrateOnline(client) {
  await client.query("SET lock_timeout = '15s'");
  await client.query("SET statement_timeout = '10min'");
  const lock = await client.query("SELECT pg_try_advisory_lock(60606, 2) AS acquired");
  if (!lock.rows[0].acquired) throw new Error("Another Week 6 migration is running.");
  try {
    const before = await indexState(client);
    if (before && !matches(before)) throw new Error("Week 6 index name conflicts with a different index; inspect manually.");
    if (before?.valid && before.ready) return "already applied";
    if (before) await client.query("DROP INDEX CONCURRENTLY IF EXISTS public.booking_active_overlap_v6_idx");
    await client.query(createSQL);
    const after = await indexState(client);
    if (!after || !matches(after) || !after.valid || !after.ready) throw new Error("Week 6 index is not valid.");
    return "created";
  } finally {
    await client.query("SELECT pg_advisory_unlock(60606, 2)");
    await client.query("RESET lock_timeout");
    await client.query("RESET statement_timeout");
  }
}
