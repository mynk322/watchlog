import { diverseBlendPicks } from "./blend-diversity";
import { movieKey, type DiscoveryMovie } from "./discovery-types";
import { loadProviderItems } from "./provider-lookup";
import { collapseProviderVariants, type WatchAvailability, type WatchCountry } from "./watch-providers";

export function homeWatchOffers(item?: WatchAvailability) {
  // A successful lookup alone is not an offer. Unknown, empty, or unlinked data fails closed.
  if (item?.status !== "available" || !item.link?.startsWith("https://www.themoviedb.org/")) return [];
  return [
    { label: "Subscription", providers: item.subscription },
    { label: "Free", providers: item.free },
    { label: "With ads", providers: item.ads },
    { label: "Rent", providers: item.rent },
    { label: "Buy", providers: item.buy },
  ].filter(group => Array.isArray(group.providers) && group.providers.length > 0)
    .map(group => ({ ...group, providers: collapseProviderVariants(group.providers) }));
}

export function watchableBlendPicks(ranked: DiscoveryMovie[], availability: Record<string, WatchAvailability>, limit?: number) {
  // Filter before diversifying so unavailable films cannot displace eligible ones.
  return diverseBlendPicks(ranked.filter(movie => homeWatchOffers(availability[movieKey(movie)]).length > 0), limit);
}

export interface WatchableBlend {
  picks: DiscoveryMovie[];
  availability: Record<string, WatchAvailability>;
  failed: boolean;
}

export function displayBlendPicks(ranked: DiscoveryMovie[], result: WatchableBlend, limit?: number) {
  if (result.picks.length || !result.failed) return result.picks;
  return diverseBlendPicks(ranked.slice(0, 80).filter(movie => result.availability[movieKey(movie)]?.status !== "available"), limit);
}

export async function loadWatchableBlend(ranked: DiscoveryMovie[], country: WatchCountry, signal: AbortSignal, limit = 6): Promise<WatchableBlend> {
  const result: WatchableBlend = { picks: [], availability: {}, failed: false };
  // Reuse the public, throttled provider API: at most four 20-title batches, only on results.
  const candidates = ranked.slice(0, 80);
  let cancel!: () => void;
  const stopped = new Promise<Record<string, WatchAvailability>>(resolve => { cancel = () => resolve({}); });
  signal.addEventListener("abort", cancel, { once: true });
  try {
    for (let i = 0; i < candidates.length; i += 20) {
      if (signal.aborted) throw new Error("Lookup cancelled");
      const keys = candidates.slice(i, i + 20).map(movieKey);
      const items = await Promise.race([loadProviderItems(country, keys), stopped]);
      for (const key of keys) {
        const item = items[key];
        if (item) result.availability[key] = item;
        if (!item || item.status === "unavailable") result.failed = true;
      }
      result.picks = watchableBlendPicks(ranked, result.availability, limit);
      if (result.picks.length === limit || result.failed) break;
    }
  } catch { result.failed = true; }
  finally { signal.removeEventListener("abort", cancel); }
  return result;
}
