
"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  async function handleForgotPassword(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (isLoading) return;

    setError("");
    setIsLoading(true);

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(
          data.message || "Unable to process your request."
        );
        return;
      }

      setSuccess(true);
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
            {success ? "Check your email" : "Reset your password"}
          </h1>

          <p className="mt-3 text-sm leading-6 text-slate-500">
            {success
              ? "Follow the instructions in your email to reset your password."
              : "Enter your email address to receive a password reset link."}
          </p>
        </div>

        {success ? (
          <div className="mt-8 space-y-5">
            <div
              role="status"
              className="rounded-xl border border-green-100 bg-green-50 p-4 text-sm leading-6 text-green-700"
            >
              If an account exists with this email, a password
              reset link will be sent. The link expires in
              15 minutes.
            </div>

            <p className="text-sm leading-6 text-slate-500">
              Didn&apos;t receive an email? Check your spam
              folder or try again after one minute.
            </p>

            <button
              type="button"
              onClick={() => setSuccess(false)}
              className="w-full rounded-xl border border-indigo-200 px-5 py-3 font-semibold text-[#5145CD] transition hover:bg-indigo-50"
            >
              Try again
            </button>

            <Link
              href="/login"
              className="block w-full rounded-xl bg-[#5145CD] px-5 py-3 text-center font-semibold text-white transition hover:bg-[#4338B5]"
            >
              Back to sign in
            </Link>
          </div>
        ) : (
          <form
            onSubmit={handleForgotPassword}
            className="mt-8 space-y-5"
          >
            <div>
              <label
                htmlFor="email"
                className="mb-2 block text-sm font-medium text-slate-700"
              >
                Email address
              </label>

              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={isLoading}
                placeholder="you@company.com"
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-slate-900 outline-none transition focus:border-[#5145CD] focus:ring-2 focus:ring-indigo-100 disabled:opacity-60"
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
                ? "Sending reset link..."
                : "Send reset link"}
            </button>

            <Link
              href="/login"
              className="block text-center text-sm font-semibold text-[#5145CD] hover:underline"
            >
              Back to sign in
            </Link>
          </form>
        )}
      </div>
    </main>
  );
}