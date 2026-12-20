import type { DiscoveryMovie } from "./discovery-types";

// Matches the app's existing India-first watch links; never infer location from an IP.
export const WATCH_COUNTRIES = { IN: "India", US: "United States", GB: "United Kingdom", CA: "Canada", AU: "Australia", DE: "Germany", FR: "France", JP: "Japan", BR: "Brazil", ES: "Spain", IT: "Italy", NZ: "New Zealand" } as const;
export type WatchCountry = keyof typeof WATCH_COUNTRIES;
export const isWatchCountry = (value: unknown): value is WatchCountry => typeof value === "string" && Object.hasOwn(WATCH_COUNTRIES, value);
export interface WatchProvider { id: number; name: string; channelIds?: number[] }
export interface WatchAvailability {
  status: "available" | "unavailable";
  link: string | null;
  subscription: WatchProvider[];
  free: WatchProvider[];
  ads: WatchProvider[];
  rent: WatchProvider[];
  buy: WatchProvider[];
}
export const streamingProviders = (availability?: WatchAvailability) => availability?.status === "available" ? [...availability.subscription, ...availability.free, ...availability.ads] : [];

export function baseProviderName(name: string) {
  const trimmed = name.trim();
  const base = /^the roku channel$/i.test(trimmed) ? trimmed
    : trimmed.replace(/\s+(?:Apple TV|Amazon(?: Prime Video)?|Roku(?: Premium)?|YouTube(?: TV)?) Channels?$/i, "");
  return planProviderName(base);
}

export function planProviderName(name: string) {
  if (/^Netflix (?:Standard with Ads|Basic with Ads|with Ads|Premium)$/i.test(name)) return "Netflix";
  if (/^Amazon Prime Video with Ads$/i.test(name)) return "Amazon Prime Video";
  if (/^Paramount(?:\+| Plus)(?: Essential| Premium| with Showtime)?$/i.test(name)) return "Paramount+";
  if (/^Peacock Premium(?: Plus)?$/i.test(name)) return "Peacock";
  if (/^fubo$/i.test(name)) return "fuboTV";
  return name;
}

export const providerKey = (provider: WatchProvider) => baseProviderName(provider.name).normalize("NFKC").toLowerCase().replace(/\bplus\b/g, "+").replace(/[\s-]+/g, "");

const providerSearchKey = (name: string) => name.normalize("NFKC").toLowerCase().replaceAll("+", "plus").replace(/[\s-]+/g, "");

export function searchWatchServices(services: WatchProvider[], search: string) {
  const query = search.trim().toLowerCase();
  const key = providerSearchKey(query);
  return services.filter(service => service.name.toLowerCase().includes(query) || (key && providerSearchKey(service.name).includes(key)));
}

export function collapseProviderVariants<T extends WatchProvider>(providers: T[]) {
  const seen = new Set<string>();
  return providers.flatMap(provider => {
    const key = providerKey(provider);
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ ...provider, name: baseProviderName(provider.name) }];
  });
}

export function providerMatchesServices(provider: WatchProvider, services: number[], catalog: WatchProvider[] = []) {
  return services.includes(provider.id) || (services.length > 0 && catalog.some(service => services.includes(service.id) && providerKey(service) === providerKey(provider)));
}

export const matchesServices = (availability: WatchAvailability | undefined, services: number[], catalog?: WatchProvider[]) =>
  streamingProviders(availability).some(provider => providerMatchesServices(provider, services, catalog));

/** Stable partition AFTER taste/mood ranking: no shipped weights or exclusions change. */
export function preferStreaming<T extends DiscoveryMovie>(movies: T[], availability: Record<string, WatchAvailability>, services: number[], only: boolean, catalog?: WatchProvider[]): T[] {
  if (!services.length) return movies;
  const matches = (movie: T) => matchesServices(availability[`${movie.tmdbId}:${movie.mediaType}`], services, catalog);
  return only ? movies.filter(matches) : [...movies.filter(matches), ...movies.filter(movie => !matches(movie))];
}
