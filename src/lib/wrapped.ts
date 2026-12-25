import { cleanListText, fromBase64Url, toBase64Url } from "./custom-list-share";
import { movieKey, type DiscoveryMovie, type TasteEntry } from "./discovery-types";
import { WATCHLOG_SHARE_URL } from "./share-links";
import { STARTER_CATALOG } from "./starter-catalog";
import STARTER_DIRECTORS from "./starter-directors.json";
import { parseWatchLog } from "./watch-log";
import { ARCHETYPES } from "./week-in-film";

/** "all", or a UTC month as YYYY-MM. */
export type WrappedPeriod = string;
export interface WrappedFilm { tmdbId: number; title: string; releaseYear: number | null; posterUrl: string | null }
export interface WrappedStory {
  period: WrappedPeriod;
  count: number;
  /** Films with any taste choice in the period, watched ones included. */
  swiped: number;
  decade: { start: number; count: number } | null;
  director: { name: string; count: number } | null;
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

/** A newer diary entry may lack a runtime that the replaced library or account copy knew. */
export function withKnownRuntimes(entries: TasteEntry[], sources: TasteEntry[]) {
  const runtimes = new Map(sources.flatMap(({ movie }) => movie.runtime && movie.runtime > 0 ? [[movieKey(movie), movie.runtime] as const] : []));
  return entries.map(entry => {
    const runtime = runtimes.get(movieKey(entry.movie));
    return runtime && !(entry.movie.runtime && entry.movie.runtime > 0) ? { ...entry, movie: { ...entry.movie, runtime } } : entry;
  });
}

/** A diary entry's choice dates from the first watch or log, so later note edits don't move it. */
function choiceMonth(entry: TasteEntry) {
  const log = parseWatchLog(entry.watchLog);
  return monthOf(log ? log.watchedAt ?? log.loggedAt : entry.updatedAt);
}

/** Director names by TMDB id; null marks a lookup that failed. */
export type WrappedDirectors = Record<number, string[] | null>;
const BUNDLED: Record<string, string[]> = STARTER_DIRECTORS;
const monthOf = (value: string | null) => {
  const time = Date.parse(value ?? "");
  return Number.isNaN(time) ? null : new Date(time).toISOString().slice(0, 7);
};

function periodFilms(entries: TasteEntry[], period: WrappedPeriod) {
  return [...new Map(watchedFilms(entries)
    .filter(film => period === "all" || monthOf(film.date) === period)
    .map(film => [movieKey(film.movie), film])).values()];
}

/** Stored credits keep at most two directors, so only a single name is known to be complete. */
export function completeStoredDirectors(stored: WrappedDirectors): WrappedDirectors {
  return Object.fromEntries(Object.entries(stored).filter(([, names]) => names?.length === 1));
}

/** Stored credits stand in wherever a lookup brought back no directors. */
export function withStoredDirectors(found: WrappedDirectors, stored: WrappedDirectors): WrappedDirectors {
  return { ...found, ...Object.fromEntries(Object.entries(stored).filter(([id]) => !found[Number(id)]?.length)) };
}

/** Loved or liked films whose director is neither bundled nor already looked up. */
export function wrappedDirectorLookups(entries: TasteEntry[], period: WrappedPeriod, known: WrappedDirectors) {
  return periodFilms(entries, period)
    .filter(({ movie, weight }) => weight >= 2 && !BUNDLED[movie.tmdbId] && !(movie.tmdbId in known))
    .sort((a, b) => b.recent - a.recent)
    .slice(0, 200).map(film => film.movie.tmdbId);
}

/** Months holding diary logs or taste choices, newest first, always including the current one. */
export function wrappedMonths(entries: TasteEntry[], day: string) {
  const current = day.slice(0, 7);
  const months = [...watchedFilms(entries).map(film => monthOf(film.date)), ...entries.filter(entry => entry.movie.mediaType === "MOVIE").map(choiceMonth)];
  return [...new Set([current, ...months.filter((month): month is string => !!month && month <= current)])].sort().reverse();
}

/** A read-only view of existing taste entries; months need a diary date to count as watched, all-time does not. */
export function buildWrapped(entries: TasteEntry[], period: WrappedPeriod, directors: WrappedDirectors = {}): WrappedStory {
  const films = periodFilms(entries, period);
  const swiped = new Set([
    ...films.map(film => movieKey(film.movie)),
    ...entries.filter(entry => entry.movie.mediaType === "MOVIE" && (period === "all" || choiceMonth(entry) === period)).map(entry => movieKey(entry.movie)),
  ]).size;
  const decades = new Map<number, { count: number; weight: number }>();
  const people = new Map<string, { count: number; weight: number }>();
  const tally = <K,>(map: Map<K, { count: number; weight: number }>, key: K, weight: number) => {
    const current = map.get(key) ?? { count: 0, weight: 0 };
    map.set(key, { count: current.count + 1, weight: current.weight + weight });
  };
  for (const { movie, weight } of films) {
    if (movie.releaseYear) tally(decades, Math.floor(movie.releaseYear / 10) * 10, weight);
    if (weight >= 2) for (const name of new Set(BUNDLED[movie.tmdbId] ?? directors[movie.tmdbId])) tally(people, name, weight);
  }
  const decade = [...decades].sort(([a, x], [b, y]) => y.count - x.count || y.weight - x.weight || b - a)[0];
  const director = [...people].sort(([a, x], [b, y]) => y.count - x.count || y.weight - x.weight || a.localeCompare(b))[0];
  const genres = new Map<string, number>();
  for (const { movie } of films) for (const name of new Set(movie.genres)) if (GENRES.has(name)) genres.set(name, (genres.get(name) ?? 0) + 1);
  const runtimes = films.flatMap(({ movie }) => movie.runtime && movie.runtime > 0 ? [Math.round(movie.runtime)] : []);
  return {
    period,
    count: films.length,
    swiped,
    decade: decade ? { start: decade[0], count: decade[1].count } : null,
    director: director ? { name: director[0], count: director[1].count } : null,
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
export function wrappedHours(story: WrappedStory) {
  if (!story.timed) return null;
  if (story.timed >= story.count) return `${Math.round(story.minutes / 60)}`;
  // A partial total is a minimum, so it only rounds down.
  const known = Math.floor(story.minutes / 60);
  return known ? `${known}+` : null;
}
export function wrappedStats(story: WrappedStory) {
  const hours = wrappedHours(story);
  return [`${story.count} ${story.count === 1 ? "film" : "films"}`, hours && `${hours} ${hours === "1" ? "hour" : "hours"}`, `${story.loved} loved or liked`].filter(Boolean).join(" · ");
}

export const wrappedUrl = (token: string) => new URL(`/wrapped?story=${token}`, WATCHLOG_SHARE_URL).toString();

/** Public film facts and totals only: never notes, dates of individual watches or account data. */
export function encodeWrappedToken(story: WrappedStory): string | null {
  if (!story.swiped || !isPeriod(story.period)) return null;
  const build = (titleLimit: number) => toBase64Url(JSON.stringify({
    v: 1, p: story.period, n: story.count, s: story.swiped,
    e: story.decade && [story.decade.start, story.decade.count],
    d: story.director && [cleanListText(story.director.name, titleLimit), story.director.count], m: story.minutes, t: story.timed, l: story.loved,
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
    const { v, p, n, s, e, d, m, t, l, g, f } = raw;
    if (v !== 1 || !isPeriod(p) || !whole(n, MAX_COUNT) || !whole(s, MAX_COUNT) || !s || s < n || !whole(t, n) || !whole(l, n) || !whole(m, t * 1000)) return null;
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
    let decade: WrappedStory["decade"] = null;
    if (e !== null) {
      const [start, count] = e;
      if (!whole(start, 2200) || start < 1800 || start % 10 || !whole(count, n) || !count) return null;
      decade = { start, count };
    }
    let director: WrappedStory["director"] = null;
    if (d !== null) {
      const [who, count] = d;
      const name = typeof who === "string" ? cleanListText(who, 80) : "";
      if (!name || !whole(count, l) || !count) return null;
      director = { name, count };
    }
    return { period: p, count: n, swiped: s, decade, director, minutes: m, timed: t, loved: l, genres: genres as WrappedStory["genres"], films: films as WrappedFilm[] };
  } catch { return null; }
}
