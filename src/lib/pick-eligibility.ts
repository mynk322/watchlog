import { DAY_MS, isDiscoveryDay } from "./discovery-day";
import { movieKey, type DiscoveryMovie } from "./discovery-types";
import { STARTER_CATALOG } from "./starter-catalog";

const editorial = new Map(STARTER_CATALOG.map(movie => [movieKey(movie), movie]));
const MIN_RATING = 6;

type PickEvidence = Pick<DiscoveryMovie, "tmdbId" | "mediaType" | "releaseYear" | "releaseDate" | "voteAverage" | "dailyVoteAverage" | "voteCount">;

export function isRecommendationEligible(movie: PickEvidence, day: string, minimumRating = MIN_RATING, minimumAge = 0, minimumVotes = 500) {
  const rating = movie.dailyVoteAverage ?? movie.voteAverage;
  if (!Number.isFinite(movie.voteAverage) || movie.voteAverage < MIN_RATING || !Number.isFinite(rating) ||
    rating < minimumRating || movie.releaseYear === null) return false;

  // The pinned starter collection predates live metadata. Its published year
  // and rating can fill missing evidence, but never override contrary live data.
  const known = editorial.get(movieKey(movie));
  const trusted = known?.releaseYear === movie.releaseYear && known.voteAverage >= minimumRating;
  const date = movie.releaseDate ?? (trusted ? `${movie.releaseYear}-12-31` : null);
  if (!isDiscoveryDay(date) || Number(date.slice(0, 4)) !== movie.releaseYear ||
    !(Date.parse(day) - Date.parse(date) >= minimumAge * DAY_MS)) return false;

  return movie.voteCount === undefined ? trusted : Number.isSafeInteger(movie.voteCount) && movie.voteCount >= minimumVotes;
}
