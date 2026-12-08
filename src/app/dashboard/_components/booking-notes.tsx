"use client";

import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";

type Note = {
  content: string;
  version: number;
  updatedBy: number | null;
  updatedAt: string;
};
type Viewer = { id: number; name: string; typing: boolean };
type SaveResult = { ok: boolean; note?: Note; code?: string };
type Pending = { content: string; version: number };
type Editor = {
  note: Note | null;
  draft: string;
  conflict: boolean;
  online: boolean;
  saving: boolean;
  error: string;
  viewers: Viewer[];
  userId: number | null;
};

const empty: Editor = {
  note: null, draft: "", conflict: false, online: false,
  saving: false, error: "", viewers: [], userId: null,
};

function mergeNote(state: Editor, note: Note, pending: Pending | null): Editor {
  if (state.note && note.version <= state.note.version) return state;
  if (!state.note || state.draft === state.note.content || state.draft === note.content) {
    return { ...state, note, draft: note.content, conflict: false };
  }
  // Our saved version can arrive while we are already typing the next draft.
  if (pending && !state.conflict && note.version === pending.version + 1 &&
      note.updatedBy === state.userId && note.content === pending.content) {
    return { ...state, note, conflict: false };
  }
  return { ...state, note, conflict: true };
}

export default function BookingNotes({
  tenantId, bookingId, onDirtyChange,
}: {
  tenantId: number;
  bookingId: number;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [editor, setEditor] = useState<Editor>(empty);
  const connection = useRef<Socket | null>(null);
  const pending = useRef<Pending | null>(null);
  const typingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = editor.note !== null && editor.draft !== editor.note.content;

  useEffect(() => {
    const socket = io(process.env.NEXT_PUBLIC_REALTIME_URL || "http://localhost:3001", {
      auth: { tenantId, bookingId },
      withCredentials: true,
      reconnection: true,
      reconnectionDelayMax: 5000,
    });
    connection.current = socket;

    socket.on("notes:ready", ({ note, userId }: { note: Note; userId: number }) => {
      setEditor((previous) => ({
        ...mergeNote({ ...previous, userId }, note, pending.current),
        online: true, error: "", userId,
      }));
    });
    socket.on("notes:state", (note: Note) => {
      // Capture the request at delivery time (React may render after its ack).
      const request = pending.current;
      setEditor((previous) => mergeNote(previous, note, request));
    });
    socket.on("notes:presence", (viewers: Viewer[]) => {
      setEditor((previous) => ({ ...previous, viewers }));
    });
    socket.on("disconnect", () => {
      pending.current = null;
      setEditor((previous) => ({ ...previous, online: false, saving: false, viewers: [] }));
    });
    socket.on("connect_error", (error: Error) => {
      setEditor((previous) => ({
        ...previous, online: false, saving: false,
        error: socket.active ? "" : error.message,
      }));
    });
    socket.on("notes:unavailable", (message: string) => {
      setEditor((previous) => ({ ...previous, online: false, error: message }));
    });

    return () => {
      connection.current = null;
      pending.current = null;
      if (typingTimeout.current) clearTimeout(typingTimeout.current);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [tenantId, bookingId]);

  useEffect(() => {
    onDirtyChange(dirty || editor.saving);
    if (!dirty && !editor.saving) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, editor.saving, onDirtyChange]);

  const { online, note, draft, conflict, saving, error: saveError } = editor;

  useEffect(() => {
    if (!online || !note || !dirty || conflict || saving || saveError) return;

    const request = { content: draft, version: note.version };
    const timeout = setTimeout(() => {
      const socket = connection.current;
      if (!socket?.connected || pending.current) return;
      pending.current = request;
      setEditor((previous) => ({ ...previous, saving: true }));

      socket.timeout(8000).emit("notes:save",
        { content: request.content, expectedVersion: request.version },
        (error: Error | null, result?: SaveResult) => {
          if (connection.current !== socket || pending.current !== request) return;
          pending.current = null;
          setEditor((previous) => {
            if (error || !result) return {
              ...previous, saving: false, error: "Save not confirmed. Retry when connected.",
            };
            if (result.ok && result.note) {
              return { ...mergeNote(previous, result.note, request), saving: false, error: "" };
            }
            if (result.code === "CONFLICT" && result.note) {
              return { ...mergeNote(previous, result.note, null), saving: false };
            }
            return { ...previous, saving: false, error: "Unable to save. Please retry." };
          });
        }
      );
    }, 700);
    return () => clearTimeout(timeout);
  }, [online, note, draft, dirty, conflict, saving, saveError]);

  function edit(content: string) {
    setEditor((previous) => ({ ...previous, draft: content }));
    const socket = connection.current;
    if (socket?.connected && editor.online) {
      socket.volatile.emit("notes:typing", true);
      if (typingTimeout.current) clearTimeout(typingTimeout.current);
      typingTimeout.current = setTimeout(() => socket.volatile.emit("notes:typing", false), 1400);
    }
  }

  const typing = editor.viewers.filter((viewer) => viewer.typing && viewer.id !== editor.userId);
  const status = !editor.online ? "Offline" : editor.conflict ? "Conflict" :
    editor.saving ? "Saving…" : dirty ? "Unsaved changes" : "All changes saved";

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold text-slate-900">Collaborative notes</h4>
        <span role="status" className={editor.online && !editor.conflict && !dirty
          ? "text-xs text-emerald-700" : "text-xs text-amber-700"}>
          {status}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {editor.viewers.map((viewer) => (
          <span key={viewer.id} title={viewer.name}
            className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-800">
            {viewer.name.trim().split(/\s+/).slice(0, 2).map((name) => name[0]).join("").toUpperCase() || "?"}
          </span>
        ))}
        <span className="text-xs text-slate-500">
          {editor.online ? `${editor.viewers.length} viewing` : "Not connected"}
        </span>
      </div>
      {!editor.online && (
        <div role="status" className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
          {editor.error || "Connection lost or still connecting. Reconnecting automatically."}
          {dirty && " Your unsaved draft is kept here."}
          <button type="button" onClick={() => connection.current?.connect()}
            className="ml-2 font-semibold underline">Reconnect</button>
        </div>
      )}
      <textarea aria-label="Booking notes" value={editor.draft}
        disabled={!editor.note} maxLength={10000} rows={5}
        onChange={(event) => edit(event.target.value)}
        placeholder="Add shared notes for your team..."
        className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-900 outline-none focus:border-indigo-500 disabled:bg-slate-50"
      />
      <div className="flex justify-between gap-2 text-xs text-slate-500">
        <span aria-live="polite">{typing.length > 0 ? `${typing.map((viewer) => viewer.name).join(", ")} typing…` : " "}</span>
        <span>{editor.draft.length}/10000</span>
      </div>
      {editor.conflict && editor.note && (
        <div role="alert" className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-semibold">Someone saved a newer version.</p>
          <p>Your draft has not been overwritten. Review the latest saved notes:</p>
          <p className="max-h-32 overflow-y-auto whitespace-pre-wrap break-words rounded bg-white p-2">{editor.note.content || "(Empty notes)"}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setEditor((previous) => ({
              ...previous, draft: previous.note?.content ?? "", conflict: false, error: "",
            }))} className="rounded border bg-white px-3 py-2">Use latest</button>
            <button type="button" onClick={() => {
              if (!window.confirm("Replace the latest saved notes with your draft?")) return;
              setEditor((previous) => ({ ...previous, conflict: false, error: "" }));
            }} className="rounded bg-amber-800 px-3 py-2 text-white">Keep my draft</button>
          </div>
        </div>
      )}
      {editor.online && editor.error && (
        <p role="alert" className="text-xs text-red-700">{editor.error}{" "}
          <button type="button" className="font-semibold underline"
            onClick={() => setEditor((previous) => ({ ...previous, error: "" }))}>Retry save</button>
        </p>
      )}
    </section>
  );
}
