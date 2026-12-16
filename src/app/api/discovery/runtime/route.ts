import { rateLimit } from "@/lib/rate-limit";
import { getListItemDetails } from "@/lib/tmdb";

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  if (!id || !/^[1-9]\d{0,9}$/.test(id)) return Response.json({ error: "Invalid film ID" }, { status: 400 });
  if (!process.env.TMDB_API_KEY) return Response.json({ runtime: null });
  if (process.env.DATABASE_URL) {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
    const { allowed } = await rateLimit(`film-runtime:${ip}`, 120, 10 * 60 * 1000);
    if (!allowed) return Response.json({ runtime: null }, { status: 429 });
  }
  try {
    const { runtime } = await getListItemDetails(Number(id), "movie");
    return Response.json({ runtime: runtime && runtime > 0 ? runtime : null }, {
      headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" },
    });
  } catch {
    return Response.json({ runtime: null }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
