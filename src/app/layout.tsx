import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "ANSYNC | Booking workspace", template: "%s | ANSYNC" },
  description: "Manage bookings, services and team workspaces with ANSYNC.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
