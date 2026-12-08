import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/prisma/db";
import { withTenant } from "@/lib/tenant-db";
import { sessionCookieName, verifySessionToken } from "@/lib/auth";
import ServicesPanel, { type Service } from "./services-panel";

export default async function ServicesPage({
  searchParams,
}: {
  searchParams: Promise<{ tenantId?: string | string[] }>;
}) {
  const rawTenant = (await searchParams).tenantId;
  const tenantId = typeof rawTenant === "string" ? Number(rawTenant) : NaN;
  if (!Number.isSafeInteger(tenantId) || tenantId <= 0 || tenantId > 2147483647) {
    redirect("/dashboard/bookings");
  }

  const token = (await cookies()).get(sessionCookieName)?.value;
  const userId = token ? await verifySessionToken(token) : null;
  if (!userId) redirect("/login");

  const membership = await db.orm.public.Membership.where({ userId, tenantId }).first();
  if (!membership) redirect("/dashboard/bookings");

  const workspace = await db.orm.public.Tenant.where({ id: tenantId }).first();
  if (!workspace) redirect("/dashboard/bookings");

  const services = await withTenant(tenantId, async (client) => {
    const result = await client.query<Service>(
      `SELECT id, name, description, duration, price
       FROM "Service" WHERE "tenantId" = $1 ORDER BY name ASC`,
      [tenantId]
    );
    return result.rows;
  });

  return <ServicesPanel key={tenantId} tenantId={tenantId} workspaceName={workspace.name} owner={membership.role === "OWNER"} initialServices={services} />;
}
