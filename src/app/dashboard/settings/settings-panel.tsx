"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, CalendarDays, CheckCircle, Database, RefreshCw, Settings as SettingsIcon } from "lucide-react";
import type { Settings, SettingsResult } from "@/lib/settings-cache.mjs";

const cacheLabels = {
  HIT: { label: "Cache hit", detail: "Settings served from Redis after checking the latest database revision.", color: "bg-emerald-50 text-emerald-800" },
  MISS: { label: "Cache miss", detail: "Loaded from PostgreSQL and populated Redis.", color: "bg-indigo-50 text-indigo-800" },
  BYPASS: { label: "Database fallback", detail: "Redis is unavailable or disabled. PostgreSQL remains available; settings can still be saved.", color: "bg-amber-50 text-amber-900" },
  REFRESHED: { label: "Cache refreshed", detail: "Saved in PostgreSQL, invalidated the previous revision and cached the new one.", color: "bg-emerald-50 text-emerald-800" },
};

class RequestError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

async function request(tenantId: number, options?: RequestInit): Promise<SettingsResult> {
  const response = await fetch(`/api/settings?tenantId=${tenantId}`, { cache: "no-store", ...options });
  if (response.status === 401) {
    window.location.replace("/login");
    throw new RequestError("Session expired.", 401);
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new RequestError(body?.error?.message || "Unable to access settings.", response.status);
  return body;
}

const field = "w-full rounded-xl border border-slate-200 bg-white p-3 text-sm focus:outline-indigo-500 disabled:bg-slate-50";

export default function SettingsPanel({ tenantId, workspaceName, owner }: {
  tenantId: number; workspaceName: string; owner: boolean;
}) {
  const [snapshot, setSnapshot] = useState<SettingsResult | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [busy, setBusy] = useState<"loading" | "saving" | null>("loading");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const dirty = !!draft && !!snapshot && JSON.stringify(draft) !== JSON.stringify(snapshot.settings);
  const back = `/dashboard/bookings?tenantId=${tenantId}`;

  useEffect(() => {
    const controller = new AbortController();
    request(tenantId, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setSnapshot(data);
        setDraft(data.settings);
      })
      .catch((err) => { if (!controller.signal.aborted) setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setBusy(null); });
    return () => controller.abort();
  }, [tenantId]);

  async function reload() {
    if (busy || (dirty && !window.confirm("Discard unsaved changes and reload settings?"))) return;
    setBusy("loading");
    setError("");
    setMessage("");
    try {
      const data = await request(tenantId);
      setSnapshot(data);
      setDraft(data.settings);
      setConflict(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to reload settings.");
    } finally {
      setBusy(null);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!owner || busy || !dirty || !draft || !snapshot || conflict) return;
    setBusy("saving");
    setError("");
    setMessage("");
    try {
      const data = await request(tenantId, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settings: draft, expectedRevision: snapshot.revision }),
      });
      setSnapshot(data);
      setDraft(data.settings);
      setMessage("Settings saved successfully.");
    } catch (err) {
      setConflict(err instanceof RequestError && err.status === 409);
      setError(err instanceof Error ? err.message : "Unable to save settings.");
    } finally {
      setBusy(null);
    }
  }

  const cache = snapshot ? cacheLabels[snapshot.cacheStatus] : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="flex min-h-screen flex-col lg:flex-row">
        <aside className="w-full border-b border-slate-200 bg-white p-5 lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r">
          <h1 className="mb-7 text-3xl font-black tracking-tight text-[#5145cd]">ANSYNC.</h1>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Workspace</p>
          <p className="mb-6 mt-2 font-semibold">{workspaceName}</p>
          <nav className="space-y-2">
            <Link href={back} onClick={(e) => { if (dirty && !window.confirm("Leave without saving?")) e.preventDefault(); }} className="flex items-center gap-3 rounded-xl p-3 text-sm font-medium text-slate-600 hover:bg-slate-50"><CalendarDays size={19} /> Bookings</Link>
            <span className="flex items-center gap-3 rounded-xl bg-indigo-50 p-3 text-sm font-medium text-[#5145cd]"><SettingsIcon size={19} /> Settings</span>
          </nav>
        </aside>
        <main className="w-full min-w-0 flex-1 p-4 sm:p-8">
          <div className="mx-auto max-w-4xl">
            <Link href={back} onClick={(e) => { if (dirty && !window.confirm("Leave without saving?")) e.preventDefault(); }} className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-slate-600"><ArrowLeft size={16} /> Back to bookings</Link>
            <header className="mb-7 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="mb-1 text-sm font-semibold text-[#5145cd]">{workspaceName}</p>
                <h2 className="text-3xl font-bold tracking-tight">Workspace settings</h2>
                <p className="mt-1 text-sm text-slate-500">Customize the booking calendar for everyone in this workspace.</p>
              </div>
              <button onClick={reload} disabled={!!busy} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold disabled:opacity-50"><RefreshCw size={16} className={busy === "loading" ? "animate-spin" : ""} /> Refresh settings</button>
            </header>
            <div aria-live="polite" className="mb-5 space-y-3">
              {cache && <div className={`rounded-2xl p-4 ${cache.color}`}><p className="flex items-center gap-2 text-sm font-bold"><Database size={17} /> {cache.label}</p><p className="mt-1 text-sm">{cache.detail}</p><p className="mt-2 text-xs">Status from the latest successful request. Refresh to check again.</p></div>}
              {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}
              {message && <p className="flex items-center gap-2 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800"><CheckCircle size={17} /> {message}</p>}
            </div>
            {!owner && <p className="mb-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">Read-only access. Only workspace owners may change settings.</p>}
            {draft && snapshot ? (
              <form onSubmit={save} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
                <div className="mb-6 flex items-center gap-3"><div className="rounded-xl bg-indigo-50 p-3 text-[#5145cd]"><CalendarDays size={22} /></div><div><h3 className="font-bold">Calendar preferences</h3><p className="text-sm text-slate-500">Applied when opening the booking calendar.</p></div></div>
                <fieldset disabled={!owner || !!busy} className="space-y-6">
                  <label className="block"><span className="mb-2 block text-sm font-semibold">Default calendar view</span><select className={field} value={draft.calendarView} onChange={(e) => { setDraft({ ...draft, calendarView: e.target.value as Settings["calendarView"] }); setMessage(""); }}><option value="dayGridMonth">Month</option><option value="timeGridWeek">Week</option><option value="timeGridDay">Day</option></select></label>
                  <label className="block"><span className="mb-2 block text-sm font-semibold">First day of week</span><select className={field} value={draft.firstDay} onChange={(e) => { setDraft({ ...draft, firstDay: Number(e.target.value) as Settings["firstDay"] }); setMessage(""); }}><option value={0}>Sunday</option><option value={1}>Monday</option><option value={6}>Saturday</option></select></label>
                  <label className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-4"><span><span className="block text-sm font-semibold">Show weekends</span><span className="block text-sm text-slate-500">Show Saturday and Sunday in the calendar.</span></span><input type="checkbox" className="h-5 w-5 shrink-0 accent-[#5145cd]" checked={draft.showWeekends} onChange={(e) => { setDraft({ ...draft, showWeekends: e.target.checked }); setMessage(""); }} /></label>
                </fieldset>
                <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5">
                  <div aria-live="polite" className="text-sm text-slate-500">{busy === "saving" ? "Saving…" : dirty ? "Unsaved changes" : "All changes saved"}<p className="mt-1 text-xs">{snapshot.updatedAt ? `Last updated: ${new Date(snapshot.updatedAt).toLocaleString()}` : "Using default settings"}</p></div>
                  {owner && <div className="flex flex-wrap gap-2"><button type="button" disabled={!dirty || !!busy} onClick={() => { setDraft(snapshot.settings); setMessage(""); }} className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold disabled:opacity-50">Reset changes</button><button type="submit" disabled={!dirty || !!busy || conflict} className="rounded-xl bg-[#5145cd] px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">{busy === "saving" ? "Saving…" : "Save settings"}</button></div>}
                </div>
              </form>
            ) : busy === "loading" ? <p role="status" className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-500">Loading settings…</p> : <p className="text-sm text-slate-500">Settings could not be loaded. Refresh settings to retry.</p>}
          </div>
        </main>
      </div>
    </div>
  );
}
