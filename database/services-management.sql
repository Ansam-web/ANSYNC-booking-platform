-- Service writes use ansync_app and the existing tenant isolation policy.
-- The table already has SELECT, INSERT, UPDATE and DELETE grants.
BEGIN;
GRANT USAGE ON SEQUENCE public."Service_id_seq" TO ansync_app;
COMMIT;
