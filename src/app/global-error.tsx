"use client";

import "./globals.css";
import ErrorScreen from "./_components/error-screen";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <ErrorScreen code="500" title="Something went wrong" message="ANSYNC could not load. Please try again in a moment." retry={reset} />
      </body>
    </html>
  );
}
