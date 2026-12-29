import { getAdSenseAdsTxt } from "@/lib/ad-banners";

export const dynamic = "force-dynamic";

export function GET() {
  const entry = getAdSenseAdsTxt();
  return new Response(entry ?? "No advertising seller configured.\n", {
    status: entry ? 200 : 404,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": entry ? "public, max-age=3600" : "no-store",
    },
  });
}
