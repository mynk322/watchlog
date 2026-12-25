import { DEFAULT_DISCOVERY_FILTERS, fitsDiscoveryFilters, isDiscoveryGem } from "./discovery-filters";
import { movieKey, type DiscoveryMovie } from "./discovery-types";

export const SWIPE_MOODS = ["Under 95m", "Feel-good", "Mind-bender", "Hidden Gem", "Date Night"] as const;
export type SwipeMood = typeof SWIPE_MOODS[number];

export function fitsSwipeMood(movie: DiscoveryMovie, mood: SwipeMood): boolean {
  switch (mood) {
    case "Under 95m":
      return movie.runtime !== null && movie.runtime > 0 && movie.runtime < 95;
    case "Feel-good":
      return fitsDiscoveryFilters(movie, { ...DEFAULT_DISCOVERY_FILTERS, mood: "Comfort watch" });
    case "Mind-bender":
      return fitsDiscoveryFilters(movie, { ...DEFAULT_DISCOVERY_FILTERS, mood: "Mind-bending" });
    case "Hidden Gem":
      return isDiscoveryGem(movie);
    case "Date Night":
      return !movie.genres.some(genre => ["Horror", "War"].includes(genre)) &&
        movie.genres.some(genre => ["Romance", "Comedy", "Drama", "Music"].includes(genre)) &&
        (movie.dailyVoteAverage ?? movie.voteAverage) >= 6.8;
  }
}

export function filterSwipeDeck(deck: DiscoveryMovie[], mood: SwipeMood | null, snoozedKeys: ReadonlySet<string>, ratedKeys: ReadonlySet<string>, skippedKeys: ReadonlySet<string>): DiscoveryMovie[] {
  return deck.filter(movie => {
    const key = movieKey(movie);
    return !snoozedKeys.has(key) && !ratedKeys.has(key) && !skippedKeys.has(key) && (mood === null || fitsSwipeMood(movie, mood));
  });
}
