
import { Pool } from "pg";
import { getServerEnv } from "@/lib/env";

const globalForResetDb = globalThis as unknown as {
  passwordResetPool?: Pool;
};

export const passwordResetDb =
  globalForResetDb.passwordResetPool ??
  new Pool({
    connectionString: getServerEnv().DATABASE_URL,
    max: 5,
  });

if (process.env.NODE_ENV !== "production") {
  globalForResetDb.passwordResetPool = passwordResetDb;
}