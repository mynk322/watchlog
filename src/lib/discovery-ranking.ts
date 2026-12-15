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
  const seed = entries.filter(e => e.action === "love" && movieKey(e.movie) !== movieKey(movie))
    .map(e => ({ movie: e.movie, overlap: e.movie.genres.filter(g => movie.genres.includes(g)).length }))
    .sort((a,b) => b.overlap - a.overlap)[0];
  return seed?.overlap ? `Shares ${seed.movie.genres.find(g => movie.genres.includes(g))?.toLowerCase()} with ${seed.movie.title}` : "A little outside your usual orbit";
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

export function rankDiscovery(catalog: DiscoveryMovie[], entries: TasteEntry[], mood: Mood = "For you", day = new Date().toISOString().slice(0,10)): DiscoveryMovie[] {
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
  const hasCoLikes = eligible.some((movie) => (movie.coLikeScore ?? 0) > 0);
  const ranked = eligible.map(movie => {
    const popularity = Math.min(1, Math.log1p(Math.max(0, movie.popularity ?? 0)) / Math.log(201));
    const quality = Math.max(0, Math.min(1, movie.voteAverage / 10));
    const freshness = dailyVariation(`${day}:${fingerprint}:${movieKey(movie)}`) * 0.045;
    const coLike = Math.max(0, Math.min(1, movie.coLikeScore ?? 0));
    const taste = positive(movie);
    const avoid = negative(movie);
    if (hasCoLikes) return { movie, score: 0.70 * popularity + 0.12 * quality + 0.38 * taste - 0.23 * avoid + 0.95 * coLike + freshness };
    const priorValue = Math.min(movie.livePopularity ? Infinity : editorialPriorCap, movie.popularity ?? 0);
    const prior = Math.log1p(Math.min(350, Math.max(0, priorValue))) / Math.log(201);
    const itemAffinity = Math.max(0, Math.min(1, movie.tmdbAffinity ?? 0));
    return { movie, score: (1.10 - 0.30 * confidence) * prior + 0.10 * quality +
      0.30 * taste + 0.14 * confidence * itemAffinity - 0.23 * avoid + freshness };
  }).sort((a,b) => b.score - a.score || a.movie.tmdbId - b.movie.tmdbId);

  const focus = mood === "For you" ? concentratedGenre(entriesByTitle.values(), eligible) : undefined;
  const result: DiscoveryMovie[] = [];
  while (ranked.length) {
    const recent = result.slice(-4);
    const adjusted = (candidate: typeof ranked[number]) => candidate.score - 0.10 *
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
