import { movieKey, type DiscoveryMovie, type TasteEntry } from "./discovery-types";

export const MOODS = ["For you", "Mind-bending", "Feel-good", "On the edge", "Under 2 hours"] as const;
export type Mood = typeof MOODS[number];

export function fitsMood(movie: DiscoveryMovie, mood: Mood): boolean {
  if (mood === "Mind-bending") return movie.genres.some(g => ["Science Fiction", "Mystery", "Fantasy"].includes(g));
  if (mood === "Feel-good") return movie.genres.some(g => ["Comedy", "Family", "Animation", "Romance"].includes(g));
  if (mood === "On the edge") return movie.genres.some(g => ["Thriller", "Crime", "Action"].includes(g));
  if (mood === "Under 2 hours") return movie.runtime === null ? movie.shortRuntime === true : movie.runtime < 120;
  return true;
}

export function tasteGenres(entries: TasteEntry[]): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  entries.filter(e => e.action === "love").forEach(e => e.movie.genres.forEach(g => counts.set(g, (counts.get(g) ?? 0) + 1)));
  return [...counts].map(([name, count]) => ({ name, count })).sort((a,b) => b.count - a.count);
}

export function recommendationReason(movie: DiscoveryMovie, entries: TasteEntry[]): string {
  const seed = entries.filter(e => e.action === "love" && movieKey(e.movie) !== movieKey(movie) &&
    (!e.watchLog || e.watchLog.reaction === "loved" || e.watchLog.reaction === "liked"))
    .map(entry => {
      const updatedAt = Date.parse(entry.updatedAt);
      return { entry, shared: [...new Set(entry.movie.genres)].filter(genre => movie.genres.includes(genre)),
        liked: entry.watchLog?.reaction === "liked", updatedAt: Number.isFinite(updatedAt) ? updatedAt : -Infinity };
    })
    .sort((a, b) => b.shared.length - a.shared.length || Number(a.liked) - Number(b.liked) ||
      b.updatedAt - a.updatedAt || a.entry.movie.tmdbId - b.entry.movie.tmdbId ||
      a.entry.movie.mediaType.localeCompare(b.entry.movie.mediaType))[0];
  return seed?.shared.length
    ? `Because you ${seed.liked ? "liked" : "loved"} ${seed.entry.movie.title} · ${seed.shared[0]}`
    : "A little outside your usual orbit";
}

function genreSimilarity(a: string[], b: string[]) {
  const common = a.filter((genre) => b.includes(genre)).length;
  return common / (a.length + b.length - common || 1);
}

function dailyVariation(text: string) {
  let hash = 2166136261;
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
  return ((hash ^ (hash >>> 16)) >>> 0) / 2 ** 32;
}

function genreProfile(entries: TasteEntry[], weights: Partial<Record<TasteEntry["action"], number>>) {
  const totals = new Map<string, number>();
  let weightSum = 0;
  for (const { movie, action } of entries) {
    const weight = weights[action] ?? 0;
    if (!weight || !movie.genres.length) continue;
    weightSum += weight;
    const contribution = weight / Math.sqrt(movie.genres.length);
    for (const genre of movie.genres) totals.set(genre, (totals.get(genre) ?? 0) + contribution);
  }
  return (movie: DiscoveryMovie) => movie.genres.reduce((sum, genre) => sum + (totals.get(genre) ?? 0), 0) /
    ((0.5 + weightSum) * Math.sqrt(Math.max(1, movie.genres.length)));
}

function concentratedGenre(entries: Iterable<TasteEntry>, eligible: DiscoveryMovie[]): string | undefined {
  const loves = [...entries].filter(({ action, movie }) => action === "love" && movie.genres.length > 0);
  if (loves.length < 3 && loves.some(({ movie }) => movie.genres.length !== 1)) return;

  const liked = new Map<string, number>();
  const available = new Map<string, number>();
  for (const { movie } of loves) {
    for (const genre of new Set(movie.genres)) liked.set(genre, (liked.get(genre) ?? 0) + 1);
  }
  for (const { genres } of eligible) {
    for (const genre of new Set(genres)) available.set(genre, (available.get(genre) ?? 0) + 1);
  }
  const leader = Math.max(0, ...liked.values());
  if (!leader || leader / loves.length < 0.8) return;
  return [...liked].filter(([genre, count]) => count === leader && available.has(genre))
    .sort(([a], [b]) => available.get(a)! - available.get(b)! || a.localeCompare(b))[0]?.[0];
}

export const DISCOVERY_BLEND = {
  warmPopularity: 0.70,
  warmQuality: 0.12,
  warmGenre: 0.38,
  coLike: 0.95,
  coldPopularity: 1.10,
  coldConfidenceDiscount: 0.30,
  coldQuality: 0.10,
  coldGenre: 0.30,
  tmdbAffinity: 0.14,
  avoid: 0.23,
  freshness: 0.045,
  diversity: 0.10,
  director: 1.00,
  cast: 0.80,
  keyword: 3.00,
  language: 0.25,
  runtime: 0.10,
  decade: 0,
  narrowGenre: 0,
};
export type DiscoveryBlend = typeof DISCOVERY_BLEND;
export type DiscoveryExtraSignals = Pick<DiscoveryBlend, "director" | "cast" | "keyword" | "decade"> & {
  language?: number;
  runtime?: number;
};

function positiveWeight({ action, watchLog }: TasteEntry) {
  if (action === "love") return watchLog?.reaction === "liked" ? 0.6 : 1;
  return action === "save" ? 0.2 : 0;
}

function metadataAffinity<T>(
  positives: { movie: DiscoveryMovie; weight: number }[],
  values: (movie: DiscoveryMovie) => readonly T[],
  idf?: ReadonlyMap<T, number>,
) {
  const total = new Map<T, number>();
  let evidence = 0;
  for (const { movie, weight } of positives) {
    const features = values(movie);
    if (!features.length) continue;
    evidence += weight;
    for (const feature of new Set(features)) {
      const boost = idf ? (idf.get(feature) ?? 1) : 1;
      total.set(feature, (total.get(feature) ?? 0) + weight * boost);
    }
  }
  if (evidence === 0) return () => 0;
  return (movie: DiscoveryMovie) => {
    const features = values(movie);
    if (!features.length) return 0;
    return features.reduce((sum, feature) => sum + (total.get(feature) ?? 0), 0) /
      ((evidence + 3) * Math.sqrt(Math.max(1, features.length)));
  };
}

function runtimeAffinity(positives: { movie: DiscoveryMovie; weight: number }[]) {
  let weightSum = 0;
  let runtimeSum = 0;
  for (const { movie, weight } of positives) {
    if (movie.mediaType !== "MOVIE" || !movie.runtime || movie.runtime <= 0) continue;
    weightSum += weight;
    runtimeSum += weight * movie.runtime;
  }
  if (weightSum === 0) return () => 0;
  const meanRuntime = (runtimeSum + 3 * 108) / (weightSum + 3);
  const confidence = weightSum / (weightSum + 3);
  return (movie: DiscoveryMovie) => {
    if (movie.mediaType !== "MOVIE" || !movie.runtime || movie.runtime <= 0) return 0;
    return confidence * Math.exp(-(((movie.runtime - meanRuntime) / 30) ** 2));
  };
}

function buildMetadataExtras(catalog: DiscoveryMovie[], entries: TasteEntry[]) {
  const positives = entries
    .map(entry => ({ movie: entry.movie, weight: positiveWeight(entry) }))
    .filter(({ weight }) => weight > 0);
  if (!positives.length) return undefined;
  const hasMetadata = positives.some(({ movie }) =>
    movie.directorIds?.length || movie.castIds?.length || movie.keywords?.length ||
    movie.originalLanguage || (movie.mediaType === "MOVIE" && movie.runtime && movie.runtime > 0));
  if (!hasMetadata) return undefined;
  const uniqueCatalog = [...new Map(catalog.map(movie => [movieKey(movie), movie])).values()];
  const keywordDf = new Map<string, number>();
  for (const movie of uniqueCatalog) {
    for (const term of new Set(movie.keywords ?? [])) {
      keywordDf.set(term, (keywordDf.get(term) ?? 0) + 1);
    }
  }
  const keywordIdf = new Map<string, number>();
  const denom = Math.log(uniqueCatalog.length + 1) || 1;
  for (const [term, df] of keywordDf) {
    keywordIdf.set(term, Math.log((uniqueCatalog.length + 1) / (df + 1)) / denom);
  }
  const director = metadataAffinity(positives, movie => movie.directorIds ?? []);
  const cast = metadataAffinity(positives, movie => movie.castIds ?? []);
  const keyword = metadataAffinity(positives, movie => movie.keywords ?? [], keywordIdf);
  const language = metadataAffinity(positives, movie => (movie.originalLanguage ? [movie.originalLanguage] : []));
  const runtime = runtimeAffinity(positives);
  return (movie: DiscoveryMovie): DiscoveryExtraSignals => ({
    director: director(movie),
    cast: cast(movie),
    keyword: keyword(movie),
    language: language(movie),
    runtime: runtime(movie),
    decade: 0,
  });
}

export function prepareDiscoveryRanking(catalog: DiscoveryMovie[], entries: TasteEntry[], mood: Mood, day: string,
  extras?: (movie: DiscoveryMovie) => DiscoveryExtraSignals) {
  const entriesByTitle = new Map(entries.map((entry) => [movieKey(entry.movie), entry]));
  const positive = genreProfile(entries, { love: 1, save: 0.2 });
  const negative = genreProfile(entries, { dislike: 1 });
  const evidence = entries.reduce((sum, { action, movie }) =>
    sum + (movie.genres.length ? action === "love" ? 1 : action === "save" ? 0.2 : 0 : 0), 0);
  const confidence = evidence / (evidence + 5);
  const livePopularity = catalog.filter((movie) => movie.livePopularity).map((movie) => movie.popularity ?? 0);
  const editorialPriorCap = livePopularity.length > 0 ? Math.max(...livePopularity) * 0.15 : Infinity;
  const fingerprint = [...entriesByTitle.keys()].sort().join(",");
  const seen = new Set(entriesByTitle.keys());
  const eligible = catalog.filter((movie) => {
    const key = movieKey(movie);
    if (seen.has(key) || !fitsMood(movie, mood)) return false;
    seen.add(key);
    return true;
  });
  const resolveExtras = extras ?? buildMetadataExtras(catalog, entries);
  const hasCoLikes = eligible.some((movie) => (movie.coLikeScore ?? 0) > 0);
  const focus = mood === "For you" ? concentratedGenre(entriesByTitle.values(), eligible) : undefined;
  const candidates = eligible.map(movie => {
    const priorValue = Math.min(movie.livePopularity ? Infinity : editorialPriorCap, movie.popularity ?? 0);
    return {
      movie,
      popularity: hasCoLikes ? Math.min(1, Math.log1p(Math.max(0, movie.popularity ?? 0)) / Math.log(201))
        : Math.log1p(Math.min(350, Math.max(0, priorValue))) / Math.log(201),
      quality: Math.max(0, Math.min(1, movie.voteAverage / 10)),
      freshness: dailyVariation(`${day}:${fingerprint}:${movieKey(movie)}`),
      coLike: Math.max(0, Math.min(1, movie.coLikeScore ?? 0)),
      taste: positive(movie),
      avoid: negative(movie),
      itemAffinity: Math.max(0, Math.min(1, movie.tmdbAffinity ?? 0)),
      extras: resolveExtras?.(movie),
      narrowGenre: Number(focus !== undefined && movie.genres.includes(focus)),
    };
  });
  return { focus, confidence, hasCoLikes, candidates };
}

export function rankPreparedDiscovery({ focus, confidence, hasCoLikes, candidates }: ReturnType<typeof prepareDiscoveryRanking>,
  weights: DiscoveryBlend, limit = Infinity): DiscoveryMovie[] {
  const ranked = candidates.map(({ movie, popularity, quality, freshness, coLike, taste, avoid, itemAffinity, extras, narrowGenre }) => {
    const rotation = weights.freshness * freshness;
    const score = hasCoLikes
      ? weights.warmPopularity * popularity + weights.warmQuality * quality + weights.warmGenre * taste -
        weights.avoid * avoid + weights.coLike * coLike + rotation
      : (weights.coldPopularity - weights.coldConfidenceDiscount * confidence) * popularity + weights.coldQuality * quality +
        weights.coldGenre * taste + weights.tmdbAffinity * confidence * itemAffinity - weights.avoid * avoid + rotation;
    return { movie, score: score + weights.narrowGenre * narrowGenre + (extras ? weights.director * extras.director +
      weights.cast * extras.cast + weights.keyword * extras.keyword + weights.language * (extras.language ?? 0) +
      weights.runtime * (extras.runtime ?? 0) + weights.decade * extras.decade : 0) };
  }).sort((a,b) => b.score - a.score || a.movie.tmdbId - b.movie.tmdbId);
  const result: DiscoveryMovie[] = [];
  while (ranked.length && result.length < limit) {
    const recent = result.slice(-4);
    const adjusted = (candidate: typeof ranked[number]) => candidate.score - weights.diversity *
      recent.reduce((sum, previous) => sum + genreSimilarity(candidate.movie.genres, previous.genres), 0) / (recent.length || 1);
    let band = ranked.slice(0, 8);
    if (focus && result.length === 2 && !result.some((movie) => movie.genres.includes(focus))) {
      const matching = ranked.filter(({ movie }) => movie.genres.includes(focus)).slice(0, 8);
      if (matching.length > 0) band = matching;
    }
    const next = band.reduce((best, candidate) => adjusted(candidate) > adjusted(best) ? candidate : best);
    result.push(next.movie);
    ranked.splice(ranked.indexOf(next),1);
  }
  return result;
}

export function rankDiscovery(catalog: DiscoveryMovie[], entries: TasteEntry[], mood: Mood = "For you", day = new Date().toISOString().slice(0,10)): DiscoveryMovie[] {
  return rankPreparedDiscovery(prepareDiscoveryRanking(catalog, entries, mood, day), DISCOVERY_BLEND);
}
