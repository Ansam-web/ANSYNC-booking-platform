
import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";

import { passwordResetDb } from "@/lib/password-reset-db";
import { sessionCookieName } from "@/lib/auth";

export const runtime = "nodejs";

const resetPasswordSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  password: z.string().min(8).refine(
    (value) => Buffer.byteLength(value, "utf8") <= 72,
    "Password is too long."
  ),
}).strict();

function invalidTokenResponse() {
  return NextResponse.json(
    {
      code: "INVALID_RESET_TOKEN",
      message: "This reset link is invalid or has expired.",
    },
    { status: 400 }
  );
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const result = resetPasswordSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        {
          code: "VALIDATION_ERROR",
          message: "Invalid reset link or password.",
        },
        { status: 400 }
      );
    }

    const { token, password } = result.data;

    const tokenHash = createHash("sha256")
      .update(token)
      .digest("hex");

    const tokenResult = await passwordResetDb.query<{
      userId: number;
    }>(
      `SELECT "userId"
       FROM "PasswordResetToken"
       WHERE "tokenHash" = $1
         AND "usedAt" IS NULL
         AND "expiresAt" > NOW()`,
      [tokenHash]
    );

    const resetToken = tokenResult.rows[0];

    if (!resetToken) {
      return invalidTokenResponse();
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const client = await passwordResetDb.connect();

    try {
      await client.query("BEGIN");

      await client.query(
        `SELECT id
         FROM "User"
         WHERE id = $1
         FOR UPDATE`,
        [resetToken.userId]
      );

      const consumedToken = await client.query(
        `UPDATE "PasswordResetToken"
         SET "usedAt" = NOW()
         WHERE "tokenHash" = $1
           AND "userId" = $2
           AND "usedAt" IS NULL
           AND "expiresAt" > NOW()
         RETURNING id`,
        [tokenHash, resetToken.userId]
      );

      if (consumedToken.rowCount !== 1) {
        await client.query("ROLLBACK");
        return invalidTokenResponse();
      }

      await client.query(
        `UPDATE "User"
         SET "passwordHash" = $1,
             "sessionVersion" = "sessionVersion" + 1
         WHERE id = $2`,
        [passwordHash, resetToken.userId]
      );

      await client.query(
        `UPDATE "PasswordResetToken"
         SET "usedAt" = NOW()
         WHERE "userId" = $1
           AND "usedAt" IS NULL`,
        [resetToken.userId]
      );

      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    const response = NextResponse.json(
      {
        message: "Password reset successfully. Please sign in.",
      },
      { status: 200 }
    );

    response.cookies.set(sessionCookieName, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });

    return response;
  } catch {
    console.error("Password reset failed.");

    return NextResponse.json(
      {
        code: "INTERNAL_ERROR",
        message: "Something went wrong. Please try again.",
      },
      { status: 500 }
    );
  }
}