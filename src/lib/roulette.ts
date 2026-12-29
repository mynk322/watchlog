import { movieKey, type DiscoveryMovie, type TasteEntry } from "./discovery-types";
import type { GhostItem } from "./ghost-watchlist";
import { WATCHLOG_SHARE_URL } from "./share-links";
import { buildMovieNightIcs } from "./movie-night-calendar";

export const ROULETTE_MIN = 3;
export const ROULETTE_LIMIT = 8;
export const ROULETTE_TITLE_LIMIT = 80;
export type RouletteMode = "single" | "elimination";

export interface RouletteEntry {
  /** `movieKey` for a film, `custom:<title>` for a typed suggestion. */
  id: string;
  title: string;
  year: number | null;
  posterUrl: string | null;
}

export interface RouletteResult {
  pick: RouletteEntry;
  mode: RouletteMode;
  /** How many films were in the running. */
  finalists: number;
}

export interface RouletteLock extends RouletteResult {
  id: string;
  startsAt: string;
}

export interface RouletteState {
  entries: RouletteEntry[];
  mode: RouletteMode;
  lock?: RouletteLock;
}

export const EMPTY_ROULETTE: RouletteState = { entries: [], mode: "single" };

const FILM_ID = /^[1-9]\d{0,9}:(MOVIE|TV)$/;
const isArtwork = (url: unknown): url is string => typeof url === "string" && url.startsWith("https://image.tmdb.org/");
const sameName = (title: string) => title.trim().replace(/\s+/g, " ").toLocaleLowerCase();

export const filmEntry = (movie: Pick<DiscoveryMovie, "tmdbId" | "mediaType" | "title" | "releaseYear" | "posterUrl">): RouletteEntry => ({
  // Older saved entries can lack these fields; the stored wheel needs explicit nulls.
  id: movieKey(movie), title: movie.title, year: movie.releaseYear ?? null, posterUrl: isArtwork(movie.posterUrl) ? movie.posterUrl : null,
});

/** Saved films, including watchlist-button saves that only live in the guest store. A taste choice wins over those. */
export function watchlistEntries(taste: TasteEntry[], guest: GhostItem[], catalog: RouletteEntry[]) {
  const chosen = new Set(taste.map(e => movieKey(e.movie)));
  const extra = guest.flatMap(item => {
    if (item?.status !== "WATCHLIST" || typeof item.title !== "string" || !item.title.trim()) return [];
    const id = movieKey(item);
    if (!FILM_ID.test(id) || chosen.has(id)) return [];
    return [catalog.find(e => e.id === id) ?? { id, title: item.title, year: null, posterUrl: isArtwork(item.posterUrl) ? item.posterUrl : null }];
  });
  return [...taste.filter(e => e.action === "save").map(e => filmEntry(e.movie)), ...extra];
}

export function customEntry(input: string): RouletteEntry | null {
  const title = input.trim().replace(/\s+/g, " ").slice(0, ROULETTE_TITLE_LIMIT).trim();
  return title ? { id: `custom:${sameName(title)}`, title, year: null, posterUrl: null } : null;
}

export function filmHref(entry: RouletteEntry) {
  if (!FILM_ID.test(entry.id)) return null;
  return `/?${new URLSearchParams({ film: entry.id, q: entry.title.slice(0, 160) })}`;
}

/** Appends new suggestions up to the wheel limit, skipping ones already on it. */
export function addEntries(current: RouletteEntry[], incoming: RouletteEntry[]) {
  const next = [...current];
  for (const entry of incoming) {
    if (next.length >= ROULETTE_LIMIT) break;
    // A typed title and the same film picked from the catalog are one suggestion.
    const typed = entry.id.startsWith("custom:");
    const duplicate = next.some(e => e.id === entry.id || (typed || e.id.startsWith("custom:")) && sameName(e.title) === sameName(entry.title));
    if (!duplicate) next.push(entry);
  }
  return next;
}

const isEntry = (e: unknown): e is RouletteEntry => {
  const v = e as RouletteEntry | null | undefined;
  return typeof v?.id === "string" && (FILM_ID.test(v.id) || v.id.startsWith("custom:")) && typeof v.title === "string" && !!v.title.trim() &&
    (v.year === null || Number.isInteger(v.year)) && (v.posterUrl === null || isArtwork(v.posterUrl));
};
const isFinalistCount = (n: unknown): n is number => Number.isInteger(n) && Number(n) >= ROULETTE_MIN && Number(n) <= ROULETTE_LIMIT;
const parseMode = (mode: unknown): RouletteMode => mode === "elimination" ? "elimination" : "single";

function parseLock(value: unknown): RouletteLock | undefined {
  const lock = value as RouletteLock | null | undefined;
  return lock && isEntry(lock.pick) && isFinalistCount(lock.finalists) && typeof lock.id === "string" && /^[\w-]{1,80}$/.test(lock.id) &&
    typeof lock.startsAt === "string" && Number.isFinite(Date.parse(lock.startsAt))
    ? { pick: lock.pick, mode: parseMode(lock.mode), finalists: lock.finalists, id: lock.id, startsAt: lock.startsAt } : undefined;
}

export function parseRoulette(raw: string | null): RouletteState {
  if (!raw) return EMPTY_ROULETTE;
  try {
    const value = JSON.parse(raw) as { entries?: unknown; mode?: unknown; lock?: unknown } | null;
    const entries = Array.isArray(value?.entries) ? value.entries.filter(isEntry) : [];
    const lock = parseLock(value?.lock);
    return { entries: addEntries([], entries), mode: parseMode(value?.mode), ...(lock ? { lock } : {}) };
  } catch { return EMPTY_ROULETTE; }
}

/** A lock lasts until the end of the local day it starts on, or 4am for a start just past midnight. */
export function isTonight(startsAt: string, now = new Date()) {
  const start = new Date(startsAt);
  const expires = new Date(start);
  expires.setHours(start.getHours() < 4 ? 4 : 24, 0, 0, 0);
  return now < expires && start.getTime() - now.getTime() < 24 * 60 * 60_000;
}

/** 7:30pm today, or 45 minutes from now when that is under 30 minutes away, so the alarm is never in the past. */
export function tonightStart(now = new Date()) {
  const evening = new Date(now);
  evening.setHours(19, 30, 0, 0);
  return evening.getTime() - now.getTime() >= 30 * 60_000 ? evening : new Date(now.getTime() + 45 * 60_000);
}

export function resultShareUrl({ pick, mode, finalists }: RouletteResult, base = WATCHLOG_SHARE_URL) {
  const url = new URL("/roulette", base);
  url.searchParams.set("pick", pick.title.slice(0, ROULETTE_TITLE_LIMIT));
  if (FILM_ID.test(pick.id)) url.searchParams.set("film", pick.id);
  url.searchParams.set("mode", mode);
  url.searchParams.set("n", String(finalists));
  return url.toString();
}

/** The reminder links back to the shared result, not an empty wheel. */
export function lockCalendar(lock: RouletteLock, now = new Date()) {
  const [tmdbId, mediaType] = lock.pick.id.split(":");
  const film = FILM_ID.test(lock.pick.id) ? { tmdbId: Number(tmdbId), mediaType: mediaType as "MOVIE" | "TV" } : undefined;
  return buildMovieNightIcs({
    movie: { title: lock.pick.title, ...film }, startsAt: new Date(lock.startsAt), appUrl: resultShareUrl(lock), now, uid: `${lock.id}@watchlog`,
    watchUrl: film && `https://www.themoviedb.org/${film.mediaType === "TV" ? "tv" : "movie"}/${film.tmdbId}/watch?locale=IN`,
  });
}

/** Reads the public fields of a shared result link; anything incomplete is ignored. */
export function sharedResult(params: Pick<URLSearchParams, "get">): RouletteResult | null {
  const entry = customEntry((params.get("pick") ?? "").replace(/[\u0000-\u001f\u007f-\u009f]/g, " "));
  const mode = params.get("mode");
  const finalists = Number(params.get("n"));
  if (!entry || (mode !== "single" && mode !== "elimination") || !isFinalistCount(finalists)) return null;
  const film = params.get("film");
  return { pick: film && FILM_ID.test(film) ? { ...entry, id: film } : entry, mode, finalists };
}

const randomUint32 = () => crypto.getRandomValues(new Uint32Array(1))[0];

/** Unbiased index in [0, count); rejects the uneven tail of the 32-bit range. */
export function randomIndex(count: number, next: () => number = randomUint32) {
  const limit = 2 ** 32 - (2 ** 32 % count);
  let value = next();
  while (value >= limit) value = next();
  return value % count;
}

export function randomSample<T>(items: T[], size: number, next?: () => number) {
  const pool = [...items];
  return Array.from({ length: Math.min(size, pool.length) }, () => pool.splice(randomIndex(pool.length, next), 1)[0]);
}

/**
 * Next clockwise rotation that leaves wedge `index` (of `count`, starting at 12 o'clock)
 * under the top pointer. `offset` in (0, 1) is where inside the wedge the pointer rests.
 */
export function spinRotation(previous: number, index: number, count: number, offset = 0.5, turns = 5) {
  const target = (360 - (index + offset) * (360 / count)) % 360;
  const delta = (target - (previous % 360) + 360) % 360;
  return previous + turns * 360 + delta;
}

/** SVG path for one wedge of a circle centred on (0, 0). Needs at least two wedges. */
export function wedgePath(index: number, count: number, radius: number) {
  const point = (i: number) => {
    const angle = (i / count) * 2 * Math.PI;
    return `${(Math.sin(angle) * radius).toFixed(3)} ${(-Math.cos(angle) * radius).toFixed(3)}`;
  };
  return `M0 0 L${point(index)} A${radius} ${radius} 0 0 1 ${point(index + 1)} Z`;
}
