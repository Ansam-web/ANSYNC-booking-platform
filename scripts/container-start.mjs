// Compose uses the same local .env file as host development. Only rewrite
// loopback hosts inside containers; never change usernames or passwords.
for (const [key, host] of [
  ["DATABASE_URL", "postgres"],
  ["TENANT_DATABASE_URL", "postgres"],
  ["REDIS_URL", "redis"],
]) {
  if (!process.env[key]) {
    if (key === "REDIS_URL") continue;
    throw new Error(key + " is required.");
  }
  const url = new URL(process.env[key]);
  if (["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    url.hostname = host;
    process.env[key] = url.href;
  }
}
if (process.argv[2] === "app") {
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32 ||
      /^(REPLACE_WITH_|build-only-)/.test(process.env.SESSION_SECRET)) {
    throw new Error("Set a real random SESSION_SECRET in .env.");
  }
  process.env.HOSTNAME = "0.0.0.0";
  process.env.REALTIME_HEALTH_URL = "http://realtime:3001/health";
  await import("../server.js");
} else if (process.argv[2] === "realtime") {
  process.env.REALTIME_HOST = "0.0.0.0";
  process.env.REALTIME_PORT = "3001";
  await import("../realtime/server.mjs");
} else if (process.argv[2] === "migrate") {
  await import("./migrate.mjs");
} else {
  throw new Error("Unknown container mode.");
}
