import { diverseBlendPicks } from "./blend-diversity";
import { movieKey, type DiscoveryMovie } from "./discovery-types";
import type { WatchAvailability, WatchCountry } from "./watch-providers";

export function homeWatchOffers(item?: WatchAvailability) {
  // A successful lookup alone is not an offer. Unknown, empty, or unlinked data fails closed.
  if (item?.status !== "available" || !item.link?.startsWith("https://www.themoviedb.org/")) return [];
  return [
    { label: "Subscription", providers: item.subscription },
    { label: "Free", providers: item.free },
    { label: "With ads", providers: item.ads },
    { label: "Rent", providers: item.rent },
    { label: "Buy", providers: item.buy },
  ].filter(group => Array.isArray(group.providers) && group.providers.length > 0);
}

export function watchableBlendPicks(ranked: DiscoveryMovie[], availability: Record<string, WatchAvailability>) {
  // Filter BEFORE taking six/diversifying, so unavailable films cannot displace eligible ones.
  return diverseBlendPicks(ranked.filter(movie => homeWatchOffers(availability[movieKey(movie)]).length > 0));
}

export interface WatchableBlend {
  picks: DiscoveryMovie[];
  availability: Record<string, WatchAvailability>;
  failed: boolean;
}

export async function loadWatchableBlend(ranked: DiscoveryMovie[], country: WatchCountry, signal: AbortSignal): Promise<WatchableBlend> {
  const result: WatchableBlend = { picks: [], availability: {}, failed: false };
  // Reuse the public, throttled provider API: at most four 20-title batches, only on results.
  // Never fill missing slots with theatrical, unverified, or unavailable candidates.
  const candidates = ranked.slice(0, 80);
  try {
    for (let i = 0; i < candidates.length; i += 20) {
      if (signal.aborted) throw new Error("Lookup cancelled");
      const keys = candidates.slice(i, i + 20).map(movieKey);
      const response = await fetch(`/api/discovery/providers?country=${country}&titles=${encodeURIComponent(keys.join(","))}`, { signal });
      if (!response.ok) throw new Error("Availability unavailable");
      const data = await response.json() as { items?: Record<string, WatchAvailability> };
      for (const key of keys) {
        const item = data.items?.[key];
        if (item) result.availability[key] = item;
        if (!item || item.status === "unavailable") result.failed = true;
      }
      result.picks = watchableBlendPicks(ranked, result.availability);
      if (result.picks.length === 6 || result.failed) break;
    }
  } catch { result.failed = true; }
  return result;
}
