import { createClient } from "redis";

const TIMEOUT_MS = 250;
const COOLDOWN_MS = 2000;

/** @template T @param {Promise<T>} work @returns {Promise<T>} */
async function bounded(work) {
  let timer;
  try {
    return await Promise.race([
      work,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Redis timeout")), TIMEOUT_MS); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** @param {string|undefined} url @returns {import("./settings-cache.mjs").Cache & {close:()=>void}} */
export function createSettingsRedis(url) {
  /** @type {ReturnType<typeof createClient> | undefined} */
  let client;
  /** @type {Promise<unknown> | undefined} */
  let connecting;
  let retryAt = 0;

  /** @param {(connection:ReturnType<typeof createClient>)=>Promise<any>} command */
  async function run(command) {
    if (!url || Date.now() < retryAt) throw new Error("Redis unavailable");
    let current;
    try {
      if (!client) {
        client = createClient({
          url,
          disableOfflineQueue: true,
          socket: { connectTimeout: TIMEOUT_MS, reconnectStrategy: false },
        });
        // node-redis emits errors; never expose connection credentials to logs.
        client.on("error", () => {});
        connecting = client.connect();
      }
      current = client;
      if (!current.isReady && connecting) await bounded(connecting);
      if (!current.isReady) throw new Error("Redis not ready");
      return await bounded(command(current));
    } catch (error) {
      // Close timed-out commands instead of allowing an unbounded offline queue.
      if (current === client || !current) {
        try { client?.destroy(); } catch { /* already closed */ }
        connecting = undefined;
        client = undefined;
        retryAt = Date.now() + COOLDOWN_MS;
      }
      throw error;
    }
  }

  return {
    get: (key) => run((c) => c.get(key)),
    set: (key, value, ttl) => run((c) => c.set(key, value, { EX: ttl })),
    del: (key) => run((c) => c.del(key)),
    close() {
      try { client?.destroy(); } catch { /* already closed */ }
      client = undefined;
      connecting = undefined;
    },
  };
}
