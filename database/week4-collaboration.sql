-- Week 4: versioned booking notes, isolated by workspace.
BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS booking_id_tenant_unique
ON "Booking" (id, "tenantId");

CREATE TABLE IF NOT EXISTS "BookingNote" (
    "bookingId" INTEGER PRIMARY KEY,
    "tenantId" INTEGER NOT NULL,
    content TEXT NOT NULL DEFAULT '' CHECK (char_length(content) <= 10000),
    version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
    "updatedBy" INTEGER REFERENCES "User"(id) ON DELETE SET NULL,
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    FOREIGN KEY ("bookingId", "tenantId")
        REFERENCES "Booking"(id, "tenantId") ON DELETE CASCADE
);

ALTER TABLE "BookingNote" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS booking_note_isolation ON "BookingNote";
CREATE POLICY booking_note_isolation ON "BookingNote"
FOR ALL TO ansync_app
USING ("tenantId" = NULLIF(
    current_setting('app.current_tenant_id', true), ''
)::integer)
WITH CHECK ("tenantId" = NULLIF(
    current_setting('app.current_tenant_id', true), ''
)::integer);

REVOKE ALL ON "BookingNote" FROM PUBLIC, ansync_app;
GRANT SELECT, INSERT, UPDATE ON "BookingNote" TO ansync_app;

COMMIT;
