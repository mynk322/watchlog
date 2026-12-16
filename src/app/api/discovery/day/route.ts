import { discoveryDay } from "@/lib/discovery-day";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(discoveryDay(), { headers: { "Cache-Control": "no-store" } });
}
