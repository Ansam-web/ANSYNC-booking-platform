
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import {
  sessionCookieName,
  verifySessionToken,
} from "@/lib/auth";

export default async function DashboardLayout({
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

  return <>{children}</>;
}