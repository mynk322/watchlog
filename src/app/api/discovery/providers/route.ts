import { getWatchAvailability, getWatchServices } from "@/lib/tmdb-watch-providers";
import { isWatchCountry } from "@/lib/watch-providers";
import { rateLimit } from "@/lib/rate-limit";

const cacheHeaders = { "Cache-Control": "public, max-age=900, s-maxage=900" };
const noCacheHeaders = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const country = params.get("country") ?? "IN";
  if (!isWatchCountry(country)) return Response.json({ error: "Unsupported country" }, { status: 400 });
  const keys = params.get("titles");
  const titles = keys === null ? [] : [...new Set(keys.split(","))];
  if (titles.length > 20 || titles.some(key => !/^[1-9]\d{0,9}:(MOVIE|TV)$/.test(key))) {
    return Response.json({ error: "Provide up to 20 valid title IDs" }, { status: 400 });
  }
  // Use the existing shared Postgres throttle, including for anonymous callers.
  // No-secret preview makes no upstream calls; TMDB-only local checks need no DB.
  if (process.env.TMDB_API_KEY && process.env.DATABASE_URL) {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
    const { allowed, resetAt } = await rateLimit(`watch-providers:${ip}`, 120, 10 * 60 * 1000);
    if (!allowed) return Response.json({ error: "Too many availability checks. Try again shortly." }, {
      status: 429, headers: { ...noCacheHeaders, "Retry-After": String(Math.max(1, Math.ceil((resetAt - Date.now()) / 1000))) },
    });
  }
  if (keys === null) {
    const data = await getWatchServices(country);
    return Response.json(data, { headers: data.status === "available" ? cacheHeaders : noCacheHeaders });
  }
  const items: Record<string, Awaited<ReturnType<typeof getWatchAvailability>>> = {};
  // Bounded concurrency even for a cold cache.
  for (let i = 0; i < titles.length; i += 5) {
    await Promise.all(titles.slice(i, i + 5).map(async key => {
      const [id, type] = key.split(":");
      items[key] = await getWatchAvailability(Number(id), type as "MOVIE" | "TV", country);
    }));
  }
  return Response.json({ items }, { headers: Object.values(items).every(item => item.status === "available") ? cacheHeaders : noCacheHeaders });
}
