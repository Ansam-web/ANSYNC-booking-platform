import "server-only";
import { withTenant } from "./tenant-db";
import { createSettingsService } from "./settings-cache.mjs";
import { createSettingsStore } from "./settings-store.mjs";
import { createSettingsRedis } from "./settings-redis.mjs";

const globals = globalThis as unknown as {
  ansyncSettingsService?: ReturnType<typeof createSettingsService>;
};

export const tenantSettings = globals.ansyncSettingsService ??= createSettingsService(
  createSettingsStore(withTenant),
  createSettingsRedis(process.env.REDIS_URL),
  process.env.REDIS_SETTINGS_NAMESPACE || "ansync:local"
);
