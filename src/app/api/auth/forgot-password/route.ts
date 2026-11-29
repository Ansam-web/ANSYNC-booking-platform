
import { NextResponse } from "next/server";
import { randomBytes, createHash } from "node:crypto";
import { z } from "zod";

import { passwordResetDb } from "@/lib/password-reset-db";
import { sendPasswordResetEmail } from "@/lib/mail";

export const runtime = "nodejs";

const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
}).strict();

const successMessage =
  "If an account exists with this email, a password reset link will be sent.";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const result = forgotPasswordSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        {
          code: "VALIDATION_ERROR",
          message: "Please enter a valid email address.",
        },
        { status: 400 }
      );
    }

    const { email } = result.data;

    const token = randomBytes(32).toString("hex");

    const tokenHash = createHash("sha256")
      .update(token)
      .digest("hex");

    const client = await passwordResetDb.connect();

    let recipient: string | null = null;

    try {
      await client.query("BEGIN");

      const userResult = await client.query<{
        id: number;
        email: string;
      }>(
        `SELECT id, email
         FROM "User"
         WHERE email = $1
         FOR UPDATE`,
        [email]
      );

      const user = userResult.rows[0];

      if (user) {
        const recentRequests = await client.query(
          `SELECT id
           FROM "PasswordResetToken"
           WHERE "userId" = $1
             AND "createdAt" > NOW() - INTERVAL '1 minute'
           LIMIT 1`,
          [user.id]
        );

        if (recentRequests.rows.length === 0) {
          await client.query(
            `UPDATE "PasswordResetToken"
             SET "usedAt" = NOW()
             WHERE "userId" = $1
               AND "usedAt" IS NULL`,
            [user.id]
          );

          await client.query(
            `INSERT INTO "PasswordResetToken"
             ("userId", "tokenHash", "expiresAt")
             VALUES ($1, $2, NOW() + INTERVAL '15 minutes')`,
            [user.id, tokenHash]
          );

          recipient = user.email;
        }
      }

      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    if (recipient) {
      try {
        await sendPasswordResetEmail(recipient, token);
      } catch {
        console.error("Password reset email delivery failed.");

        await passwordResetDb.query(
          `UPDATE "PasswordResetToken"
           SET "usedAt" = NOW()
           WHERE "tokenHash" = $1
             AND "usedAt" IS NULL`,
          [tokenHash]
        );
      }
    }

    return NextResponse.json(
      { message: successMessage },
      { status: 200 }
    );
  } catch {
    console.error("Forgot password request failed.");

    return NextResponse.json(
      {
        code: "INTERNAL_ERROR",
        message: "Something went wrong. Please try again.",
      },
      { status: 500 }
    );
  }
}