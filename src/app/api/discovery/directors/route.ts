import { rateLimit } from "@/lib/rate-limit";
import { getCredits } from "@/lib/tmdb";

export async function GET(request: Request) {
  const ids = new URL(request.url).searchParams.get("ids")?.split(",") ?? [];
  if (!ids.length || ids.length > 20 || !ids.every(id => /^[1-9]\d{0,9}$/.test(id))) return Response.json({ error: "Invalid film IDs" }, { status: 400 });
  if (!process.env.TMDB_API_KEY) return Response.json({ directors: {} });
  if (process.env.DATABASE_URL) {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
    const { allowed } = await rateLimit(`film-directors:${ip}`, 60, 10 * 60 * 1000);
    if (!allowed) return Response.json({ directors: {} }, { status: 429 });
  }
  const results = await Promise.all(ids.map(async id => {
    const { cast, directors } = await getCredits(Number(id), "movie", Infinity);
    // getCredits reports an upstream failure as empty credits; leave those unknown.
    return cast.length || directors.length ? [id, directors.map(person => person.name)] as const : null;
  }));
  const found = results.filter(result => result !== null);
  return Response.json({ directors: Object.fromEntries(found) }, {
    headers: { "Cache-Control": found.length === ids.length ? "public, max-age=3600, s-maxage=86400" : "no-store" },
  });
}
