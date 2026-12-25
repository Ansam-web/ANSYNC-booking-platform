import ErrorScreen from "./_components/error-screen";

export default function NotFound() {
  return <ErrorScreen code="404" title="Page not found" message="This page may have moved or no longer exists. Let's get you back to ANSYNC." />;
}
