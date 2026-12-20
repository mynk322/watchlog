import { rateLimit } from "@/lib/rate-limit";
import { getDetailExtras } from "@/lib/tmdb";

const empty = { trailerId: null, similar: [] };
const noStore = { "Cache-Control": "no-store" };
let windowStart = -1;
let requests = 0;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = params.get("id");
  const type = params.get("type");
  if (!id || !/^[1-9]\d{0,9}$/.test(id) || (type !== "movie" && type !== "tv")) {
    return Response.json({ error: "Invalid title" }, { status: 400 });
  }
  if (!process.env.TMDB_API_KEY) return Response.json(empty, { headers: noStore });

  if (process.env.DATABASE_URL) {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
    const { allowed, resetAt } = await rateLimit(`film-details:${ip}`, 60, 10 * 60 * 1000);
    if (!allowed) return Response.json(empty, {
      status: 429, headers: { ...noStore, "Retry-After": String(Math.max(1, Math.ceil((resetAt - Date.now()) / 1000))) },
    });
  }
  const minute = Math.floor(Date.now() / 60_000);
  if (minute !== windowStart) {
    windowStart = minute;
    requests = 0;
  }
  if (requests >= 120) return Response.json(empty, { status: 429, headers: noStore });
  requests += 1;
  try {
    return Response.json(await getDetailExtras(Number(id), type), {
      headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" },
    });
  } catch {
    return Response.json(empty, { status: 503, headers: noStore });
  }
}
