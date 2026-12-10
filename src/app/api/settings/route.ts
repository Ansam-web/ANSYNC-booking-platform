import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/prisma/db";
import { sessionCookieName, verifySessionToken } from "@/lib/auth";
import { revisionSchema, settingsSchema } from "@/lib/settings-cache.mjs";
import { tenantSettings } from "@/lib/tenant-settings";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };
const idSchema = z.coerce.number().int().positive().max(2147483647);
const updateSchema = z.object({ settings: settingsSchema, expectedRevision: revisionSchema }).strict();

function fail(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status, headers });
}

async function handle(request: Request, write: boolean) {
  try {
    const token = (await cookies()).get(sessionCookieName)?.value;
    const userId = token ? await verifySessionToken(token) : null;
    if (!userId) return fail(401, "UNAUTHORIZED", "Please sign in first.");
    const parsed = idSchema.safeParse(new URL(request.url).searchParams.get("tenantId"));
    if (!parsed.success) return fail(400, "VALIDATION_ERROR", "Invalid workspace ID.");
    const tenantId = parsed.data;
    const membership = await db.orm.public.Membership.where({ userId, tenantId }).first();
    if (!membership || (write && membership.role !== "OWNER")) {
      return fail(403, "FORBIDDEN", write ? "Only workspace owners can change settings." : "Workspace access denied.");
    }

    if (!write) return NextResponse.json(await tenantSettings.read(tenantId), { headers });

    const update = updateSchema.safeParse(await request.json().catch(() => null));
    if (!update.success) return fail(400, "VALIDATION_ERROR", "Invalid settings or revision.");
    const result = await tenantSettings.save(tenantId, update.data.settings, update.data.expectedRevision);
    if (!result) return fail(409, "SETTINGS_CONFLICT", "Settings were changed elsewhere. Reload before saving.");
    return NextResponse.json(result, { headers });
  } catch (error) {
    console.error("Tenant settings request failed:", error);
    return fail(500, "INTERNAL_SERVER_ERROR", "Unable to access settings. Please retry.");
  }
}

export const GET = (request: Request) => handle(request, false);
export const PATCH = (request: Request) => handle(request, true);
