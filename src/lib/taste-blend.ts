import { movieKey, type DiscoveryMovie, type TasteEntry } from "./discovery-types";
import { rankDiscovery } from "./discovery-ranking";
import { isRecommendationEligible } from "./pick-eligibility";

// Only public favourites travel. No account IDs, library history, ratings or artwork URLs.
type SharedFavourite = [number, "MOVIE" | "TV", string, string[]];
const MAX_LINK_DATA = 6000;

export function tasteBlendUrl(movies: DiscoveryMovie[], base = "https://watchlog.mynk322.in/") {
  const favourites: SharedFavourite[] = [...new Map(movies.map(movie => [movieKey(movie), movie])).values()].slice(0, 6)
    .map(movie => [movie.tmdbId, movie.mediaType, Array.from(movie.title).slice(0, 60).join(""), movie.genres.slice(0, 3).map(genre => Array.from(genre).slice(0, 20).join(""))]);
  const bytes = new TextEncoder().encode(JSON.stringify({ v: 1, favourites }));
  const token = btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  const url = new URL("/taste/blend", base);
  // A fragment keeps taste out of server requests and referrers. The link is still public to its holders.
  url.hash = `taste=${token}`;
  return url.toString();
}

export function hasTasteBlendParam(hash: string): boolean {
  return new URLSearchParams(hash.replace(/^#/, "")).has("taste");
}

export function parseTasteBlend(hash: string): DiscoveryMovie[] | null {
  try {
    const token = new URLSearchParams(hash.replace(/^#/, "")).get("taste")?.trim();
    if (!token || token.length > MAX_LINK_DATA || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
    const raw: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(atob(token.replaceAll("-", "+").replaceAll("_", "/")), char => char.charCodeAt(0))));
    if (!raw || typeof raw !== "object" || !("v" in raw) || raw.v !== 1 || !("favourites" in raw) || !Array.isArray(raw.favourites) || raw.favourites.length < 1 || raw.favourites.length > 6) return null;
    const seen = new Set<string>();
    const result: DiscoveryMovie[] = [];
    for (const row of raw.favourites) {
      if (!Array.isArray(row) || row.length !== 4) return null;
      const [tmdbId, mediaType, title, genres] = row;
      if (!Number.isSafeInteger(tmdbId) || tmdbId < 1 || tmdbId > 9999999999 || !["MOVIE", "TV"].includes(mediaType) || typeof title !== "string" || !title.trim() || title.length > 120 || !Array.isArray(genres) || genres.length > 4 || !genres.every(g => typeof g === "string" && g.trim() && g.length <= 40)) return null;
      const movie: DiscoveryMovie = { tmdbId, mediaType, title, genres: [...new Set<string>(genres)], releaseYear: null, posterUrl: null, backdropUrl: null, overview: "", runtime: null, voteAverage: 0 };
      if (seen.has(movieKey(movie))) return null;
      seen.add(movieKey(movie));
      result.push(movie);
    }
    return result;
  } catch { return null; }
}

export function favouriteEntries(movies: DiscoveryMovie[]): TasteEntry[] {
  return movies.map(movie => ({ movie, action: "love", updatedAt: "" }));
}

export function tasteCompatibility(sender: DiscoveryMovie[], recipient: TasteEntry[]) {
  const rated = recipient.filter(entry => entry.action === "love" || entry.action === "dislike");
  if (rated.length < 3) return null;
  const senderKeys = new Set(sender.map(movieKey));
  const genres = new Set(sender.flatMap(movie => movie.genres));
  const evidence = rated.flatMap(({ movie, action }) => {
    const exact = senderKeys.has(movieKey(movie));
    if (!exact && (!movie.genres.length || !genres.size)) return [];
    const overlap = exact ? 1 : movie.genres.filter(genre => genres.has(genre)).length / movie.genres.length;
    return [action === "love" ? overlap : 1 - overlap];
  });
  return evidence.length < 3 ? null : Math.round(100 * evidence.reduce((sum, value) => sum + value, 0) / evidence.length);
}

export function rankBlendCandidates(catalog: DiscoveryMovie[], sender: DiscoveryMovie[], recipient: TasteEntry[], day: string) {
  const excluded = new Set([...sender.map(movieKey), ...recipient.filter(entry => entry.action !== "pass" && entry.action !== "save").map(entry => movieKey(entry.movie))]);
  const eligible = catalog.filter(movie => !excluded.has(movieKey(movie)) && isRecommendationEligible(movie, day));
  // Use the shipped ranker unchanged for each person; minimise the worse rank so neither dominates.
  const senderOrder = rankDiscovery(eligible, favouriteEntries(sender), "For you", day);
  const recipientOrder = rankDiscovery(eligible, recipient, "For you", day);
  const positions = new Map(recipientOrder.map((movie, index) => [movieKey(movie), index]));
  const balanced = senderOrder.map((movie, index) => ({ movie, sender: index, recipient: positions.get(movieKey(movie)) ?? eligible.length }))
    .sort((a, b) => Math.max(a.sender, a.recipient) - Math.max(b.sender, b.recipient) || a.sender + a.recipient - b.sender - b.recipient || a.movie.tmdbId - b.movie.tmdbId)
    .map(item => item.movie);
  // Availability and franchise diversity are output constraints applied after this ranking.
  return balanced;
}
