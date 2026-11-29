
"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  const validToken = /^[a-f0-9]{64}$/.test(token);

  async function handleResetPassword(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (isLoading || success) return;

    setError("");

    if (!validToken) {
      setError("Invalid password reset link.");
      return;
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    if (new TextEncoder().encode(password).length > 72) {
      setError("Password is too long.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          token,
          password,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(
          data.message || "Unable to reset your password."
        );
        return;
      }

      setSuccess(true);
      setPassword("");
      setConfirmPassword("");

      window.history.replaceState(
        null,
        "",
        "/reset-password"
      );
    } catch {
      setError(
        "Unable to connect to the server. Please try again."
      );
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-4 py-12">
      <div className="w-full max-w-md rounded-3xl border border-slate-100 bg-white p-8 shadow-xl shadow-indigo-100/50">

        <Link
          href="/"
          className="text-2xl font-extrabold text-[#5145CD]"
        >
          ANSYNC<span className="text-[#A78BFA]">.</span>
        </Link>

        <div className="mt-8">
          <h1 className="text-3xl font-bold text-[#172033]">
            {success
              ? "Password updated!"
              : "Create a new password"}
          </h1>

          <p className="mt-3 text-sm leading-6 text-slate-500">
            {success
              ? "Your password has been reset successfully. You can now sign in with your new password."
              : "Choose a strong password to secure your ANSYNC account."}
          </p>
        </div>

        {success ? (
          <div className="mt-8 space-y-5">
            <div
              role="status"
              className="rounded-xl border border-green-100 bg-green-50 p-4 text-sm text-green-700"
            >
              Your password has been changed successfully.
              Previous sessions are no longer valid.
            </div>

            <Link
              href="/login"
              className="block w-full rounded-xl bg-[#5145CD] px-5 py-3 text-center font-semibold text-white transition hover:bg-[#4338B5]"
            >
              Continue to sign in →
            </Link>
          </div>
        ) : !validToken ? (
          <div className="mt-8 space-y-5">
            <p
              role="alert"
              className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-600"
            >
              This password reset link is invalid.
              Please request a new link.
            </p>

            <Link
              href="/forgot-password"
              className="block w-full rounded-xl bg-[#5145CD] px-5 py-3 text-center font-semibold text-white transition hover:bg-[#4338B5]"
            >
              Request a new link
            </Link>
          </div>
        ) : (
          <form
            onSubmit={handleResetPassword}
            className="mt-8 space-y-5"
          >
            <div>
              <label
                htmlFor="password"
                className="mb-2 block text-sm font-medium text-slate-700"
              >
                New password
              </label>

              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  disabled={isLoading}
                  onChange={(event) =>
                    setPassword(event.target.value)
                  }
                  placeholder="At least 8 characters"
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 pr-20 text-slate-900 outline-none focus:border-[#5145CD] focus:ring-2 focus:ring-indigo-100"
                />

                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() =>
                    setShowPassword(!showPassword)
                  }
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium text-[#5145CD]"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="confirmPassword"
                className="mb-2 block text-sm font-medium text-slate-700"
              >
                Confirm new password
              </label>

              <input
                id="confirmPassword"
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                disabled={isLoading}
                onChange={(event) =>
                  setConfirmPassword(event.target.value)
                }
                placeholder="Re-enter your new password"
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-slate-900 outline-none focus:border-[#5145CD] focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-600"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full rounded-xl bg-[#5145CD] px-5 py-3 font-semibold text-white transition hover:bg-[#4338B5] disabled:opacity-60"
            >
              {isLoading
                ? "Updating password..."
                : "Reset password"}
            </button>

            <Link
              href="/forgot-password"
              className="block text-center text-sm font-semibold text-[#5145CD] hover:underline"
            >
              Request a new reset link
            </Link>

            <Link
              href="/login"
              className="block text-center text-sm text-slate-500 hover:text-[#5145CD]"
            >
              Back to sign in
            </Link>
          </form>
        )}
      </div>
    </main>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[#F8FAFC]">
          <p className="font-medium text-[#5145CD]">
            Loading...
          </p>
        </main>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}