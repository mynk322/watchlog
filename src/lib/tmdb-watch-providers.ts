import "server-only";
import type { WatchAvailability, WatchCountry, WatchProvider } from "./watch-providers";

interface RawProvider { provider_id: number; provider_name: string; display_priority?: number }
interface RawRegion { link?: string; flatrate?: RawProvider[]; free?: RawProvider[]; ads?: RawProvider[]; rent?: RawProvider[]; buy?: RawProvider[] }
const cache = new Map<string, { until: number; data: Promise<unknown> }>();
const DAY = 24 * 60 * 60 * 1000;
const unavailable: WatchAvailability = { status: "unavailable", link: null, subscription: [], free: [], ads: [], rent: [], buy: [] };

async function request<T>(path: string): Promise<T> {
  const token = process.env.TMDB_API_KEY;
  if (!token) throw new Error("Watch availability is not configured");
  const existing = cache.get(path);
  if (existing && existing.until > Date.now()) return existing.data as Promise<T>;
  const data = (async () => {
    const response = await fetch(`https://api.themoviedb.org/3${path}`, {
      headers: { Authorization: `Bearer ${token}`, accept: "application/json" },
      // One freshness clock: a Next data-cache hit must not restart our local TTL.
      cache: "no-store", signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error("Watch availability temporarily unavailable");
    return response.json() as Promise<T>;
  })();
  // Bound memory, share in-flight requests, and never retain upstream failures.
  if (cache.size >= 2500) cache.delete(cache.keys().next().value!);
  const entry = { until: Date.now() + DAY, data };
  cache.set(path, entry);
  try { return await data; }
  catch (error) { if (cache.get(path) === entry) cache.delete(path); throw error; }
}

function providers(rows: RawProvider[] = []): WatchProvider[] {
  return [...new Map(rows.filter(row => Number.isSafeInteger(row.provider_id) && typeof row.provider_name === "string").map(row => [row.provider_id, { id: row.provider_id, name: row.provider_name }])).values()];
}

export async function getWatchServices(country: WatchCountry) {
  try {
    const [movies, tv] = await Promise.all(["movie", "tv"].map(type => request<{ results: RawProvider[] }>(`/watch/providers/${type}?language=en-US&watch_region=${country}`)));
    return { status: "available" as const, services: providers([...movies.results, ...tv.results]) };
  } catch { return { status: "unavailable" as const, services: [] }; }
}

export async function getWatchAvailability(id: number, mediaType: "MOVIE" | "TV", country: WatchCountry): Promise<WatchAvailability> {
  try {
    // TMDB returns all countries in one response. Cache by title, not by country.
    const data = await request<{ results: Record<string, RawRegion> }>(`/${mediaType === "TV" ? "tv" : "movie"}/${id}/watch/providers`);
    const region = data.results[country];
    const link = region?.link && /^https:\/\/www\.themoviedb\.org\//.test(region.link) ? region.link : null;
    return { status: "available", link, subscription: providers(region?.flatrate), free: providers(region?.free), ads: providers(region?.ads), rent: providers(region?.rent), buy: providers(region?.buy) };
  } catch { return unavailable; }
}
