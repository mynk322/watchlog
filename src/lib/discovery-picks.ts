import { isDiscoveryGem, MIN_GEM_VOTES } from "./discovery-filters";
import { rankDiscovery, type Mood } from "./discovery-ranking";
import { movieKey, type DiscoveryMovie, type TasteEntry } from "./discovery-types";
import { isRecommendationEligible } from "./pick-eligibility";
import { STARTER_CATALOG } from "./starter-catalog";

export function rankDiscoveryPicks(catalog: DiscoveryMovie[], entries: TasteEntry[], mood: Mood, day: string, includeGems = false) {
  const ranked = rankDiscovery(catalog.filter(movie => isRecommendationEligible(movie, day, undefined, undefined,
    includeGems && isDiscoveryGem(movie) ? MIN_GEM_VOTES : undefined)), entries, mood, day);
  const loves = entries.filter(entry => entry.action === "love" && entry.movie.genres.length).map(entry => entry.movie);
  if (!loves.length) return ranked;

  const strong = new Set(ranked.filter(movie => (movie.dailyVoteAverage ?? movie.voteAverage) >= 7 && loves.some(love => {
    const shared = movie.genres.filter(genre => love.genres.includes(genre)).length;
    return shared >= 2 || (shared === 1 && love.genres.length === 1 && movie.genres.length <= 2);
  })));
  return [...ranked.filter(movie => strong.has(movie)), ...ranked.filter(movie => !strong.has(movie))];
}

const swipeOpener = STARTER_CATALOG.slice(0, 12);

export function buildSwipeDeck(catalog: DiscoveryMovie[], day: string) {
  const eligible = catalog.filter(movie => movie.mediaType === "MOVIE" && movie.genres.length && isRecommendationEligible(movie, day));
  const byKey = new Map(eligible.map(movie => [movieKey(movie), movie]));
  const opener = swipeOpener.flatMap(movie => byKey.get(movieKey(movie)) ?? []);
  const openingKeys = new Set(opener.map(movieKey));
  const remaining = eligible.filter(movie => !openingKeys.has(movieKey(movie))).sort((a, b) => (b.voteCount ?? 0) - (a.voteCount ?? 0));
  return [...opener, ...remaining];
}
