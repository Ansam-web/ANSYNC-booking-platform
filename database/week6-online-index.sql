-- Online additive migration. Do not run inside BEGIN/COMMIT.
-- Supports the existing booking overlap checks (POST and PATCH).
CREATE INDEX CONCURRENTLY IF NOT EXISTS booking_active_overlap_v6_idx
ON public."Booking" ("tenantId", "serviceId", "startTime", "endTime")
WHERE status <> 'CANCELLED';
