import "server-only";
import { baseProviderName, planProviderName, providerKey, type WatchAvailability, type WatchCountry, type WatchProvider } from "./watch-providers";

interface RawProvider { provider_id: number; provider_name: string; display_priority?: number; display_priorities?: Partial<Record<WatchCountry, number>> }
interface RawRegion { link?: string; flatrate?: RawProvider[]; free?: RawProvider[]; ads?: RawProvider[]; rent?: RawProvider[]; buy?: RawProvider[] }
const cache = new Map<string, { until: number; data: Promise<unknown> }>();
const DAY = 24 * 60 * 60 * 1000;
const unavailable: WatchAvailability = { status: "unavailable", link: null, subscription: [], free: [], ads: [], rent: [], buy: [] };
// TMDB's provider directory mixes subscriptions with storefronts and doesn't expose
// monetization types. Keep the picker to recognized subscription service IDs.
const subscriptionIds = new Set([
  8, 9, 11, 15, 29, 30, 39, 47, 63, 64, 84, 99, 100, 109, 110, 119,
  149, 175, 178, 190, 230, 232, 237, 258, 273, 283, 307, 309, 315, 337,
  350, 357, 381, 386, 393, 444, 447, 474, 475, 476, 482, 531, 532, 546,
  551, 554, 561, 583, 692, 1715, 1773, 1825, 1899, 1968, 2241, 2303,
  2336, 2616, 2744,
]);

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
    const priority = (provider: RawProvider) => provider.display_priorities?.[country] ?? provider.display_priority ?? Number.MAX_SAFE_INTEGER;
    const rows = [...movies.results, ...tv.results];
    const subscriptions = rows.filter(row => subscriptionIds.has(row.provider_id));
    const variants = providers(rows).filter(provider => !subscriptionIds.has(provider.id) && baseProviderName(provider.name) !== provider.name.trim());
    const services = new Map<string, WatchProvider>();
    for (const service of providers(subscriptions.sort((a, b) => priority(a) - priority(b)))) {
      const name = planProviderName(service.name);
      const first = services.get(name);
      if (first) {
        first.channelIds = [...(first.channelIds ?? []), service.id];
      } else {
        const channelIds = variants.filter(variant => providerKey(variant) === providerKey(service)).map(variant => variant.id);
        services.set(name, { ...service, name, ...(channelIds.length ? { channelIds } : {}) });
      }
    }
    return { status: "available" as const, services: [...services.values()] };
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
