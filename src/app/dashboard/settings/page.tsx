import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/prisma/db";
import { sessionCookieName, verifySessionToken } from "@/lib/auth";
import SettingsPanel from "./settings-panel";

export default async function SettingsPage({ searchParams }: {
  searchParams: Promise<{ tenantId?: string | string[] }>;
}) {
  const raw = (await searchParams).tenantId;
  const tenantId = typeof raw === "string" ? Number(raw) : NaN;
  if (!Number.isSafeInteger(tenantId) || tenantId <= 0 || tenantId > 2147483647) redirect("/dashboard/bookings");
  const token = (await cookies()).get(sessionCookieName)?.value;
  const userId = token ? await verifySessionToken(token) : null;
  if (!userId) redirect("/login");
  const member = await db.orm.public.Membership.where({ userId, tenantId }).first();
  if (!member) redirect("/dashboard/bookings");
  const workspace = await db.orm.public.Tenant.where({ id: tenantId }).first();
  if (!workspace) redirect("/dashboard/bookings");

  return <SettingsPanel key={tenantId} tenantId={tenantId} workspaceName={workspace.name} owner={member.role === "OWNER"} />;
}
