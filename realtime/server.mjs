import "dotenv/config";
import { createServer } from "node:http";
import { attachNotesServer } from "./notes-socket.mjs";
import { createNotesStore } from "./notes-store.mjs";

const origin = new URL(process.env.APP_URL ?? "http://localhost:3000").origin;
const port = Number(process.env.REALTIME_PORT ?? 3001);
const store = createNotesStore({
  databaseUrl: process.env.DATABASE_URL,
  tenantDatabaseUrl: process.env.TENANT_DATABASE_URL,
  sessionSecret: process.env.SESSION_SECRET,
});
const http = createServer((request, response) => {
  response.writeHead(request.url === "/health" ? 200 : 404, { "Content-Type": "text/plain" });
  response.end(request.url === "/health" ? "OK" : "Not found");
});
const io = attachNotesServer(http, { store, origin });
http.listen(port, process.env.REALTIME_HOST ?? "127.0.0.1", () => console.log(`ANSYNC realtime: http://localhost:${port}`));

async function shutdown() {
  await io.close();
  await store.close();
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
