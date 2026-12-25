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

const editorialWithoutVotes = new Set(STARTER_CATALOG.filter(movie => movie.voteCount === undefined).map(movieKey));

function voteOrder(movie: DiscoveryMovie) {
  return movie.voteCount ?? (editorialWithoutVotes.has(movieKey(movie)) ? 1500 : 0);
}

const byVoteCount = (a: DiscoveryMovie, b: DiscoveryMovie) => voteOrder(b) - voteOrder(a);
const starterReach = [...STARTER_CATALOG].sort(byVoteCount);

export function buildSwipeDeck(catalog: DiscoveryMovie[], day: string, includeGems = false) {
  const eligible = catalog.filter(movie => movie.mediaType === "MOVIE" && movie.genres.length && isRecommendationEligible(
    movie, day, undefined, undefined, includeGems && isDiscoveryGem(movie) ? MIN_GEM_VOTES : undefined,
  ));
  const byKey = new Map(eligible.map(movie => [movieKey(movie), movie]));
  const opener = starterReach.flatMap(movie => byKey.get(movieKey(movie)) ?? []).slice(0, 12);
  const openingKeys = new Set(opener.map(movieKey));
  const remaining = eligible.filter(movie => !openingKeys.has(movieKey(movie))).sort(byVoteCount);
  return [...opener, ...remaining];
}
