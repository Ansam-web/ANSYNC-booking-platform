import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { io as connect } from "socket.io-client";
import { attachNotesServer } from "../realtime/notes-socket.mjs";

const origin = "http://localhost:3000";
const wait = (socket, event, predicate = () => true) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => {
    socket.off(event, listener);
    reject(new Error(`Timed out waiting for ${event}`));
  }, 5000);
  function listener(value) {
    if (!predicate(value)) return;
    clearTimeout(timer);
    socket.off(event, listener);
    resolve(value);
  }
  socket.on(event, listener);
});

function fixtureStore() {
  const notes = new Map([
    ["1:10", { content: "", version: 0, updatedBy: null }],
    ["1:11", { content: "", version: 0, updatedBy: null }],
    ["2:20", { content: "", version: 0, updatedBy: null }],
  ]);
  return {
    async authorize(cookie, tenantId) {
      const users = {
        "ansync_session=alice": { id: 1, name: "Alice", tenant: 1 },
        "ansync_session=bob": { id: 2, name: "Bob", tenant: 1 },
        "ansync_session=carol": { id: 3, name: "Carol", tenant: 2 },
      };
      const user = users[cookie];
      return user?.tenant === tenantId ? { id: user.id, name: user.name } : null;
    },
    async read(tenantId, bookingId) {
      return notes.get(`${tenantId}:${bookingId}`) ?? null;
    },
    async save(tenantId, bookingId, userId, content, expectedVersion) {
      const key = `${tenantId}:${bookingId}`;
      const current = notes.get(key);
      if (!current) return { ok: false, code: "NOT_FOUND" };
      if (current.version !== expectedVersion) {
        return { ok: false, code: "CONFLICT", note: current };
      }
      const note = { content, version: current.version + 1, updatedBy: userId };
      notes.set(key, note);
      return { ok: true, note };
    },
  };
}

async function setup(t) {
  const http = createServer();
  const io = attachNotesServer(http, { store: fixtureStore(), origin });
  await new Promise((resolve) => http.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${http.address().port}`;
  const clients = [];
  t.after(async () => {
    for (const client of clients) client.disconnect();
    await io.close();
  });
  function client(name, tenantId, bookingId, requestOrigin = origin, reconnect = false) {
    const socket = connect(url, {
      autoConnect: false,
      forceNew: true,
      reconnection: reconnect,
      reconnectionDelay: 300,
      reconnectionDelayMax: 300,
      randomizationFactor: 0,
      transports: ["websocket"],
      extraHeaders: { Origin: requestOrigin, Cookie: `ansync_session=${name}` },
      auth: { tenantId, bookingId },
    });
    clients.push(socket);
    return socket;
  }
  async function join(name, tenantId, bookingId) {
    const socket = client(name, tenantId, bookingId);
    const ready = wait(socket, "notes:ready");
    socket.connect();
    return { socket, initial: await ready };
  }
  return { client, join };
}

const save = (socket, content, expectedVersion) => socket.timeout(5000)
  .emitWithAck("notes:save", { content, expectedVersion });

test("viewers, typing, saved notes and conflict resolution are scoped to one booking room", async (t) => {
  const { join } = await setup(t);
  const { socket: alice, initial } = await join("alice", 1, 10);
  assert.equal(initial.note.version, 0);
  const viewers = wait(alice, "notes:presence", (list) => list.length === 2);
  const { socket: bob } = await join("bob", 1, 10);
  assert.deepEqual((await viewers).map((user) => user.name).sort(), ["Alice", "Bob"]);
  const { socket: otherBooking } = await join("alice", 1, 11);
  const { socket: otherTenant } = await join("carol", 2, 20);

  let leaked = false;
  for (const socket of [otherBooking, otherTenant]) {
    socket.on("notes:state", () => { leaked = true; });
    socket.on("notes:presence", (list) => {
      if (list.some((viewer) => viewer.name === "Bob")) leaked = true;
    });
  }

  const typing = wait(alice, "notes:presence", (list) => list.some((user) => user.name === "Bob" && user.typing));
  bob.emit("notes:typing", true);
  await typing;

  const update = wait(bob, "notes:state", (note) => note.version === 1);
  assert.equal((await save(alice, "First saved version", 0)).ok, true);
  assert.equal((await update).content, "First saved version");

  const conflict = await save(bob, "Stale draft", 0);
  assert.equal(conflict.code, "CONFLICT");
  assert.equal(conflict.note.content, "First saved version");

  const nextUpdate = wait(alice, "notes:state", (note) => note.version === 2);
  assert.equal((await save(bob, "Reviewed and merged", 1)).ok, true);
  assert.equal((await nextUpdate).content, "Reviewed and merged");
  assert.equal(leaked, false);

  const left = wait(alice, "notes:presence", (list) => list.length === 1);
  bob.disconnect();
  assert.equal((await left)[0].name, "Alice");
});

test("rejoining after disconnect obtains latest saved version; simultaneous saves cannot both win", async (t) => {
  const { join } = await setup(t);
  const { socket: alice } = await join("alice", 1, 10);
  const { socket: bob } = await join("bob", 1, 10);

  const results = await Promise.all([save(alice, "Alice draft", 0), save(bob, "Bob draft", 0)]);
  assert.equal(results.filter((result) => result.ok).length, 1);
  assert.equal(results.filter((result) => result.code === "CONFLICT").length, 1);

  bob.disconnect();
  assert.equal((await save(alice, "Changed while Bob was offline", 1)).ok, true);
  const reconnected = wait(bob, "notes:ready");
  bob.connect();
  assert.deepEqual((await reconnected).note, {
    content: "Changed while Bob was offline", version: 2, updatedBy: 1,
  });
});

test("rejects unauthorized tenant, unknown booking, missing session and foreign browser origin", async (t) => {
  const { client } = await setup(t);
  for (const [name, tenantId, bookingId, requestOrigin] of [
    ["alice", 2, 20, origin],
    ["alice", 1, 999, origin],
    ["unknown", 1, 10, origin],
    ["alice", 1, 10, "http://untrusted.example"],
  ]) {
    const socket = client(name, tenantId, bookingId, requestOrigin);
    const error = wait(socket, "connect_error");
    socket.connect();
    assert.ok(await error);
    assert.equal(socket.connected, false);
    socket.disconnect();
  }
});

test("automatically reconnects after an unexpected transport failure and refreshes the snapshot", async (t) => {
  const { join, client } = await setup(t);
  const { socket: alice } = await join("alice", 1, 10);
  const bob = client("bob", 1, 10, origin, true);
  const firstReady = wait(bob, "notes:ready");
  bob.connect();
  await firstReady;

  const disconnected = wait(bob, "disconnect");
  const readyAgain = wait(bob, "notes:ready", (initial) => initial.note.version === 1);
  bob.io.engine.close();
  await disconnected;
  assert.equal((await save(alice, "Saved during the interruption", 0)).ok, true);
  assert.equal((await readyAgain).note.content, "Saved during the interruption");
  assert.equal(bob.connected, true);
});
