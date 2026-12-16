import type { DiscoveryMovie } from "./discovery-types";

// Matches the app's existing India-first watch links; never infer location from an IP.
export const WATCH_COUNTRIES = { IN: "India", US: "United States", GB: "United Kingdom", CA: "Canada", AU: "Australia", DE: "Germany", FR: "France", JP: "Japan", BR: "Brazil", ES: "Spain", IT: "Italy", NZ: "New Zealand" } as const;
export type WatchCountry = keyof typeof WATCH_COUNTRIES;
export const isWatchCountry = (value: unknown): value is WatchCountry => typeof value === "string" && Object.hasOwn(WATCH_COUNTRIES, value);
export interface WatchProvider { id: number; name: string }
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
export const matchesServices = (availability: WatchAvailability | undefined, services: number[]) => streamingProviders(availability).some(provider => services.includes(provider.id));

/** Stable partition AFTER taste/mood ranking: no shipped weights or exclusions change. */
export function preferStreaming<T extends DiscoveryMovie>(movies: T[], availability: Record<string, WatchAvailability>, services: number[], only: boolean): T[] {
  if (!services.length) return movies;
  const matches = (movie: T) => matchesServices(availability[`${movie.tmdbId}:${movie.mediaType}`], services);
  return only ? movies.filter(matches) : [...movies.filter(matches), ...movies.filter(movie => !matches(movie))];
}
