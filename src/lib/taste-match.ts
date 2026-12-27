import { movieKey, type DiscoveryMovie, type TasteEntry } from "./discovery-types";

export interface TasteMatchChip {
  kind: "genre" | "era" | "runtime" | "rating";
  label: string;
}

const decade = ({ releaseYear }: DiscoveryMovie) => releaseYear && Number.isFinite(releaseYear) && releaseYear > 1800 ? Math.floor(releaseYear / 10) * 10 : null;
const runtime = (movie: DiscoveryMovie) => movie.runtime && Number.isFinite(movie.runtime) && movie.runtime > 0 ? movie.runtime : null;
const rating = ({ voteAverage }: DiscoveryMovie) => Number.isFinite(voteAverage) && voteAverage > 0 && voteAverage <= 10 ? voteAverage : 0;
const sharedGenres = (a: DiscoveryMovie, b: DiscoveryMovie) => [...new Set(a.genres)].filter(genre => b.genres.includes(genre));
const genreChip = (label: string): TasteMatchChip => ({ kind: "genre", label });
const eraChip = (year: number): TasteMatchChip => ({ kind: "era", label: `${year}s` });

export function buildTasteMatch(movie: DiscoveryMovie, entries: TasteEntry[]): { headline: string; chips: TasteMatchChip[] } {
  const loved = entries
    .filter(entry => entry.action === "love" && movieKey(entry.movie) !== movieKey(movie))
    .map(entry => ({ movie: entry.movie, genres: sharedGenres(movie, entry.movie) }))
    .filter(match => match.genres.length > 0)
    .sort((a, b) => b.genres.length - a.genres.length)[0];
  const genre = loved?.genres[0] ?? movie.genres[0];
  const era = decade(movie);
  const minutes = runtime(movie);
  const shortFilm = movie.mediaType === "MOVIE" && (minutes !== null ? minutes < 120 : movie.runtime === null && movie.shortRuntime);
  const score = rating(movie);
  const chips: TasteMatchChip[] = [];
  if (genre) chips.push(genreChip(genre));
  if (shortFilm) chips.push({ kind: "runtime", label: "Under 2h" });
  if (score >= 7.5) chips.push({ kind: "rating", label: `${score.toFixed(1)} TMDB` });
  if (era !== null && chips.length < 3) chips.push(eraChip(era));

  const headline = loved
    ? `Shares ${loved.genres[0]} with ${loved.movie.title}, which you loved.`
    : score >= 7.5
      ? `Rated ${score.toFixed(1)}/10 on TMDB.`
      : shortFilm
        ? "A film under two hours."
        : genre
          ? `Explore ${genre.toLowerCase()}${era === null ? "" : ` from the ${era}s`}.`
          : era === null ? "Not enough details for a taste match yet." : `Released in the ${era}s.`;
  return { headline, chips };
}

interface SimilarVibeMatch {
  movie: DiscoveryMovie;
  vibeReason: string;
  chips: TasteMatchChip[];
}

export function findSimilarVibeMovies(seed: DiscoveryMovie, catalog: DiscoveryMovie[], entries: TasteEntry[], options?: { limit?: number }): SimilarVibeMatch[] {
  const limit = options?.limit ?? 6;
  if (!Number.isFinite(limit) || limit < 1) return [];
  const excluded = new Set(entries.filter(entry => entry.action === "dislike" || entry.action === "pass").map(entry => movieKey(entry.movie)));
  excluded.add(movieKey(seed));
  const seedEra = decade(seed);
  const seedRuntime = runtime(seed);
  const matches: (SimilarVibeMatch & { score: number })[] = [];
  for (const movie of catalog) {
    const key = movieKey(movie);
    if (excluded.has(key)) continue;
    const genres = sharedGenres(seed, movie);
    const samePrimary = genres.length > 0 && seed.genres[0] === movie.genres[0];
    const sameType = movie.mediaType === seed.mediaType;
    const era = decade(movie);
    const eraDistance = seedEra !== null && era !== null ? Math.abs(seedEra - era) : Infinity;
    const minutes = runtime(movie);
    const runtimeDistance = sameType && seedRuntime !== null && minutes !== null ? Math.abs(seedRuntime - minutes) : Infinity;
    const closeRuntime = runtimeDistance <= 20;
    if (!genres.length && !(sameType && (eraDistance === 0 || closeRuntime))) continue;
    const unionSize = new Set([...seed.genres, ...movie.genres]).size;
    const score = (unionSize ? 5 * genres.length / unionSize : 0)
      + Number(samePrimary) + Number(sameType) * 0.5
      + Math.max(0, 1 - eraDistance / 20) + Math.max(0, 1 - runtimeDistance / 30);
    const chips = genres.slice(0, 2).map(genreChip);
    if (eraDistance === 0 && era !== null) chips.push(eraChip(era));
    if (closeRuntime && chips.length < 3) chips.push({ kind: "runtime", label: "Similar runtime" });
    const vibeReason = genres.length
      ? `Shares ${genres.slice(0, 2).join(" and ")} with ${seed.title}.`
      : eraDistance === 0
        ? `Another ${seed.mediaType === "TV" ? "series" : "film"} from the ${era}s.`
        : runtimeDistance === 0 ? `Same runtime as ${seed.title}.` : `Runs within ${runtimeDistance} min of ${seed.title}.`;
    matches.push({ movie, vibeReason, chips, score });
    excluded.add(key);
  }
  return matches.sort((a, b) => b.score - a.score || rating(b.movie) - rating(a.movie))
    .slice(0, limit).map(({ movie, vibeReason, chips }) => ({ movie, vibeReason, chips }));
}
