import { discoveryDay } from "@/lib/discovery-day";
import { rateLimit } from "@/lib/rate-limit";
import { getWeeklyDrops } from "@/lib/tmdb";
import { isWatchCountry } from "@/lib/watch-providers";

export async function GET(request: Request) {
  const country = new URL(request.url).searchParams.get("country") ?? "IN";
  if (!isWatchCountry(country)) return Response.json({ error: "Unsupported country" }, { status: 400 });
  if (!process.env.TMDB_API_KEY) return Response.json({ movies: [] });
  if (process.env.DATABASE_URL) {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
    const { allowed } = await rateLimit(`fresh-releases:${ip}`, 60, 10 * 60 * 1000);
    if (!allowed) return Response.json({ movies: [] }, { status: 429, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const movies = await getWeeklyDrops(country, discoveryDay().day);
    return Response.json({ movies }, { headers: { "Cache-Control": "public, max-age=900, s-maxage=3600" } });
  } catch {
    return Response.json({ movies: [] }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
