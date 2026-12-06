"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

type Plan = "FREE" | "PRO" | "BUSINESS";
type Mode = "pricing" | "billing";

type Workspace = {
  id: number;
  name: string;
  slug: string;
  role: string;
};

type Subscription = {
  tenantId: number;
  plan: Plan;
  status: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  hasStripeCustomer: boolean;
};

type PlanDetails = {
  name: string;
  amount: number;
  currency: string;
  interval: string;
};

type SubscriptionResponse = {
  subscription: Subscription;
  plans: Record<Plan, PlanDetails>;
};

type Invoice = {
  id: number;
  stripeInvoiceId: string;
  amountDue: string;
  amountPaid: string;
  currency: string;
  status: string;
  invoiceUrl: string | null;
  invoicePdf: string | null;
  createdAt: string;
};

const planOrder: Plan[] = ["FREE", "PRO", "BUSINESS"];

const descriptions: Record<Plan, string> = {
  FREE: "Get started with your workspace.",
  PRO: "A monthly subscription for your growing business.",
  BUSINESS: "Our higher-tier monthly subscription.",
};

const planFeatures: Record<Plan, string[]> = {
  FREE: [
    "Workspace management",
    "Booking management",
    "No recurring subscription fee",
  ],
  PRO: [
    "Workspace management",
    "Booking management",
    "Monthly Pro subscription",
    "Self-service billing portal",
  ],
  BUSINESS: [
    "Workspace management",
    "Booking management",
    "Monthly Business subscription",
    "Self-service billing portal",
  ],
};

const primaryButton =
  "inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50";

const secondaryButton =
  "inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";

async function api<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const response = await fetch(path, {
    ...options,
    cache: "no-store",
    credentials: "same-origin",
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(
      typeof data?.error === "string"
        ? data.error
        : data?.error?.message ||
            data?.message ||
            "Something went wrong. Please try again."
    );
  }

  return data as T;
}

function money(
  amount: string | number,
  currency: string
) {
  try {
    const formatter = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency.toUpperCase(),
    });

    const digits =
      formatter.resolvedOptions().maximumFractionDigits ?? 2;

    return formatter.format(Number(amount) / 10 ** digits);
  } catch {
    return `${amount} ${currency.toUpperCase()}`;
  }
}

function dateLabel(value: string | null) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function httpsLink(value: string | null) {
  if (!value) return null;

  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function StatusBadge({ status }: { status: string }) {
  const positive = ["active", "paid", "trialing"].includes(status);
  const neutral = ["free", "draft", "canceled", "void"].includes(status);

  const colors = positive
    ? "bg-emerald-50 text-emerald-700"
    : neutral
      ? "bg-slate-100 text-slate-600"
      : "bg-amber-50 text-amber-700";

  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold capitalize ${colors}`}
    >
      {status.replaceAll("_", " ")}
    </span>
  );
}

function BillingContent({
  workspace,
  mode,
  checkout,
}: {
  workspace: Workspace;
  mode: Mode;
  checkout: string | null;
}) {
  const [data, setData] =
    useState<SubscriptionResponse | null>(null);

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [pending, setPending] = useState<string | null>(null);

  const tenantId = workspace.id;

  useEffect(() => {
    let stopped = false;
    let loading = false;

    const controller = new AbortController();

    async function refresh() {
      if (
        stopped ||
        loading ||
        document.visibilityState === "hidden"
      ) {
        return;
      }

      loading = true;

      try {
        const subscriptionData =
          await api<SubscriptionResponse>(
            `/api/billing/subscription?tenantId=${tenantId}`,
            { signal: controller.signal }
          );

        if (stopped) return;

        setData(subscriptionData);

        if (mode === "billing") {
          const invoiceData = await api<{
            invoices: Invoice[];
          }>(
            `/api/billing/invoices?tenantId=${tenantId}`,
            { signal: controller.signal }
          );

          if (stopped) return;

          setInvoices(invoiceData.invoices);
        }

        setError("");
      } catch (err) {
        if (!stopped) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load billing information."
          );
        }
      } finally {
        loading = false;
      }
    }

    void refresh();

    const timer = window.setInterval(() => {
      void refresh();
    }, 4000);

    const onFocus = () => void refresh();

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);

    return () => {
      stopped = true;
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [tenantId, mode]);

  const subscription = data?.subscription;

  const isActive =
    subscription?.status === "active" ||
    subscription?.status === "trialing";

  const canCheckout =
    subscription &&
    ["free", "canceled", "incomplete_expired"].includes(
      subscription.status
    );

  async function openStripe(
    action: Plan | "MANAGE"
  ) {
    if (!subscription || pending) return;

    setPending(action);
    setActionError("");

    try {
      const useCheckout =
        action !== "MANAGE" &&
        action !== "FREE" &&
        canCheckout;

      const result = await api<{
        url?: string;
        checkoutUrl?: string;
        portalUrl?: string;
      }>(
        useCheckout
          ? "/api/billing/checkout"
          : "/api/billing/portal",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(
            useCheckout
              ? { tenantId, plan: action }
              : { tenantId, action }
          ),
        }
      );

      const destination =
        result.portalUrl ||
        result.checkoutUrl ||
        result.url;

      if (!destination) {
        throw new Error("Stripe did not return a payment link.");
      }

      const url = new URL(destination);

      if (
        url.protocol !== "https:" ||
        !["checkout.stripe.com", "billing.stripe.com"].includes(
          url.hostname
        )
      ) {
        throw new Error("Invalid Stripe destination.");
      }

      window.location.assign(url.href);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Unable to open Stripe."
      );
      setPending(null);
    }
  }

  function actionLabel(plan: Plan) {
    if (!subscription) return "Loading...";
    if (subscription.plan === plan) return "Current plan";
    if (plan === "FREE") return "Switch to Free";
    if (canCheckout) return `Subscribe to ${data?.plans[plan].name}`;

    if (isActive) {
      return planOrder.indexOf(plan) >
        planOrder.indexOf(subscription.plan)
        ? `Upgrade to ${data?.plans[plan].name}`
        : `Downgrade to ${data?.plans[plan].name}`;
    }

    return "Manage subscription";
  }

  const pricingHref =
    `/dashboard/pricing?tenantId=${tenantId}`;

  const billingHref =
    `/dashboard/billing?tenantId=${tenantId}`;

  return (
    <div className="space-y-8">
      {checkout === "success" && (
        <div
          role="status"
          className={`rounded-2xl border p-4 text-sm ${
            isActive && subscription?.plan !== "FREE"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-indigo-200 bg-indigo-50 text-indigo-800"
          }`}
        >
          {isActive && subscription?.plan !== "FREE"
            ? "Your subscription is active. Thank you for subscribing!"
            : "Waiting for Stripe to confirm your subscription. This page updates automatically."}
        </div>
      )}

      {checkout === "cancelled" && (
        <div className="rounded-2xl border border-slate-200 bg-slate-100 p-4 text-sm">
          Checkout was cancelled. You can choose a plan whenever you are ready.
        </div>
      )}

      {(error || actionError) && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {actionError || error}
        </div>
      )}

      {!data || !subscription ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500">
          {error
            ? "Billing information is currently unavailable."
            : "Loading your billing information..."}
        </div>
      ) : (
        <>
          <section className="rounded-3xl border border-indigo-100 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-indigo-600">
                  Current subscription
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <h2 className="text-3xl font-bold">
                    {data.plans[subscription.plan].name}
                  </h2>
                  <StatusBadge status={subscription.status} />
                </div>

                <p className="mt-2 text-sm text-slate-500">
                  {workspace.name}
                </p>

                {subscription.currentPeriodEnd && (
                  <p className="mt-2 text-sm text-slate-600">
                    {subscription.cancelAtPeriodEnd
                      ? "Access ends on "
                      : "Current period ends on "}
                    <strong>
                      {dateLabel(subscription.currentPeriodEnd)}
                    </strong>
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-3">
                <Link
                  href={mode === "billing" ? pricingHref : billingHref}
                  className={secondaryButton}
                >
                  {mode === "billing"
                    ? "View plans"
                    : "Billing history"}
                </Link>

                {subscription.hasStripeCustomer && (
                  <button
                    type="button"
                    disabled={!!pending || !!error}
                    className={primaryButton}
                    onClick={() => void openStripe("MANAGE")}
                  >
                    {pending === "MANAGE"
                      ? "Opening..."
                      : "Manage billing"}
                  </button>
                )}
              </div>
            </div>

            {subscription.cancelAtPeriodEnd && (
              <p className="mt-5 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
                Your subscription is scheduled to end. You can manage
                this in the billing portal.
              </p>
            )}
          </section>

          {mode === "pricing" ? (
            <section>
              <div className="mb-6">
                <h2 className="text-2xl font-bold">
                  Choose your plan
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Simple monthly pricing for your workspace.
                </p>
              </div>

              <div className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-3 xl:gap-6">
                {planOrder.map((plan) => {
                  const details = data.plans[plan];
                  const current = subscription.plan === plan;

                  const disabled =
                    current ||
                    !!pending ||
                    !!error ||
                    (plan === "FREE" && !isActive);

                  return (
                    <article
                      key={plan}
                      className={`relative flex h-full min-w-0 flex-col rounded-2xl border bg-white p-4 shadow-sm xl:rounded-3xl xl:p-7 ${
                        current
                          ? "border-indigo-500 ring-2 ring-indigo-100"
                          : "border-slate-200"
                      }`}
                    >
                      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xl font-bold">
                          {details.name}
                        </h3>
                        {current && (
                          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                            Current plan
                          </span>
                        )}
                      </div>

                      <p className="mt-3 min-h-12 text-sm leading-relaxed text-slate-500">
                        {descriptions[plan]}
                      </p>

                      <div className="mt-6 flex flex-wrap items-baseline gap-1">
                        <span className="text-3xl font-bold tracking-tight xl:text-4xl">
                          {money(details.amount, details.currency)}
                        </span>
                        <span className="text-sm text-slate-500">
                          /{details.interval}
                        </span>
                      </div>

                      <div className="my-7 border-t border-slate-100" />

                      <ul className="mb-8 flex-1 space-y-4">
                        {planFeatures[plan].map((feature) => (
                          <li
                            key={feature}
                            className="flex items-start gap-3 text-sm text-slate-600"
                          >
                            <span className="font-bold text-indigo-600">
                              ✓
                            </span>
                            {feature}
                          </li>
                        ))}
                      </ul>

                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() =>
                          void openStripe(
                            isActive || canCheckout ? plan : "MANAGE"
                          )
                        }
                        className={`w-full ${
                          current || plan === "FREE"
                            ? secondaryButton
                            : primaryButton
                        }`}
                      >
                        {pending === plan
                          ? "Opening Stripe..."
                          : actionLabel(plan)}
                      </button>
                    </article>
                  );
                })}
              </div>

              <p className="mt-6 text-center text-xs leading-relaxed text-slate-500">
                Prices are displayed in the base currency. Final payment
                amounts and subscription adjustments are confirmed by Stripe.
              </p>
            </section>
          ) : (
            <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 p-6">
                <h2 className="text-xl font-bold">
                  Billing history
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  View and download your past invoices.
                </p>
              </div>

              {invoices.length === 0 ? (
                <div className="p-12 text-center">
                  <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-xl text-indigo-600">
                    ↗
                  </div>
                  <p className="font-semibold">
                    {error
                      ? "Invoice history unavailable"
                      : "No invoices yet"}
                  </p>
                  <p className="mt-2 text-sm text-slate-500">
                    Your subscription invoices will appear here.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[650px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-6 py-4 font-semibold">Date</th>
                        <th className="px-6 py-4 font-semibold">Amount</th>
                        <th className="px-6 py-4 font-semibold">Status</th>
                        <th className="px-6 py-4 text-right font-semibold">
                          Invoice
                        </th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">
                      {invoices.map((invoice) => {
                        const pdf = httpsLink(invoice.invoicePdf);
                        const url = httpsLink(invoice.invoiceUrl);

                        return (
                          <tr
                            key={invoice.id}
                            className="hover:bg-slate-50"
                          >
                            <td className="whitespace-nowrap px-6 py-5">
                              {dateLabel(invoice.createdAt)}
                            </td>

                            <td className="whitespace-nowrap px-6 py-5 font-semibold">
                              {money(
                                invoice.status === "paid"
                                  ? invoice.amountPaid
                                  : invoice.amountDue,
                                invoice.currency
                              )}
                            </td>

                            <td className="px-6 py-5">
                              <StatusBadge status={invoice.status} />
                            </td>

                            <td className="px-6 py-5">
                              <div className="flex justify-end gap-3">
                                {url && (
                                  <a
                                    href={url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-semibold text-indigo-600 hover:underline"
                                  >
                                    View
                                  </a>
                                )}

                                {pdf && (
                                  <a
                                    href={pdf}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-semibold text-indigo-600 hover:underline"
                                  >
                                    PDF
                                  </a>
                                )}

                                {!url && !pdf && (
                                  <span className="text-slate-400">
                                    —
                                  </span>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          <p className="flex items-center gap-2 text-xs text-slate-500">
            <span className={`h-2 w-2 rounded-full ${
              error ? "bg-amber-500" : "bg-emerald-500"
            }`} />
            {error
              ? "Connection interrupted. Retrying automatically."
              : "Subscription information refreshes automatically."}
          </p>
        </>
      )}
    </div>
  );
}

function WorkspacePage({ mode }: { mode: Mode }) {
  const router = useRouter();
  const params = useSearchParams();

  const [workspaces, setWorkspaces] =
    useState<Workspace[] | null>(null);

  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    api<{ workspaces: Workspace[] }>(
      "/api/my-workspaces",
      { signal: controller.signal }
    )
      .then((result) => {
        if (!controller.signal.aborted) {
          setWorkspaces(
            result.workspaces.filter(
              (workspace) => workspace.role === "OWNER"
            )
          );
        }
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted) {
          setError(err.message);
        }
      });

    return () => controller.abort();
  }, []);

  const requestedId = params.get("tenantId");

  const workspace = requestedId
    ? workspaces?.find(
        (item) => String(item.id) === requestedId
      )
    : workspaces?.[0];

  const query = workspace
    ? `?tenantId=${workspace.id}`
    : "";

  return (
    <div className="min-h-screen bg-[#f8f9fc] text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-5 px-6 py-5">
          <Link
            href="/dashboard"
            className="text-xl font-black tracking-tight text-indigo-600"
          >
            ANSYNC.
          </Link>

          <nav className="flex flex-wrap items-center gap-2 text-sm font-medium">
            <Link
              href="/dashboard/bookings"
              className="rounded-lg px-4 py-2 text-slate-600 hover:bg-slate-50"
            >
              Bookings
            </Link>

            <Link
              href={`/dashboard/pricing${query}`}
              className={`rounded-lg px-4 py-2 ${
                mode === "pricing"
                  ? "bg-indigo-50 text-indigo-700"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              Plans
            </Link>

            <Link
              href={`/dashboard/billing${query}`}
              className={`rounded-lg px-4 py-2 ${
                mode === "billing"
                  ? "bg-indigo-50 text-indigo-700"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              Billing
            </Link>
          </nav>

          {workspaces && workspaces.length > 0 && (
            <select
              aria-label="Select workspace"
              value={workspace?.id ?? ""}
              onChange={(event) =>
                router.push(
                  `/dashboard/${mode}?tenantId=${event.target.value}`
                )
              }
              className="max-w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700"
            >
              {!workspace && (
                <option value="" disabled>
                  Select a workspace
                </option>
              )}

              {workspaces.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 py-10 sm:px-8">
        <div className="mb-9">
          <p className="mb-3 text-xs font-bold uppercase tracking-widest text-indigo-600">
            Workspace settings
          </p>

          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {mode === "pricing"
              ? "Plans & pricing"
              : "Billing & subscription"}
          </h1>

          <p className="mt-3 text-sm leading-relaxed text-slate-500 sm:text-base">
            {mode === "pricing"
              ? "Choose the subscription that works for your business."
              : "Manage your subscription, payments and invoices in one place."}
          </p>
        </div>

        {error ? (
          <div role="alert" className="rounded-2xl bg-red-50 p-5 text-red-700">
            {error}
          </div>
        ) : !workspaces ? (
          <p className="text-slate-500">
            Loading your workspaces...
          </p>
        ) : !workspace ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8">
            <h2 className="font-semibold">
              {workspaces.length === 0
                ? "Billing access restricted"
                : "Select a workspace"}
            </h2>

            <p className="mt-2 text-sm text-slate-500">
              Only workspace owners can manage billing.
            </p>
          </div>
        ) : (
          <BillingContent
            key={`${workspace.id}-${mode}`}
            workspace={workspace}
            mode={mode}
            checkout={params.get("checkout")}
          />
        )}
      </main>
    </div>
  );
}

export default function BillingWorkspace({
  mode,
}: {
  mode: Mode;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 p-10 text-slate-600">
          Loading ANSYNC...
        </div>
      }
    >
      <WorkspacePage mode={mode} />
    </Suspense>
  );
}