import { Server } from "socket.io";

const validId = (value) => Number.isInteger(value) && value > 0 && value <= 2147483647;

export function attachNotesServer(httpServer, { store, origin }) {
  const io = new Server(httpServer, {
    cors: { origin, credentials: true },
    allowRequest: (request, callback) => callback(null, request.headers.origin === origin),
    maxHttpBufferSize: 64 * 1024,
  });

  io.use(async (socket, next) => {
    const { tenantId, bookingId } = socket.handshake.auth;
    if (!validId(tenantId) || !validId(bookingId)) return next(new Error("Invalid booking."));
    try {
      const user = await store.authorize(socket.handshake.headers.cookie, tenantId);
      if (!user) return next(new Error("Access denied."));
      if (!await store.read(tenantId, bookingId)) return next(new Error("Booking not found."));
      socket.data.scope = { tenantId, bookingId };
      socket.data.user = user;
      socket.data.room = `notes:${tenantId}:${bookingId}`;
      next();
    } catch (error) {
      console.error("Notes connection failed:", error);
      next(new Error("Notes service unavailable."));
    }
  });

  function broadcastPresence(room) {
    const viewers = new Map();
    for (const id of io.sockets.adapter.rooms.get(room) ?? []) {
      const socket = io.sockets.sockets.get(id);
      if (!socket?.data.user) continue;
      const { user, typing } = socket.data;
      const existing = viewers.get(user.id);
      viewers.set(user.id, { id: user.id, name: user.name, typing: Boolean(typing || existing?.typing) });
    }
    io.to(room).emit("notes:presence", [...viewers.values()]);
  }

  io.on("connection", (socket) => {
    const { scope, room, user } = socket.data;
    const { tenantId, bookingId } = scope;
    let typingTimer;
    let lastTyping = 0;
    let saving = false;
    let ready = false;

    async function stillAuthorized() {
      const current = await store.authorize(socket.handshake.headers.cookie, tenantId);
      if (!current || current.id !== user.id) {
        socket.emit("notes:unavailable", "Access to this workspace has changed.");
        socket.disconnect(true);
        return false;
      }
      return true;
    }

    function stopTyping() {
      clearTimeout(typingTimer);
      if (socket.data.typing) {
        socket.data.typing = false;
        broadcastPresence(room);
      }
    }

    socket.on("notes:typing", (typing) => {
      if (!ready || typeof typing !== "boolean") return;
      if (typing && Date.now() - lastTyping < 350) return;
      lastTyping = Date.now();
      clearTimeout(typingTimer);
      if (socket.data.typing !== typing) {
        socket.data.typing = typing;
        broadcastPresence(room);
      }
      if (typing) typingTimer = setTimeout(stopTyping, 3000);
    });

    socket.on("notes:save", async (request, acknowledge) => {
      if (typeof acknowledge !== "function") return;
      const { content, expectedVersion } = request ?? {};
      if (typeof content !== "string" || content.length > 10000 ||
          !Number.isInteger(expectedVersion) || expectedVersion < 0 || expectedVersion >= 2147483647) {
        return acknowledge({ ok: false, code: "INVALID" });
      }
      if (!ready || saving) return acknowledge({ ok: false, code: "BUSY" });
      saving = true;
      try {
        if (!await stillAuthorized()) return acknowledge({ ok: false, code: "FORBIDDEN" });
        const result = await store.save(tenantId, bookingId, user.id, content, expectedVersion);
        if (result.ok) io.to(room).emit("notes:state", result.note);
        acknowledge(result);
        stopTyping();
      } catch (error) {
        console.error("Notes save failed:", error);
        acknowledge({ ok: false, code: "UNAVAILABLE" });
      } finally {
        saving = false;
      }
    });

    const check = setInterval(async () => {
      try {
        if (!await stillAuthorized()) return;
        if (!await store.read(tenantId, bookingId)) {
          socket.emit("notes:unavailable", "Booking no longer exists.");
          socket.disconnect(true);
        }
      } catch {
        // Close this connection so stale authorization does not persist.
        socket.emit("notes:unavailable", "Notes service unavailable. Reopen the booking to retry.");
        socket.disconnect(true);
      }
    }, 15000);

    socket.on("disconnect", () => {
      clearTimeout(typingTimer);
      clearInterval(check);
      broadcastPresence(room);
    });

    // Join before the snapshot, so concurrent updates cannot fall into a gap.
    void (async () => {
      try {
        await socket.join(room);
        const note = await store.read(tenantId, bookingId);
        if (!note) {
          socket.emit("notes:unavailable", "Booking no longer exists.");
          socket.disconnect(true);
          return;
        }
        if (!socket.connected) return;
        ready = true;
        socket.emit("notes:ready", { note, userId: user.id });
        broadcastPresence(room);
      } catch (error) {
        console.error("Notes snapshot failed:", error);
        socket.disconnect(true);
      }
    })();
  });

  return io;
}
