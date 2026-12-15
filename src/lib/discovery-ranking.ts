import { movieKey, type DiscoveryMovie, type TasteEntry } from "./discovery-types";

export const MOODS = ["For you", "Mind-bending", "Feel-good", "On the edge", "Under 2 hours"] as const;
export type Mood = typeof MOODS[number];

export function fitsMood(movie: DiscoveryMovie, mood: Mood): boolean {
  if (mood === "Mind-bending") return movie.genres.some(g => ["Science Fiction", "Mystery", "Fantasy"].includes(g));
  if (mood === "Feel-good") return movie.genres.some(g => ["Comedy", "Family", "Animation", "Romance"].includes(g));
  if (mood === "On the edge") return movie.genres.some(g => ["Thriller", "Crime", "Action"].includes(g));
  if (mood === "Under 2 hours") return movie.runtime !== null && movie.runtime < 120;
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

export function rankDiscovery(catalog: DiscoveryMovie[], entries: TasteEntry[], mood: Mood = "For you", day = new Date().toISOString().slice(0,10)): DiscoveryMovie[] {
  const excluded = new Set(entries.map(e => movieKey(e.movie)));
  const affinity = new Map<string, number>();
  entries.forEach(e => {
    const weight = e.action === "love" ? 2 : e.action === "dislike" ? -2 : e.action === "save" ? 0.35 : 0;
    e.movie.genres.forEach(g => affinity.set(g, (affinity.get(g) ?? 0) + weight));
  });
  const seed = [...day].reduce((n,c) => n + c.charCodeAt(0), 0);
  const ranked = catalog.filter(m => !excluded.has(movieKey(m)) && fitsMood(m, mood)).map(movie => {
    const preference = movie.genres.reduce((s,g) => s + (affinity.get(g) ?? 0),0) / Math.max(movie.genres.length,1);
    return { movie, score: preference + movie.voteAverage / 10 + ((movie.tmdbId * 17 + seed * 13) % 97) / 200 };
  }).sort((a,b) => b.score - a.score || a.movie.tmdbId - b.movie.tmdbId);
  // Greedily balance the leading genres, without throwing away a user's strongest matches.
  const result: DiscoveryMovie[] = [];
  const genres = new Map<string,number>();
  while (ranked.length) {
    const candidates = ranked.slice(0,8);
    const next = candidates.reduce((best,candidate) => candidate.score - (genres.get(candidate.movie.genres[0]) ?? 0) * 0.7 > best.score - (genres.get(best.movie.genres[0]) ?? 0) * 0.7 ? candidate : best);
    result.push(next.movie);
    genres.set(next.movie.genres[0], (genres.get(next.movie.genres[0]) ?? 0) + 1);
    ranked.splice(ranked.indexOf(next),1);
  }
  return result;
}
