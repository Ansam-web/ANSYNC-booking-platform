
import "server-only";
import { cookies } from "next/headers";
import { db } from "@/prisma/db";
import {
  sessionCookieName,
  verifySessionToken,
} from "@/lib/auth";

export class BillingAccessError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "BillingAccessError";
  }
}

export async function requireBillingOwner(tenantId: number) {
  if (
    !Number.isSafeInteger(tenantId) ||
    tenantId <= 0 ||
    tenantId > 2147483647
  ) {
    throw new BillingAccessError(
      400,
      "VALIDATION_ERROR",
      "Invalid workspace ID."
    );
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName)?.value;

  const userId = token
    ? await verifySessionToken(token)
    : null;

  if (!userId) {
    throw new BillingAccessError(
      401,
      "UNAUTHORIZED",
      "Please sign in first."
    );
  }

  const membership = await db.orm.public.Membership
    .where({ userId, tenantId })
    .first();

  if (!membership || membership.role !== "OWNER") {
    throw new BillingAccessError(
      403,
      "FORBIDDEN",
      "Only workspace owners can manage billing."
    );
  }

  return { userId, tenantId };
}