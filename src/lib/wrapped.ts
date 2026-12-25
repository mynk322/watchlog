import { cleanListText, fromBase64Url, toBase64Url } from "./custom-list-share";
import { movieKey, type DiscoveryMovie, type TasteEntry } from "./discovery-types";
import { WATCHLOG_SHARE_URL } from "./share-links";
import { STARTER_CATALOG } from "./starter-catalog";
import { parseWatchLog } from "./watch-log";
import { ARCHETYPES } from "./week-in-film";

/** "all", or a UTC month as YYYY-MM. */
export type WrappedPeriod = string;
export interface WrappedFilm { tmdbId: number; title: string; releaseYear: number | null; posterUrl: string | null }
export interface WrappedStory {
  period: WrappedPeriod;
  count: number;
  minutes: number;
  /** Films with a known runtime, so partial hours are never presented as complete. */
  timed: number;
  loved: number;
  genres: { name: string; count: number }[];
  films: WrappedFilm[];
}

export const MAX_WRAPPED_TOKEN_LENGTH = 1600;
const MAX_COUNT = 100_000;
const GENRES = new Set([...Object.keys(ARCHETYPES), "TV Movie"]);
const CATALOG = new Map(STARTER_CATALOG.map(movie => [movieKey(movie), movie]));
const isPeriod = (value: unknown): value is WrappedPeriod => typeof value === "string" && /^(all|(19|20)\d{2}-(0[1-9]|1[0-2]))$/.test(value);

function watchedFilms(entries: TasteEntry[]) {
  return entries.flatMap(entry => {
    if (entry.movie.mediaType !== "MOVIE") return [];
    const log = parseWatchLog(entry.watchLog);
    const watched = log ? log.reaction !== "skip" : ["love", "dislike", "seen"].includes(entry.action);
    if (!watched) return [];
    const date = log ? log.watchedAt ?? log.loggedAt : null;
    const weight = log ? { loved: 3, liked: 2, meh: 1, skip: 0 }[log.reaction] : { love: 2, seen: 1, dislike: 0, save: 0, pass: 0 }[entry.action];
    return [{ movie: entry.movie, date, weight, recent: Date.parse(date ?? entry.updatedAt) || 0 }];
  });
}

/** Months holding dated diary logs, newest first, always including the current one. */
export function wrappedMonths(entries: TasteEntry[], day: string) {
  const current = day.slice(0, 7);
  const months = watchedFilms(entries).flatMap(film => film.date ? [new Date(film.date).toISOString().slice(0, 7)] : []);
  return [...new Set([current, ...months.filter(month => month <= current)])].sort().reverse();
}

/** A read-only view of existing taste entries; months need a diary date, all-time does not. */
export function buildWrapped(entries: TasteEntry[], period: WrappedPeriod): WrappedStory {
  const films = [...new Map(watchedFilms(entries)
    .filter(film => period === "all" || (!!film.date && new Date(film.date).toISOString().startsWith(period)))
    .map(film => [movieKey(film.movie), film])).values()];
  const genres = new Map<string, number>();
  for (const { movie } of films) for (const name of new Set(movie.genres)) if (GENRES.has(name)) genres.set(name, (genres.get(name) ?? 0) + 1);
  const runtimes = films.flatMap(({ movie }) => movie.runtime && movie.runtime > 0 ? [Math.round(movie.runtime)] : []);
  return {
    period,
    count: films.length,
    minutes: runtimes.reduce((sum, runtime) => sum + runtime, 0),
    timed: runtimes.length,
    loved: films.filter(film => film.weight >= 2).length,
    genres: [...genres].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 3),
    films: films.filter(film => film.weight > 0)
      .sort((a, b) => b.weight - a.weight || b.recent - a.recent || movieKey(a.movie).localeCompare(movieKey(b.movie)))
      .slice(0, 3).map(({ movie }) => ({ tmdbId: movie.tmdbId, title: movie.title, releaseYear: movie.releaseYear, posterUrl: movie.posterUrl })),
  };
}

export const wrappedPeriodLabel = (period: WrappedPeriod) => period === "all" ? "All-time"
  : new Date(`${period}-01T00:00:00Z`).toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" });
export const wrappedArchetype = (story: WrappedStory) => ARCHETYPES[story.genres[0]?.name] ?? "The Story Collector";
export const wrappedHours = (story: WrappedStory) => story.timed ? `${Math.round(story.minutes / 60)}${story.timed < story.count ? "+" : ""}` : null;
export function wrappedStats(story: WrappedStory) {
  const hours = wrappedHours(story);
  return [`${story.count} ${story.count === 1 ? "film" : "films"}`, hours && `${hours} ${hours === "1" ? "hour" : "hours"}`, `${story.loved} loved or liked`].filter(Boolean).join(" · ");
}

export const wrappedUrl = (token: string) => new URL(`/wrapped?story=${token}`, WATCHLOG_SHARE_URL).toString();

/** Public film facts and totals only: never notes, dates of individual watches or account data. */
export function encodeWrappedToken(story: WrappedStory): string | null {
  if (!story.count || !isPeriod(story.period)) return null;
  const build = (titleLimit: number) => toBase64Url(JSON.stringify({
    v: 1, p: story.period, n: story.count, m: story.minutes, t: story.timed, l: story.loved,
    g: story.genres.map(genre => [genre.name, genre.count]),
    f: story.films.map(film => CATALOG.has(`${film.tmdbId}:MOVIE`) ? [film.tmdbId] : [film.tmdbId, cleanListText(film.title, titleLimit), film.releaseYear]),
  }));
  for (const limit of [80, 40, 20]) {
    const token = build(limit);
    if (token.length <= MAX_WRAPPED_TOKEN_LENGTH) return token;
  }
  return null;
}

export function decodeWrappedToken(token: string | null | undefined): WrappedStory | null {
  if (!token || token.length > MAX_WRAPPED_TOKEN_LENGTH || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
  const whole = (value: unknown, max: number): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= max;
  try {
    const raw = JSON.parse(fromBase64Url(token));
    const { v, p, n, m, t, l, g, f } = raw;
    if (v !== 1 || !isPeriod(p) || !whole(n, MAX_COUNT) || !n || !whole(t, n) || !whole(l, n) || !whole(m, t * 1000)) return null;
    if (!Array.isArray(g) || g.length > 3 || !Array.isArray(f) || f.length > Math.min(3, n)) return null;
    const genres = g.map(([name, count]: unknown[]) => GENRES.has(name as string) && whole(count, n) ? { name: name as string, count } : null);
    const films = f.map(([id, title, year]: unknown[]): WrappedFilm | null => {
      if (!whole(id, 9_999_999_999) || !id) return null;
      const known: DiscoveryMovie | undefined = CATALOG.get(`${id}:MOVIE`);
      if (known) return { tmdbId: id, title: known.title, releaseYear: known.releaseYear, posterUrl: known.posterUrl };
      const name = typeof title === "string" ? cleanListText(title, 80) : "";
      return name ? { tmdbId: id, title: name, releaseYear: whole(year, 2200) && year ? year : null, posterUrl: null } : null;
    });
    if (genres.includes(null) || films.includes(null)) return null;
    return { period: p, count: n, minutes: m, timed: t, loved: l, genres: genres as WrappedStory["genres"], films: films as WrappedFilm[] };
  } catch { return null; }
}
