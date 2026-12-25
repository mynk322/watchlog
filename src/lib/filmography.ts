import { movieKey, type DiscoveryMovie, type TasteEntry } from "./discovery-types";

export type FilmographyRole = "director" | "actor";
export interface FilmPerson { id: number; name: string; role: FilmographyRole; profilePath: string | null }
export interface Filmography { person: FilmPerson; films: DiscoveryMovie[]; capped: boolean }
export interface FeaturedFilmography { person: FilmPerson; filmIds: number[] }
/** A film one bulk add created; `accountSavedAt` identifies the account row it wrote. */
export interface BulkSave { movie: DiscoveryMovie; accountSavedAt?: string }
export type FilmStatus = "loved" | "seen" | "saved" | "hidden" | "unseen";

export const FILMOGRAPHY_LIMIT = 60;
export const FILMOGRAPHY_MIN_VOTES = 50;
const LEADING_CAST = 10;

export interface FilmCredit {
  tmdbId: number; title: string; releaseDate: string | null; posterUrl: string | null; backdropUrl: string | null;
  overview: string; genres: string[]; voteAverage: number; voteCount: number; popularity: number;
  job?: string; character?: string; order?: number;
}

/** Released feature films a person directed or had a leading role in, newest first. */
export function selectFilmography(credits: FilmCredit[], role: FilmographyRole, day: string) {
  const films = new Map<number, FilmCredit>();
  for (const film of credits) {
    const credited = role === "director" ? film.job === "Director"
      : (film.order ?? LEADING_CAST) < LEADING_CAST && !/\b(self|himself|herself|uncredited|archive)\b/i.test(film.character ?? "");
    if (credited && film.releaseDate && film.releaseDate <= day && film.voteCount >= FILMOGRAPHY_MIN_VOTES
      && !film.genres.includes("Documentary") && !film.genres.includes("TV Movie")) films.set(film.tmdbId, film);
  }
  const selected = [...films.values()].sort((a, b) => b.voteCount - a.voteCount).slice(0, FILMOGRAPHY_LIMIT)
    .sort((a, b) => b.releaseDate!.localeCompare(a.releaseDate!));
  return {
    capped: films.size > FILMOGRAPHY_LIMIT,
    films: selected.map((film): DiscoveryMovie => ({
      tmdbId: film.tmdbId, mediaType: "MOVIE", title: film.title, releaseYear: Number(film.releaseDate!.slice(0, 4)), releaseDate: film.releaseDate,
      posterUrl: film.posterUrl?.replace("/t/p/original/", "/t/p/w500/") ?? null,
      backdropUrl: film.backdropUrl?.replace("/t/p/original/", "/t/p/w1280/") ?? null,
      overview: film.overview, genres: film.genres, runtime: null, voteAverage: film.voteAverage, voteCount: film.voteCount, popularity: film.popularity,
    })),
  };
}

export function filmStatus(entry: TasteEntry | undefined): FilmStatus {
  if (!entry) return "unseen";
  if (entry.action === "love") return "loved";
  if (entry.action === "save") return "saved";
  // A later Skip does not erase a watch that was already logged.
  if (entry.action === "pass") return entry.watchLog?.watchedAt ? "seen" : "hidden";
  return "seen";
}

export function filmographyProgress<T extends Pick<DiscoveryMovie, "tmdbId" | "mediaType">>(films: T[], entries: TasteEntry[]) {
  const known = new Map(entries.map(entry => [movieKey(entry.movie), entry]));
  const counts: Record<FilmStatus, number> = { loved: 0, seen: 0, saved: 0, hidden: 0, unseen: 0 };
  const remaining: T[] = [];
  for (const film of films) {
    const status = filmStatus(known.get(movieKey(film)));
    counts[status]++;
    if (status === "unseen") remaining.push(film);
  }
  const watched = counts.loved + counts.seen;
  const total = films.length;
  return { total, watched, ...counts, remaining, percent: total ? Math.floor(watched / total * 100) : 0, complete: total > 0 && watched === total };
}
