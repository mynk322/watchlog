import { isWatchCountry, type WatchCountry, type WatchProvider } from "./watch-providers";

export interface StreamingPreferences { country: WatchCountry; services: number[]; only: boolean }
export const DEFAULT_STREAMING: StreamingPreferences = { country: "IN", services: [], only: false };

export function validStreamingPreferences(preferences: StreamingPreferences, available: WatchProvider[]): StreamingPreferences {
  if (!preferences.services.length) return preferences;
  const services = [...new Set(preferences.services.flatMap(id => {
    const service = available.find(provider => provider.id === id) ?? available.find(provider => provider.channelIds?.includes(id));
    return service ? [service.id] : [];
  }))];
  return services.length === preferences.services.length && services.every((id, index) => id === preferences.services[index])
    ? preferences : { ...preferences, services, only: preferences.only && services.length > 0 };
}
const EVENT = "watchlog:streaming-changed";
const cache = new Map<string, { raw: string | null; value: StreamingPreferences }>();
const temporary = new Map<string, StreamingPreferences>();
const keyFor = (scope?: string) => `watchlog:streaming:v1:${scope ?? "guest"}`;

export function parseStreamingPreferences(value: unknown): StreamingPreferences {
  if (!value || typeof value !== "object") return DEFAULT_STREAMING;
  const data = value as Partial<StreamingPreferences>;
  return { country: isWatchCountry(data.country) ? data.country : "IN", services: Array.isArray(data.services) ? [...new Set(data.services.filter(id => Number.isSafeInteger(id) && id > 0))].slice(0, 100) : [], only: data.only === true };
}
export function getStreamingPreferences(scope?: string) {
  if (typeof window === "undefined") return DEFAULT_STREAMING;
  const key = keyFor(scope);
  if (temporary.has(key)) return temporary.get(key)!;
  try {
    const raw = localStorage.getItem(key);
    const previous = cache.get(key);
    if (previous?.raw === raw) return previous.value;
    const value = parseStreamingPreferences(raw ? JSON.parse(raw) : null);
    cache.set(key, { raw, value });
    return value;
  } catch { return DEFAULT_STREAMING; }
}
export function saveStreamingPreferences(value: StreamingPreferences, scope?: string): boolean {
  const key = keyFor(scope);
  let persisted = true;
  try { localStorage.setItem(key, JSON.stringify(value)); temporary.delete(key); }
  catch { temporary.set(key, value); persisted = false; }
  window.dispatchEvent(new Event(EVENT));
  return persisted;
}
export function subscribeStreaming(callback: () => void, scope?: string) {
  const storage = (event: StorageEvent) => { if (event.key === keyFor(scope) || event.key === null) { temporary.delete(keyFor(scope)); callback(); } };
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", storage);
  return () => { window.removeEventListener(EVENT, callback); window.removeEventListener("storage", storage); };
}
