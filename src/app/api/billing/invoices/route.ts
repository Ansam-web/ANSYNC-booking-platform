
import { NextResponse } from "next/server";
import { z } from "zod";

import {
  BillingAccessError,
  requireBillingOwner,
} from "@/lib/billing-auth";

import { withTenant } from "@/lib/tenant-db";

export const runtime = "nodejs";

const querySchema = z.object({
  tenantId: z.coerce.number().int().positive().max(2147483647),
});

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);

    const parsed = querySchema.safeParse({
      tenantId: searchParams.get("tenantId"),
    });

    if (!parsed.success) {
      throw new BillingAccessError(
        400,
        "VALIDATION_ERROR",
        "Invalid workspace ID."
      );
    }

    const { tenantId } = parsed.data;

    await requireBillingOwner(tenantId);

    const invoices = await withTenant(
      tenantId,
      async (client) => {
        const result = await client.query(
          `SELECT
             "id",
             "stripeInvoiceId",
             "amountDue"::text AS "amountDue",
             "amountPaid"::text AS "amountPaid",
             "currency",
             "status",
             "invoiceUrl",
             "invoicePdf",
             "createdAt"
           FROM "Invoice"
           WHERE "tenantId" = $1
           ORDER BY "createdAt" DESC, "id" DESC
           LIMIT 100`,
          [tenantId]
        );

        return result.rows;
      }
    );

    return NextResponse.json(
      { invoices },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      }
    );
  } catch (error) {
    if (error instanceof BillingAccessError) {
      return NextResponse.json(
        {
          error: {
            code: error.code,
            message: error.message,
          },
        },
        { status: error.status }
      );
    }

    console.error("Invoice history request failed.");

    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Unable to load invoice history.",
        },
      },
      { status: 500 }
    );
  }
}