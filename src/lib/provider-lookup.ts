import type { WatchAvailability, WatchCountry } from "./watch-providers";

type Items = Record<string, WatchAvailability>;
type ResolveItem = (item?: WatchAvailability) => void;
const queues = new Map<WatchCountry, Map<string, ResolveItem>>();
const pending = new Map<string, Promise<WatchAvailability | undefined>>();
const cache = new Map<string, { item: WatchAvailability; until: number }>();
let limitedUntil = 0;

export const providerRetryDelay = () => Math.max(0, limitedUntil - Date.now());

async function flush(country: WatchCountry, queue: Map<string, ResolveItem>) {
  while (queue.size) {
    const batch = [...queue.keys()].slice(0, 20).sort();
    const items: Items = await (async () => {
      if (providerRetryDelay()) return {};
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 35000);
      try {
        const response = await fetch(`/api/discovery/providers?country=${country}&titles=${encodeURIComponent(batch.join(","))}`, { signal: controller.signal });
        if (response.status === 429 && typeof window !== "undefined") {
          const seconds = Number(response.headers.get("Retry-After")) || 30;
          limitedUntil = Date.now() + Math.min(seconds, 600) * 1000;
        }
        if (!response.ok) return {};
        return (await response.json()).items ?? {};
      } catch { return {}; }
      finally { clearTimeout(timeout); }
    })();
    for (const key of batch) {
      const item = items[key];
      const id = `${country}:${key}`;
      if (item?.status === "available" && typeof window !== "undefined") {
        if (cache.size >= 2000) cache.delete(cache.keys().next().value!);
        cache.set(id, { item, until: Date.now() + 15 * 60 * 1000 });
      }
      queue.get(key)?.(item);
      queue.delete(key);
      pending.delete(id);
    }
  }
  queues.delete(country);
}

/** Coalesce simultaneous card/detail/Blend requests and share pending work by title. */
export async function loadProviderItems(country: WatchCountry, keys: string[]): Promise<Items> {
  const items = await Promise.all([...new Set(keys)].map(async key => {
    const id = `${country}:${key}`;
    const cached = cache.get(id);
    if (cached && cached.until > Date.now()) return [key, cached.item] as const;
    let lookup = pending.get(id);
    if (!lookup) {
      let queue = queues.get(country);
      if (!queue) {
        const next = new Map<string, ResolveItem>();
        queues.set(country, next);
        setTimeout(() => { void flush(country, next); }, 0);
        queue = next;
      }
      lookup = new Promise(resolve => queue.set(key, resolve));
      pending.set(id, lookup);
    }
    return [key, await lookup] as const;
  }));
  return Object.fromEntries(items.filter((entry): entry is readonly [string, WatchAvailability] => entry[1] !== undefined));
}
