import { discoveryDay } from "@/lib/discovery-day";
import { loadFeaturedFilmographies, loadFilmography, loadFilmPeople } from "@/lib/filmography-source";
import { rateLimit } from "@/lib/rate-limit";

const ID = /^[1-9]\d{0,9}$/;
const noCacheHeaders = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const film = params.get("film");
  const person = params.get("person");
  const role = params.get("role");
  const validPerson = person !== null && ID.test(person) && (role === "director" || role === "actor");
  if (film !== null ? !ID.test(film) : person !== null ? !validPerson : params.get("featured") !== "1") {
    return Response.json({ error: "Invalid filmography request" }, { status: 400 });
  }
  const configured = Boolean(process.env.TMDB_API_KEY);
  if (configured && process.env.DATABASE_URL) {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
    const { allowed, resetAt } = await rateLimit(`filmography:${ip}`, 120, 10 * 60 * 1000);
    if (!allowed) return Response.json({ error: "Too many filmography lookups. Try again shortly." }, { status: 429, headers: { ...noCacheHeaders, "Retry-After": String(Math.max(1, Math.ceil((resetAt - Date.now()) / 1000))) } });
  }
  // A bundled answer standing in for an unreachable TMDB must not be cached downstream.
  const headers = (live: boolean) => live || !configured ? { "Cache-Control": "public, max-age=3600, s-maxage=86400" } : noCacheHeaders;

  if (film !== null) {
    const { people, live } = await loadFilmPeople(Number(film));
    return Response.json({ people }, { headers: headers(live) });
  }
  const { day } = discoveryDay();
  if (validPerson) {
    const { data, live } = await loadFilmography(Number(person), role as "director" | "actor", day);
    if (!data) return Response.json({ error: "This filmography isn’t available right now." }, { status: 404, headers: noCacheHeaders });
    return Response.json(data, { headers: headers(live) });
  }
  const { featured, live } = await loadFeaturedFilmographies(day);
  return Response.json({ featured }, { headers: headers(live) });
}
