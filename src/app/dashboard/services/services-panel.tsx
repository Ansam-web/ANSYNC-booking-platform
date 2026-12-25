"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ArrowLeft, CalendarDays, Clock, Package, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast, Toaster } from "sonner";

export type Service = {
  id: number;
  name: string;
  description: string | null;
  duration: number;
  price: number | null;
};

type Draft = { name: string; description: string; duration: string; price: string };
const emptyDraft: Draft = { name: "", description: "", duration: "30", price: "" };
const fieldClass = "w-full rounded-xl border border-slate-200 bg-white p-3 text-sm outline-none focus:border-indigo-500";
const primaryClass = "flex items-center justify-center gap-2 rounded-xl bg-[#5145cd] px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50";

async function requestService(url: string, method: string, body?: object) {
  const response = await fetch(url, {
    method,
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error?.message || "Unable to complete this request.");
  return data;
}

export default function ServicesPanel({ tenantId, workspaceName, owner, initialServices }: {
  tenantId: number;
  workspaceName: string;
  owner: boolean;
  initialServices: Service[];
}) {
  const [services, setServices] = useState(initialServices);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const query = `?tenantId=${tenantId}`;
  const bookingsUrl = `/dashboard/bookings${query}`;

  function openEditor(service?: Service) {
    setError("");
    setEditing(service?.id ?? "new");
    setDraft(service ? {
      name: service.name,
      description: service.description ?? "",
      duration: String(service.duration),
      price: service.price === null ? "" : String(service.price),
    } : { ...emptyDraft });
  }

  async function saveService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!owner || saving || editing === null) return;
    setSaving(true);
    setError("");
    try {
      const creating = editing === "new";
      const url = creating ? `/api/services${query}` : `/api/services/${editing}${query}`;
      const { service } = await requestService(url, creating ? "POST" : "PATCH", {
        name: draft.name.trim(),
        description: draft.description.trim() || null,
        duration: Number(draft.duration),
        price: draft.price.trim() === "" ? null : Number(draft.price),
      }) as { service: Service };
      setServices((previous) => [...previous.filter((item) => item.id !== service.id), service]
        .sort((a, b) => a.name.localeCompare(b.name)));
      setEditing(null);
      toast.success(creating ? "Service created successfully!" : "Service updated successfully!");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save service.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteService(service: Service) {
    if (!owner || saving || !window.confirm(`Delete "${service.name}"? Services with bookings cannot be deleted.`)) return;
    setSaving(true);
    try {
      await requestService(`/api/services/${service.id}${query}`, "DELETE");
      setServices((previous) => previous.filter((item) => item.id !== service.id));
      toast.success("Service deleted successfully!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to delete service.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Toaster richColors position="top-right" />
      <div className="flex min-h-screen flex-col lg:flex-row">
        <aside className="w-full border-b border-slate-200 bg-white p-4 lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r lg:p-5">
          <h1 className="mb-7 text-3xl font-black tracking-tight text-[#5145cd]">ANSYNC.</h1>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Workspace</p>
          <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm font-medium lg:mb-8">
            {workspaceName}
            <p className="mt-1 text-xs text-slate-500">{owner ? "OWNER" : "Member"}</p>
          </div>
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Workspace menu</p>
          <nav className="grid grid-cols-2 gap-2 lg:grid-cols-1">
            <Link href={bookingsUrl} className="flex items-center gap-3 rounded-xl p-3 text-sm font-medium text-slate-600 hover:bg-slate-50">
              <CalendarDays size={19} /> Bookings
            </Link>
            <span aria-current="page" className="flex items-center gap-3 rounded-xl bg-indigo-50 p-3 text-sm font-medium text-[#5145cd]">
              <Package size={19} /> Services
            </span>
            {owner && <>
              <Link href={`/dashboard/pricing${query}`} className="rounded-xl p-3 text-sm font-medium text-slate-600 hover:bg-indigo-50">Plans &amp; Pricing</Link>
              <Link href={`/dashboard/billing${query}`} className="rounded-xl p-3 text-sm font-medium text-slate-600 hover:bg-indigo-50">Billing</Link>
            </>}
          </nav>
        </aside>

        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          <Link href={bookingsUrl} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-[#5145cd]"><ArrowLeft size={16} /> Back to bookings</Link>
          <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="mb-1 text-sm font-medium text-[#5145cd]">{workspaceName}</p>
              <h2 className="text-3xl font-bold tracking-tight">Services</h2>
              <p className="mt-1 text-sm text-slate-500">Manage the services available for bookings.</p>
            </div>
            {owner && <button type="button" className={primaryClass} disabled={saving} onClick={() => openEditor()}><Plus size={18} /> Add service</button>}
          </header>

          {!owner && <p className="mb-5 rounded-xl bg-indigo-50 p-4 text-sm text-indigo-800">Only workspace owners can create, edit or delete services.</p>}
          {services.length === 0 ? (
            <section className="rounded-2xl border border-slate-200 bg-white px-5 py-14 text-center shadow-sm">
              <Package size={36} className="mx-auto mb-4 text-[#5145cd]" />
              <h3 className="text-lg font-bold">No services yet</h3>
              <p className="mt-2 text-sm text-slate-500">{owner ? "Add your first service so bookings can be created." : "Ask your workspace owner to add a service."}</p>
              {owner && <button type="button" className={`mx-auto mt-5 ${primaryClass}`} disabled={saving} onClick={() => openEditor()}><Plus size={16} /> Add your first service</button>}
            </section>
          ) : (
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Available services">
              {services.map((service) => (
                <article key={service.id} className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="mb-4 w-fit rounded-xl bg-indigo-50 p-3 text-[#5145cd]"><Package size={20} /></div>
                  <h3 className="break-words text-lg font-bold">{service.name}</h3>
                  <p className="mt-2 flex-1 whitespace-pre-wrap break-words text-sm text-slate-500">{service.description || "No description"}</p>
                  <div className="my-4 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="flex items-center gap-1 text-slate-600"><Clock size={16} /> {service.duration} min</span>
                    <span className="font-semibold text-[#5145cd]">{service.price === null ? "Price not set" : service.price.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
                  </div>
                  {owner && <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                    <button type="button" disabled={saving} onClick={() => openEditor(service)} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-50 p-2 text-sm font-semibold text-[#5145cd] disabled:opacity-50"><Pencil size={16} /> Edit</button>
                    <button type="button" disabled={saving} onClick={() => void deleteService(service)} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-red-50 p-2 text-sm font-semibold text-red-600 disabled:opacity-50"><Trash2 size={16} /> Delete</button>
                  </div>}
                </article>
              ))}
            </section>
          )}
        </main>
      </div>

      {owner && editing !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-sm">
          <section role="dialog" aria-modal="true" aria-labelledby="service-title" className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-5 flex items-center justify-between">
              <h3 id="service-title" className="text-xl font-bold">{editing === "new" ? "Add service" : "Edit service"}</h3>
              <button type="button" aria-label="Close dialog" disabled={saving} onClick={() => setEditing(null)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
            </div>
            <form onSubmit={saveService} className="space-y-4">
              <label className="block text-sm font-medium">Service name
                <input required maxLength={120} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={`mt-2 ${fieldClass}`} placeholder="e.g. Consultation" />
              </label>
              <label className="block text-sm font-medium">Description (optional)
                <textarea rows={3} maxLength={2000} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} className={`mt-2 ${fieldClass}`} />
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-sm font-medium">Duration (minutes)
                  <input required type="number" min={1} max={1440} step={1} value={draft.duration} onChange={(e) => setDraft({ ...draft, duration: e.target.value })} className={`mt-2 ${fieldClass}`} />
                </label>
                <label className="block text-sm font-medium">Price (optional)
                  <input type="number" min={0} max={1000000} step="0.01" value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} className={`mt-2 ${fieldClass}`} />
                </label>
              </div>
              {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
              <button type="submit" disabled={saving || !draft.name.trim()} className={`w-full ${primaryClass}`}>{saving ? "Saving..." : editing === "new" ? "Create service" : "Save changes"}</button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
