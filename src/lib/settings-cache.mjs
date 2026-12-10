// Cache-aside with immutable revision keys. DB reads are authoritative.
// No Redis call is required for correctness; old revisions expire by TTL.
import { z } from "zod";

export const settingsSchema = z.object({
  calendarView: z.enum(["dayGridMonth", "timeGridWeek", "timeGridDay"]),
  firstDay: z.union([z.literal(0), z.literal(1), z.literal(6)]),
  showWeekends: z.boolean(),
}).strict();
export const revisionSchema = z.union([z.literal("default"), z.uuid()]);
export const snapshotSchema = z.object({
  settings: settingsSchema,
  revision: revisionSchema,
  updatedAt: z.string().nullable(),
}).strict();

export const defaults = Object.freeze({
  calendarView: "dayGridMonth",
  firstDay: 0,
  showWeekends: true,
});

export const SETTINGS_TTL_SECONDS = 300;

/** @typedef {z.infer<typeof settingsSchema>} Settings */
/** @typedef {z.infer<typeof snapshotSchema>} Snapshot */
/** @typedef {"HIT" | "MISS" | "BYPASS" | "REFRESHED"} CacheStatus */
/** @typedef {{getRevision: (id:number)=>Promise<string>, read: (id:number)=>Promise<Snapshot>, save: (id:number, settings:Settings, revision:string)=>Promise<Snapshot|null>}} Store */
/** @typedef {{get: (key:string)=>Promise<string|null>, set: (key:string, value:string, ttl:number)=>Promise<unknown>, del: (key:string)=>Promise<unknown>}} Cache */
/** @typedef {Snapshot & {cacheStatus: CacheStatus}} SettingsResult */

export function settingsKey(tenantId, revision, namespace = "ansync:local") {
  if (!Number.isSafeInteger(tenantId) || tenantId <= 0) throw new Error("Invalid tenant");
  return `${namespace}:settings:v1:${tenantId}:${revisionSchema.parse(revision)}`;
}

/** @param {Store} store @param {Cache} cache @param {string} [namespace] */
export function createSettingsService(store, cache, namespace) {
  const key = (/** @type {number} */ id, /** @type {string} */ revision) =>
    settingsKey(id, revision, namespace);

  return {
    /** @returns {Promise<SettingsResult>} */
    async read(/** @type {number} */ tenantId) {
      // The narrow, indexed revision query prevents stale reads even if DEL fails.
      const revision = await store.getRevision(tenantId);
      try {
        const raw = await cache.get(key(tenantId, revision));
        if (raw !== null) {
          const parsed = snapshotSchema.safeParse(JSON.parse(raw));
          if (parsed.success && parsed.data.revision === revision) {
            return { ...parsed.data, cacheStatus: "HIT" };
          }
        }
      } catch {
        // Corrupt or unavailable cache: read the DB; never return cached stale data.
      }

      const snapshot = await store.read(tenantId);
      try {
        // Use the snapshot's revision, not the earlier lookup (a write may have raced).
        await cache.set(key(tenantId, snapshot.revision), JSON.stringify(snapshot), SETTINGS_TTL_SECONDS);
        return { ...snapshot, cacheStatus: "MISS" };
      } catch {
        return { ...snapshot, cacheStatus: "BYPASS" };
      }
    },

    /** @returns {Promise<SettingsResult|null>} */
    async save(/** @type {number} */ tenantId, /** @type {Settings} */ settings, /** @type {string} */ expectedRevision) {
      // Commit before attempting Redis. A conflicting editor must reload.
      const snapshot = await store.save(tenantId, settings, expectedRevision);
      if (!snapshot) return null;
      const results = await Promise.allSettled([
        cache.del(key(tenantId, expectedRevision)),
        cache.set(key(tenantId, snapshot.revision), JSON.stringify(snapshot), SETTINGS_TTL_SECONDS),
      ]);
      return {
        ...snapshot,
        cacheStatus: results.every((result) => result.status === "fulfilled") ? "REFRESHED" : "BYPASS",
      };
    },
  };
}
