import { homeWatchOffers } from "./blend-watchability";
import { DAY_MS } from "./discovery-day";
import { isReleasedDiscoveryFilm } from "./discovery-filters";
import { movieKey, type DiscoveryMovie } from "./discovery-types";
import { isRecommendationEligible } from "./pick-eligibility";
import { matchesServices, type WatchAvailability, type WatchProvider } from "./watch-providers";

interface FreshOptions { minRating?: number; maxAgeDays?: number; limit?: number }

export function freshReleaseCandidates(ranked: DiscoveryMovie[], day: string, { minRating, maxAgeDays = 3 * 365 }: FreshOptions = {}) {
  return ranked.filter(movie => {
    if (!isRecommendationEligible(movie, day, minRating) || !isReleasedDiscoveryFilm(movie, day)) return false;
    const releaseDate = movie.releaseDate ?? `${movie.releaseYear}-12-31`;
    return Date.parse(day) - Date.parse(releaseDate) <= maxAgeDays * DAY_MS;
  });
}

export function freshOnServicesPicks(ranked: DiscoveryMovie[], day: string, availability: Record<string, WatchAvailability>,
  services: number[], serviceCatalog?: WatchProvider[], options?: FreshOptions) {
  if (!services.length) return [];
  return freshReleaseCandidates(ranked, day, options).filter(movie => {
    const item = availability[movieKey(movie)];
    return homeWatchOffers(item).length > 0 && matchesServices(item, services, serviceCatalog);
  }).slice(0, Math.max(0, options?.limit ?? 6));
}
