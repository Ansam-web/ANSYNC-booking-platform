
import { SignJWT, jwtVerify } from "jose";
import { getServerEnv } from "@/lib/env";
import { passwordResetDb } from "@/lib/password-reset-db";

const SESSION_COOKIE = "ansync_session";

function getSessionSecret() {
  const { SESSION_SECRET } = getServerEnv();

  return new TextEncoder().encode(SESSION_SECRET);
}

async function getSessionVersion(userId: number) {
  const result = await passwordResetDb.query<{
    sessionVersion: number;
  }>(
    `SELECT "sessionVersion"
     FROM "User"
     WHERE id = $1`,
    [userId]
  );

  return result.rows[0]?.sessionVersion ?? null;
}

export async function createSessionToken(userId: number) {
  const sessionVersion = await getSessionVersion(userId);

  if (sessionVersion === null) {
    throw new Error("User not found.");
  }

  return new SignJWT({
    userId,
    sessionVersion,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getSessionSecret());
}

export async function verifySessionToken(token: string) {
  try {
    const { payload } = await jwtVerify(
      token,
      getSessionSecret(),
      { algorithms: ["HS256"] }
    );

    if (
      typeof payload.userId !== "number" ||
      !Number.isSafeInteger(payload.userId) ||
      payload.userId <= 0 ||
      typeof payload.sessionVersion !== "number" ||
      !Number.isSafeInteger(payload.sessionVersion) ||
      payload.sessionVersion < 0
    ) {
      return null;
    }

    const currentVersion = await getSessionVersion(
      payload.userId
    );

    if (
      currentVersion === null ||
      currentVersion !== payload.sessionVersion
    ) {
      return null;
    }

    return payload.userId;
  } catch {
    return null;
  }
}

export const sessionCookieName = SESSION_COOKIE;