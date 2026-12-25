import { readiness } from "@/lib/health-probes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const result = await readiness();
  return Response.json(result.body, {
    status: result.statusCode, headers: { "Cache-Control": "no-store" },
  });
}
