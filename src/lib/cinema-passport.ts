import { DAY_MS, isDiscoveryDay } from "./discovery-day";
import { movieKey, type DiscoveryMovie, type TasteEntry } from "./discovery-types";
import { PASSPORT_CREDITS } from "./passport-credits";
import { parseWatchLog } from "./watch-log";

export const PASSPORT_PATH = "/taste/passport";
export const PASSPORT_STAMPS = ["Decade", "Country", "Director"] as const;
const MAX_WEEKS = 999;
const MAX_TOKEN_LENGTH = 4200;
const POSTER = /^[A-Za-z0-9]{1,64}\.(jpg|png)$/;
const TMDB_POSTERS = "https://image.tmdb.org/t/p/w500/";

type Stamps = [string | null, string | null, string | null];
type PickRow = [number, DiscoveryMovie["mediaType"], string, string[], number | null, string | null];
export type CinemaPassport = { picks: DiscoveryMovie[]; stamps: Stamps; streak: number };

function cleanText(value: string, max: number) {
  return Array.from(value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").trim()).slice(0, max).join("").trim();
}

function validText(value: unknown, max: number): value is string {
  return typeof value === "string" && value !== "" && value === cleanText(value, max);
}

function validYear(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1870 && value <= 2199;
}

function mostCommon(values: string[]) {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort(([a, countA], [b, countB]) => countB - countA || (a < b ? -1 : a === b ? 0 : 1))[0]?.[0] ?? null;
}

function watchedTime(entry: TasteEntry) {
  const log = parseWatchLog(entry.watchLog);
  const date = log?.watchedAt ?? (log && log.reaction !== "skip" ? log.loggedAt : null);
  return date ? Date.parse(date) : null;
}

export function passportStamps(entries: TasteEntry[]): Stamps {
  const films = [...new Map(entries
    .filter(entry => entry.movie.mediaType === "MOVIE" && (["love", "seen", "dislike"].includes(entry.action) || watchedTime(entry) !== null))
    .map(({ movie }) => [movieKey(movie), movie])).values()];
  const decades: string[] = [], countries: string[] = [], directors: string[] = [];
  for (const { tmdbId, releaseYear } of films) {
    if (validYear(releaseYear)) decades.push(`${Math.floor(releaseYear / 10) * 10}s`);
    const credits = PASSPORT_CREDITS[tmdbId];
    if (credits) {
      countries.push(...new Set(credits[0]));
      directors.push(...new Set(credits[1]));
    }
  }
  return [mostCommon(decades), mostCommon(countries), mostCommon(directors)];
}

const WEEK_MS = 7 * DAY_MS;
// The first Monday after the Unix epoch anchors UTC calendar weeks.
const MONDAY = 4 * DAY_MS;
const week = (time: number) => Math.floor((time - MONDAY) / WEEK_MS);

export function weeklyWatchStreak(entries: TasteEntry[], day: string, libraryWatchDates: Readonly<Record<string, string>> = {}): number {
  if (!isDiscoveryDay(day)) return 0;
  const today = Date.parse(day);
  const watchByFilm = new Map<string, number>();
  for (const entry of entries) {
    const time = watchedTime(entry);
    if (entry.movie.mediaType === "MOVIE" && time !== null && time < today + DAY_MS) watchByFilm.set(movieKey(entry.movie), time);
  }
  for (const [film, date] of Object.entries(libraryWatchDates)) {
    const time = Date.parse(date);
    if (time < today + DAY_MS) watchByFilm.set(film, time);
  }
  const watched = new Set([...watchByFilm.values()].map(week));
  let start = week(today);
  if (!watched.has(start)) start--;
  let count = 0;
  while (count < MAX_WEEKS && watched.has(start - count)) count++;
  return count;
}

export function createCinemaPassport(entries: TasteEntry[], day: string, libraryWatchDates: Readonly<Record<string, string>> = {}): CinemaPassport {
  const favourites = entries.filter(entry => entry.action === "love")
    .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
  const picks = new Map<string, DiscoveryMovie>();
  for (const { movie } of favourites) {
    if (!picks.has(movieKey(movie))) picks.set(movieKey(movie), movie);
    if (picks.size === 4) break;
  }
  return { picks: [...picks.values()],
    stamps: passportStamps(entries), streak: weeklyWatchStreak(entries, day, libraryWatchDates) };
}

export function encodeCinemaPassport({ picks, stamps, streak }: CinemaPassport): string {
  const rows: PickRow[] = picks.slice(0, 4).map(movie => {
    const path = movie.posterUrl?.match(/^https:\/\/image\.tmdb\.org\/t\/p\/(?:original|[wh][1-9]\d*)\/([A-Za-z0-9]{1,64}\.(?:jpg|png))$/)?.[1];
    return [movie.tmdbId, movie.mediaType, cleanText(movie.title, 60),
      [...new Set(movie.genres.map(genre => cleanText(genre, 20)).filter(Boolean))].slice(0, 3),
      validYear(movie.releaseYear) ? movie.releaseYear : null, path ?? null];
  });
  const bytes = new TextEncoder().encode(JSON.stringify([1, rows, stamps.map(label => label ? cleanText(label, 32) : null), streak]));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function decodeCinemaPassport(token: string | null | undefined): CinemaPassport | null {
  if (!token || token.length > MAX_TOKEN_LENGTH || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
  try {
    const bytes = Uint8Array.from(atob(token.replaceAll("-", "+").replaceAll("_", "/")), char => char.charCodeAt(0));
    const data: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!Array.isArray(data) || data.length !== 4 || data[0] !== 1) return null;
    const [, rows, stamps, streak] = data;
    if (!Array.isArray(rows) || rows.length < 1 || rows.length > 4 ||
        !Array.isArray(stamps) || stamps.length !== 3 || !stamps.every(label => label === null || validText(label, 32)) ||
        !Number.isSafeInteger(streak) || streak < 0 || streak > MAX_WEEKS) return null;
    const picks: DiscoveryMovie[] = [];
    const seen = new Set<string>();
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== 6) return null;
      const [tmdbId, mediaType, title, genres, releaseYear, poster] = row;
      if (!Number.isSafeInteger(tmdbId) || tmdbId < 1 || tmdbId > 9_999_999_999 ||
          (mediaType !== "MOVIE" && mediaType !== "TV") || !validText(title, 60) ||
          !Array.isArray(genres) || genres.length > 3 || !genres.every(genre => validText(genre, 20)) ||
          (releaseYear !== null && !validYear(releaseYear)) ||
          (poster !== null && (typeof poster !== "string" || !POSTER.test(poster)))) return null;
      const movie: DiscoveryMovie = { tmdbId, mediaType, title, genres: [...new Set<string>(genres)], releaseYear,
        posterUrl: poster ? TMDB_POSTERS + poster : null, backdropUrl: null, overview: "", runtime: null, voteAverage: 0 };
      const key = movieKey(movie);
      if (seen.has(key)) return null;
      seen.add(key);
      picks.push(movie);
    }
    return { picks, stamps: [stamps[0], stamps[1], stamps[2]], streak };
  } catch { return null; }
}
