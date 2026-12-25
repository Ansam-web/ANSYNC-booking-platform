// Aggregate independent checks. Redis/realtime failures are degraded, not a
// reason to take booking and settings (PostgreSQL fallback) offline.
/** @param {Record<"database"|"tenantDatabase"|"redis"|"realtime", () => Promise<boolean>>} probes */
export async function evaluateHealth(probes) {
  const names = /** @type {const} */ (["database", "tenantDatabase", "redis", "realtime"]);
  const results = await Promise.all(names.map(async (name) => {
    try { return [name, await probes[name]() ? "up" : "down"]; }
    catch { return [name, "down"]; }
  }));
  const checks = Object.fromEntries(results);
  const ready = checks.database === "up" && checks.tenantDatabase === "up";
  const status = !ready ? "unavailable" : Object.values(checks).every((v) => v === "up") ? "healthy" : "degraded";
  return { statusCode: ready ? 200 : 503, body: { status, checks } };
}
