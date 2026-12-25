-- Initial schema for a completely empty database, matching the Week 1 contract.
-- bootstrap-db.mjs applies this and the existing Week 1–5 SQL atomically.
CREATE TABLE public."Tenant" (
  id serial PRIMARY KEY, name text NOT NULL, slug text NOT NULL UNIQUE,
  "createdAt" timestamptz(3) NOT NULL DEFAULT now()
);
CREATE TABLE public."User" (
  id serial PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE,
  "passwordHash" text NOT NULL, "createdAt" timestamptz(3) NOT NULL DEFAULT now()
);
CREATE TABLE public."Membership" (
  id serial PRIMARY KEY, "tenantId" integer NOT NULL REFERENCES public."Tenant"(id),
  "userId" integer NOT NULL REFERENCES public."User"(id), role text NOT NULL DEFAULT 'MEMBER',
  UNIQUE ("tenantId", "userId")
);
CREATE TABLE public."Service" (
  id serial PRIMARY KEY, "tenantId" integer NOT NULL REFERENCES public."Tenant"(id),
  name text NOT NULL, description text, duration integer NOT NULL, price double precision,
  UNIQUE (id, "tenantId")
);
CREATE TABLE public."Booking" (
  id serial PRIMARY KEY, "tenantId" integer NOT NULL REFERENCES public."Tenant"(id),
  "userId" integer NOT NULL REFERENCES public."User"(id),
  "serviceId" integer NOT NULL, "startTime" timestamptz(3) NOT NULL,
  "endTime" timestamptz(3) NOT NULL, status text NOT NULL DEFAULT 'PENDING',
  "createdAt" timestamptz(3) NOT NULL DEFAULT now(),
  FOREIGN KEY ("serviceId", "tenantId") REFERENCES public."Service"(id, "tenantId")
);
CREATE INDEX "Booking_serviceId_tenantId_idx_ffe7aa22" ON public."Booking" ("serviceId", "tenantId");
CREATE INDEX "Booking_tenantId_idx_c93ed4f1" ON public."Booking" ("tenantId");
CREATE INDEX "Booking_tenantId_startTime_idx_2f2b0690" ON public."Booking" ("tenantId", "startTime");
CREATE INDEX "Booking_userId_idx_a489d58a" ON public."Booking" ("userId");
CREATE INDEX "Membership_tenantId_idx_c93ed4f1" ON public."Membership" ("tenantId");
CREATE INDEX "Membership_userId_idx_a489d58a" ON public."Membership" ("userId");
CREATE INDEX "Service_tenantId_idx_c93ed4f1" ON public."Service" ("tenantId");
GRANT USAGE ON SCHEMA public TO ansync_app;
GRANT SELECT ON public."Membership" TO ansync_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public."Service", public."Booking" TO ansync_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ansync_app;
