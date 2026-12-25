"use client";

import ErrorScreen from "./_components/error-screen";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorScreen code="500" title="Something went wrong" message="We couldn't load this page. Try again or return home." retry={reset} />;
}
