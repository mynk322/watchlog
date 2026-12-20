import { buildCoLikeIndex, type Like } from "@/lib/co-likes";
import { DISCOVERY_BLEND, prepareDiscoveryRanking, rankPreparedDiscovery, type DiscoveryBlend } from "@/lib/discovery-ranking";
import { movieKey, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import { isRecommendationEligible } from "@/lib/pick-eligibility";
import voteCounts from "./tmdb-vote-counts.json";

export const DAY = "2017-01-01";
export const GENRES = ["Horror", "Romance", "Thriller", "Science Fiction", "Comedy", "Drama"] as const;
export const MODES = ["warm", "cold"] as const;
export const COMPARATORS = ["popular", "trending", "shipped"] as const;
type Mode = typeof MODES[number];
export type RatingRow = [id: number, rating: number, timestamp: number];
export type Account = [history: RatingRow[], heldOut: number[]];
export type Split = { cohorts: Record<typeof GENRES[number], string[]>; accounts: Record<string, Account> };
export type PeerData = {
  movies: Record<number, [title: string, year: number | null, genres: string[]]>;
  stats: Record<number, [ratings: number, sum: number, likes: number, weeklyLikes: number]>;
  keywords: Record<number, string[]>;
  peers: number[][];
};
export type MetadataRecord = {
  directors: number[];
  cast: number[];
  keywords: string[];
  language?: string | null;
  runtime?: number | null;
};
export type Metadata = Record<number, MetadataRecord | null>;
export const HYBRIDS = {
  light: { director: 0.40, cast: 0.35, keyword: 0.70, language: 0.15, runtime: 0.05 },
  medium: { director: 0.80, cast: 0.70, keyword: 1.40, language: 0.20, runtime: 0.08 },
  strong: { director: 1.20, cast: 1.00, keyword: 2.00, language: 0.25, runtime: 0.10 },
  balanced: { director: 1.40, cast: 1.15, keyword: 2.40, language: 0.20, runtime: 0.10 },
  xstrong: { director: 1.60, cast: 1.30, keyword: 2.60, language: 0.30, runtime: 0.12 },
  thematic: { director: 1.00, cast: 0.80, keyword: 3.00, language: 0.25, runtime: 0.10 },
} as const;
export type Hybrid = keyof typeof HYBRIDS;

const PRE_HYBRID_BLEND: DiscoveryBlend = {
  ...DISCOVERY_BLEND,
  director: 0,
  cast: 0,
  keyword: 0,
  language: 0,
  runtime: 0,
};

export function historySignals(history: RatingRow[], mode: Mode) {
  const recent = history.filter(([, rating]) => rating >= 4)
    .toSorted((a, b) => b[2] - a[2] || a[0] - b[0]).slice(0, 3);
  const visible = mode === "warm" ? history : [
    ...recent, ...history.filter(([, rating, timestamp]) => rating <= 2.5 && timestamp >= (recent.at(-1)?.[2] ?? Infinity)),
  ];
  return visible.filter(([, rating]) => rating >= 4 || rating <= 2.5);
}

export function scoreTop10(ids: number[], heldOut: ReadonlySet<number>) {
  let hits = 0;
  let dcg = 0;
  ids.slice(0, 10).forEach((id, i) => {
    if (!heldOut.has(id)) return;
    hits++;
    dcg += 1 / Math.log2(i + 2);
  });
  const ideal = Array.from({ length: Math.min(10, heldOut.size) }, (_, i) => 1 / Math.log2(i + 2))
    .reduce((a, b) => a + b, 0);
  return { ndcg: ideal ? dcg / ideal : 0, hit: Number(hits > 0), recall: heldOut.size ? hits / heldOut.size : 0 };
}

function overlap(a: string[], b: string[]) {
  const common = a.filter(genre => b.includes(genre)).length;
  return common / (a.length + b.length - common || 1);
}

function affinity<T>(seeds: RatingRow[], values: (id: number) => readonly T[], idf?: ReadonlyMap<T, number>) {
  const total = new Map<T, number>();
  let evidence = 0;
  for (const [id, rating] of seeds) {
    const features = values(id);
    if (!features.length) continue;
    const weight = rating === 5 ? 1 : 0.6;
    evidence += weight;
    for (const feature of new Set(features)) {
      const boost = idf ? (idf.get(feature) ?? 1) : 1;
      total.set(feature, (total.get(feature) ?? 0) + weight * boost);
    }
  }
  return (id: number) => {
    const features = values(id);
    if (!features.length) return 0;
    return features.reduce((sum, feature) => sum + (total.get(feature) ?? 0), 0) /
      ((evidence + 3) * Math.sqrt(Math.max(1, features.length)));
  };
}

function runtimeAffinity(seeds: RatingRow[], metadata: Metadata) {
  let weightSum = 0;
  let runtimeSum = 0;
  for (const [id, rating] of seeds) {
    const runtime = metadata[id]?.runtime;
    if (!runtime || runtime <= 0) continue;
    const weight = rating === 5 ? 1 : 0.6;
    weightSum += weight;
    runtimeSum += weight * runtime;
  }
  if (weightSum === 0) return () => 0;
  const meanRuntime = (runtimeSum + 3 * 108) / (weightSum + 3);
  const confidence = weightSum / (weightSum + 3);
  return (id: number) => {
    const runtime = metadata[id]?.runtime;
    if (!runtime || runtime <= 0) return 0;
    return confidence * Math.exp(-(((runtime - meanRuntime) / 30) ** 2));
  };
}

export function createGenreRankers({ movies: input, stats, peers, keywords }: PeerData, metadata: Metadata) {
  const counts: Readonly<Record<number, number>> = voteCounts;
  const highest = Object.values(stats).reduce((max, [, , likes]) => Math.max(max, likes), 1);
  const movies = new Map(Object.entries(input).map(([key, [title, year, genres]]) => {
    const tmdbId = Number(key);
    const [ratings, sum, likes] = stats[tmdbId] ?? [0, 0, 0];
    const movie: DiscoveryMovie = {
      tmdbId, title, genres, releaseYear: year, releaseDate: year === null ? null : `${year}-12-31`, mediaType: "MOVIE",
      voteAverage: 2 * (sum + 15) / (ratings + 5), voteCount: counts[tmdbId] ?? 0, popularity: 200 * likes / highest,
      livePopularity: true, posterUrl: null, backdropUrl: null, overview: "", runtime: metadata[tmdbId]?.runtime ?? null,
    };
    return [tmdbId, movie];
  }));
  const catalog = [...movies.values()].filter(movie => stats[movie.tmdbId]?.[2] > 0 && isRecommendationEligible(movie, DAY));
  const candidateIds = new Set(catalog.map(m => m.tmdbId));
  const popular = [...candidateIds].sort((a, b) => stats[b][2] - stats[a][2] || a - b);
  const trending = popular.toSorted((a, b) => stats[b][3] - stats[a][3]);
  const eligibleWeek = popular.filter(id => stats[id][3] > 0);
  if (eligibleWeek.length < 10) throw new Error("Not enough peer weekly likes for a distinct trending baseline");
  const likeRows = peers.flatMap((ids, i) => ids.flatMap(id => {
    const movie = movies.get(id);
    return movie ? [{ ...movie, userId: String(i) } satisfies Like] : [];
  }));
  const neighborhood = buildCoLikeIndex(likeRows, [], 1);
  const themes = new Map([...movies.keys()].map(id => [id,
    [...new Set([...(keywords[id] ?? []), ...(metadata[id]?.keywords ?? [])])]]));
  const keywordDf = new Map<string, number>();
  for (const movie of catalog) {
    for (const term of new Set(themes.get(movie.tmdbId) ?? [])) {
      keywordDf.set(term, (keywordDf.get(term) ?? 0) + 1);
    }
  }
  const keywordIdf = new Map<string, number>();
  const denom = Math.log(catalog.length + 1) || 1;
  for (const [term, df] of keywordDf) {
    keywordIdf.set(term, Math.log((catalog.length + 1) / (df + 1)) / denom);
  }

  return {
    coverage: {
      candidates: catalog.length,
      metadataCandidates: catalog.filter(movie => metadata[movie.tmdbId]).length,
      keywordCandidates: catalog.filter(movie => themes.get(movie.tmdbId)?.length).length,
      languageCandidates: catalog.filter(movie => Boolean(metadata[movie.tmdbId]?.language)).length,
      runtimeCandidates: catalog.filter(movie => Boolean(metadata[movie.tmdbId]?.runtime)).length,
      weeklyTitles: eligibleWeek.length,
      weeklyLikes: eligibleWeek.reduce((sum, id) => sum + stats[id][3], 0),
      peers: neighborhood.peerCount,
    },
    async rank(mode: Mode, [history, labels]: Account, hybrids: Hybrid[]) {
      const heldOut = new Set(labels);
      const seen = new Set(history.map(([id]) => id));
      if (labels.some(id => seen.has(id))) throw new Error("Held-out rating leaked into history");
      const visible = historySignals(history, mode);
      const positives = visible.filter(([, rating]) => rating >= 4)
        .toSorted((a, b) => b[1] - a[1] || b[2] - a[2] || a[0] - b[0]);
      const entries: TasteEntry[] = visible.map(([id, rating]) =>
        ({ movie: movies.get(id)!, action: rating >= 4 ? "love" : "dislike", updatedAt: DAY }));
      const warmSeeds = positives.slice(0, 40).map(([tmdbId, rating]) => ({ tmdbId, mediaType: "MOVIE" as const, rating }));
      const neighbors = mode === "warm" ? await neighborhood.candidates("evaluation", warmSeeds,
        new Set(history.map(([id]) => movieKey(movies.get(id)!)))) : [];
      const coLikes = new Map(neighbors.map(movie => [movie.tmdbId, movie.coLikeScore ?? 0]));
      const affinitySeeds = positives.slice(0, 5).map(([id]) => movies.get(id)!.genres);
      const candidates = catalog.filter(movie => !seen.has(movie.tmdbId)).map(movie => ({
        ...movie, coLikeScore: coLikes.get(movie.tmdbId),
        tmdbAffinity: Math.max(0, ...affinitySeeds.map(genres => overlap(movie.genres, genres))),
      }));
      const cast = affinity(positives, id => metadata[id]?.cast ?? []);
      const director = affinity(positives, id => metadata[id]?.directors ?? []);
      const keyword = affinity(positives, id => themes.get(id) ?? [], keywordIdf);
      const language = affinity(positives, id => {
        const lang = metadata[id]?.language;
        return lang ? [lang] : [];
      });
      const runtime = runtimeAffinity(positives, metadata);
      const prepared = prepareDiscoveryRanking(candidates, entries, "For you", DAY, movie => ({
        director: director(movie.tmdbId),
        cast: cast(movie.tmdbId),
        keyword: keyword(movie.tmdbId),
        language: language(movie.tmdbId),
        runtime: runtime(movie.tmdbId),
        decade: 0,
      }));
      const shipped = rankPreparedDiscovery(prepared, PRE_HYBRID_BLEND, 10).map(movie => movie.tmdbId);
      const baselines = {
        popular: popular.filter(id => !seen.has(id)).slice(0, 10),
        trending: trending.filter(id => !seen.has(id)).slice(0, 10),
        shipped,
      };
      const rankings: Record<string, number[]> = { ...baselines };
      for (const hybrid of hybrids) {
        const weights = HYBRIDS[hybrid];
        const blend: DiscoveryBlend = {
          ...PRE_HYBRID_BLEND,
          director: weights.director,
          cast: weights.cast,
          keyword: weights.keyword,
          language: weights.language,
          runtime: weights.runtime,
        };
        rankings[hybrid] = rankPreparedDiscovery(prepared, blend, 10).map(movie => movie.tmdbId);
      }
      return {
        scores: Object.fromEntries(Object.entries(rankings).map(([name, ids]) => [name, scoreTop10(ids, heldOut)])),
        reachable: labels.filter(id => candidateIds.has(id)).length,
        heldOut: heldOut.size,
        positiveMetadata: positives.some(([id]) => metadata[id]),
      };
    },
  };
}
