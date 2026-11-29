
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { db } from "@/prisma/db";
import {
  sessionCookieName,
  verifySessionToken,
} from "@/lib/auth";

export default async function OnboardingLayout({
  children,
}: {
  children: ReactNode;
}) {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName)?.value;

  if (!token) {
    redirect("/login");
  }

  const userId = await verifySessionToken(token);

  if (!userId) {
    redirect("/login");
  }

  const membership = await db.orm.public.Membership
    .where({ userId })
    .first();

  if (membership) {
    redirect("/dashboard/bookings");
  }

  return <>{children}</>;
}