
BEGIN;

CREATE TABLE IF NOT EXISTS "PasswordResetToken" (
    id SERIAL PRIMARY KEY,
    "userId" INTEGER NOT NULL
        REFERENCES "User"(id) ON DELETE CASCADE,
    "tokenHash" TEXT NOT NULL UNIQUE,
    "expiresAt" TIMESTAMPTZ NOT NULL,
    "usedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS password_reset_user_idx
ON "PasswordResetToken" ("userId");

ALTER TABLE "User"
ADD COLUMN IF NOT EXISTS "sessionVersion"
INTEGER NOT NULL DEFAULT 0;

REVOKE ALL ON "PasswordResetToken" FROM PUBLIC;
REVOKE ALL ON "PasswordResetToken" FROM ansync_app;

COMMIT;