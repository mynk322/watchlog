import { homeWatchOffers } from "./blend-watchability";
import { movieKey, type DiscoveryMovie } from "./discovery-types";
import { isRecommendationEligible } from "./pick-eligibility";
import { preferStreaming, type WatchAvailability, type WatchProvider } from "./watch-providers";

export function similarFilmCandidates(movies: DiscoveryMovie[], seed: DiscoveryMovie, day: string) {
  const seen = new Set([movieKey(seed)]);
  return movies.filter(movie => {
    const key = movieKey(movie);
    if (movie.mediaType !== "MOVIE" || seen.has(key) || !isRecommendationEligible(movie, day)) return false;
    seen.add(key);
    return true;
  }).slice(0, 20);
}

export function watchableSimilarFilms(movies: DiscoveryMovie[], availability: Record<string, WatchAvailability>,
  services: number[], only: boolean, serviceCatalog: WatchProvider[]) {
  const watchable = movies.filter(movie => homeWatchOffers(availability[movieKey(movie)]).length > 0);
  return preferStreaming(watchable, availability, services, only, serviceCatalog).slice(0, 10);
}
