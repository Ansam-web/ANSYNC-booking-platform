-- Week 5: PostgreSQL is authoritative; a new revision makes old cache keys obsolete.
BEGIN;

CREATE TABLE IF NOT EXISTS "TenantSettings" (
    "tenantId" INTEGER PRIMARY KEY REFERENCES "Tenant"(id) ON DELETE CASCADE,
    "calendarView" TEXT NOT NULL DEFAULT 'dayGridMonth'
        CHECK ("calendarView" IN ('dayGridMonth', 'timeGridWeek', 'timeGridDay')),
    "firstDay" INTEGER NOT NULL DEFAULT 0 CHECK ("firstDay" IN (0, 1, 6)),
    "showWeekends" BOOLEAN NOT NULL DEFAULT TRUE,
    revision UUID NOT NULL DEFAULT gen_random_uuid(),
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION tenant_settings_revision() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.revision := gen_random_uuid();
    NEW."updatedAt" := NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tenant_settings_revision_trigger ON "TenantSettings";
CREATE TRIGGER tenant_settings_revision_trigger
BEFORE UPDATE ON "TenantSettings"
FOR EACH ROW EXECUTE FUNCTION tenant_settings_revision();

ALTER TABLE "TenantSettings" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_settings_isolation ON "TenantSettings";
CREATE POLICY tenant_settings_isolation ON "TenantSettings"
FOR ALL TO ansync_app
USING ("tenantId" = NULLIF(current_setting('app.current_tenant_id', true), '')::integer)
WITH CHECK ("tenantId" = NULLIF(current_setting('app.current_tenant_id', true), '')::integer);

REVOKE ALL ON "TenantSettings" FROM PUBLIC, ansync_app;
GRANT SELECT, INSERT, UPDATE ON "TenantSettings" TO ansync_app;
COMMIT;
