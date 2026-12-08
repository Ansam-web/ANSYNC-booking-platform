import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/prisma/db";
import { withTenant } from "@/lib/tenant-db";
import { sessionCookieName, verifySessionToken } from "@/lib/auth";

const idSchema = z.coerce.number().int().positive().max(2147483647);

const serviceSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).nullable(),
  duration: z.number().int().min(1).max(1440),
  price: z.number().min(0).max(1000000).nullable(),
}).strict();

type Mutation = "create" | "update" | "delete";

class ServiceError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

const errorResponse = (status: number, code: string, message: string) =>
  NextResponse.json({ error: { code, message } }, { status });

export async function mutateService(request: Request, action: Mutation, rawId?: string) {
  try {
    const token = (await cookies()).get(sessionCookieName)?.value;
    const userId = token ? await verifySessionToken(token) : null;
    if (!userId) return errorResponse(401, "UNAUTHORIZED", "Please sign in first.");

    const tenant = idSchema.safeParse(new URL(request.url).searchParams.get("tenantId"));
    const id = idSchema.safeParse(rawId);
    if (!tenant.success || (action !== "create" && !id.success)) {
      return errorResponse(400, "VALIDATION_ERROR", "A valid workspace and service ID are required.");
    }
    const tenantId = tenant.data;
    const membership = await db.orm.public.Membership.where({ userId, tenantId }).first();
    if (membership?.role !== "OWNER") {
      return errorResponse(403, "FORBIDDEN", "Only workspace owners can manage services.");
    }

    if (action === "delete") {
      if (!id.success) return errorResponse(400, "VALIDATION_ERROR", "Invalid service ID.");
      const serviceId = id.data;
      await withTenant(tenantId, async (client) => {
        const service = await client.query(
          'SELECT id FROM "Service" WHERE id = $1 AND "tenantId" = $2 FOR UPDATE',
          [serviceId, tenantId]
        );
        if (!service.rowCount) throw new ServiceError(404, "SERVICE_NOT_FOUND", "Service not found.");
        const linked = await client.query(
          'SELECT 1 FROM "Booking" WHERE "serviceId" = $1 AND "tenantId" = $2 LIMIT 1',
          [serviceId, tenantId]
        );
        if (linked.rowCount) {
          throw new ServiceError(409, "SERVICE_IN_USE", "This service has bookings and cannot be deleted.");
        }
        await client.query('DELETE FROM "Service" WHERE id = $1 AND "tenantId" = $2', [serviceId, tenantId]);
      });
      return NextResponse.json({ success: true });
    }

    const parsed = serviceSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return errorResponse(400, "VALIDATION_ERROR", "Enter a name, a duration of 1–1440 minutes and an optional non-negative price.");
    }
    const { name, description, duration, price } = parsed.data;
    const service = await withTenant(tenantId, async (client) => {
      if (action === "create") {
        const result = await client.query(
          `INSERT INTO "Service" ("tenantId", name, description, duration, price)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id, name, description, duration, price`,
          [tenantId, name, description || null, duration, price]
        );
        return result.rows[0];
      }
      if (!id.success) throw new ServiceError(400, "VALIDATION_ERROR", "Invalid service ID.");
      const result = await client.query(
        `UPDATE "Service" SET name = $1, description = $2, duration = $3, price = $4
         WHERE id = $5 AND "tenantId" = $6
         RETURNING id, name, description, duration, price`,
        [name, description || null, duration, price, id.data, tenantId]
      );
      if (!result.rowCount) throw new ServiceError(404, "SERVICE_NOT_FOUND", "Service not found.");
      return result.rows[0];
    });
    return NextResponse.json({ service }, { status: action === "create" ? 201 : 200 });
  } catch (error) {
    if (error instanceof ServiceError) return errorResponse(error.status, error.code, error.message);
    if (action === "delete" && typeof error === "object" && error !== null && "code" in error && error.code === "23503") {
      return errorResponse(409, "SERVICE_IN_USE", "This service has bookings and cannot be deleted.");
    }
    console.error("Service mutation failed:", error);
    return errorResponse(500, "INTERNAL_SERVER_ERROR", "Unable to save service changes.");
  }
}
