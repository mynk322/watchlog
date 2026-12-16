import { fitsMood, MOODS, recommendationReason, tasteGenres } from "@/lib/discovery-ranking";
import { movieKey, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import type { TasteUser } from "./movielens";

type LiveMetadata = { vote_average?: number; vote_count?: number };
type Observation = {
  date: string;
  entries: TasteEntry[];
  profile: TasteUser;
  mappedIds: ReadonlySet<number>;
  picks: DiscoveryMovie[];
  trends: ReadonlySet<string>;
  recommendations: ReadonlyMap<string, ReadonlySet<string>>;
  metadata: ReadonlyMap<string, LiveMetadata>;
};

export function observeLiveQuality({ date, entries, profile, mappedIds, picks, trends, recommendations, metadata }: Observation) {
  const loves = entries.filter(({ action }) => action === "love");
  const own = new Set(entries.map(({ movie }) => movieKey(movie)));
  const genres = tasteGenres(loves).slice(0, 3).map(({ name }) => name);
  const decades = new Set(loves.flatMap(({ movie }) => movie.releaseYear ? [Math.floor(movie.releaseYear / 10)] : []));
  const mood = MOODS.filter((value) => value !== "For you" && value !== "Under 2 hours")
    .map((value) => ({ value, count: loves.filter(({ movie }) => fitsMood(movie, value)).length }))
    .sort((a, b) => b.count - a.count)[0];
  const graph = loves.flatMap(({ movie }) => {
    const neighbors = recommendations.get(movieKey(movie));
    return neighbors ? [neighbors] : [];
  });
  let genreDiversity = 0;
  let genrePairs = 0;
  let claims = 0;
  let validClaims = 0;
  for (const [index, movie] of picks.entries()) {
    if (own.has(movieKey(movie))) throw new Error("Quality audit saw a known title");
    for (const other of picks.slice(0, index)) {
      const union = new Set([...movie.genres, ...other.genres]);
      if (!movie.genres.length || !other.genres.length) continue;
      genrePairs++;
      genreDiversity += 1 - new Set(movie.genres.filter((genre) => other.genres.includes(genre))).size / union.size;
    }
    const reason = recommendationReason(movie, entries);
    if (reason.startsWith("Shares ")) {
      claims++;
      if (loves.some(({ movie: seed }) => seed.genres.some((genre) =>
        movie.genres.includes(genre) && reason === `Shares ${genre.toLowerCase()} with ${seed.title}`))) validClaims++;
    }
  }
  const mapped = picks.filter(({ mediaType, tmdbId }) => mediaType === "MOVIE" && mappedIds.has(tmdbId));
  const votes = picks.flatMap((movie) => {
    const row = metadata.get(movieKey(movie));
    return row && (row.vote_count ?? 0) > 0 && row.vote_average !== undefined ? [row] : [];
  });
  const fraction = (yes: number, known: number) => ({ yes, known });
  const dated = picks.filter(({ releaseYear }) => releaseYear !== null);
  const year = Number(date.slice(0, 4));
  return {
    mappedSlots: fraction(mapped.length, picks.length),
    mappedHeldOutPrecision: fraction(mapped.filter(({ tmdbId }) => profile.heldOut.has(tmdbId)).length, mapped.length),
    genreFit: fraction(picks.filter((movie) => movie.genres.some((genre) => genres.includes(genre))).length, picks.length),
    eraFit: fraction(dated.filter(({ releaseYear }) => decades.has(Math.floor(releaseYear! / 10))).length, decades.size ? dated.length : 0),
    moodFit: fraction(mood.count ? picks.filter((movie) => fitsMood(movie, mood.value)).length : 0, mood.count ? picks.length : 0),
    voteAverage: fraction(votes.reduce((sum, row) => sum + row.vote_average!, 0), votes.length),
    voteCount: fraction(votes.reduce((sum, row) => sum + row.vote_count!, 0), votes.length),
    recent: fraction(dated.filter(({ releaseYear }) => releaseYear! >= year - 2 && releaseYear! <= year).length, dated.length),
    genreDiversity: fraction(genreDiversity, genrePairs),
    trendingOverlap: fraction(picks.filter((movie) => trends.has(movieKey(movie))).length, picks.length),
    reasonValidity: fraction(validClaims, claims),
    consensus: fraction(graph.length < 2 ? 0 : picks.filter((movie) => graph.filter((ids) => ids.has(movieKey(movie))).length >= 2).length,
      graph.length < 2 ? 0 : picks.length),
  };
}

export function summarizeLiveQuality(rows: ReturnType<typeof observeLiveQuality>[]) {
  return Object.fromEntries(Object.keys(rows[0]).map((key) => {
    const metrics = rows.map((row) => row[key as keyof typeof row]).filter(({ known }) => known > 0);
    const mean = metrics.length ? metrics.reduce((sum, { yes, known }) => sum + yes / known, 0) / metrics.length : null;
    return [key, {
      mean,
      accounts: metrics.length,
      observations: metrics.reduce((sum, { known }) => sum + known, 0),
      total: metrics.reduce((sum, { yes }) => sum + yes, 0),
    }];
  }));
}
