import { movieKey, type DiscoveryMovie } from "./discovery-types";

export const ROULETTE_LIMIT = 12;
export const ROULETTE_TITLE_LIMIT = 80;
export type RouletteMode = "single" | "knockout";

export interface RouletteEntry {
  /** `movieKey` for a film, `custom:<title>` for a typed suggestion. */
  id: string;
  title: string;
  year: number | null;
  posterUrl: string | null;
}

export interface RouletteState {
  entries: RouletteEntry[];
  mode: RouletteMode;
}

export const EMPTY_ROULETTE: RouletteState = { entries: [], mode: "single" };

const FILM_ID = /^[1-9]\d{0,9}:(MOVIE|TV)$/;
const isArtwork = (url: unknown): url is string => typeof url === "string" && url.startsWith("https://image.tmdb.org/");
const sameName = (title: string) => title.trim().replace(/\s+/g, " ").toLocaleLowerCase();

export const filmEntry = (movie: Pick<DiscoveryMovie, "tmdbId" | "mediaType" | "title" | "releaseYear" | "posterUrl">): RouletteEntry => ({
  // Older saved entries can lack these fields; the stored wheel needs explicit nulls.
  id: movieKey(movie), title: movie.title, year: movie.releaseYear ?? null, posterUrl: isArtwork(movie.posterUrl) ? movie.posterUrl : null,
});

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

export function parseRoulette(raw: string | null): RouletteState {
  if (!raw) return EMPTY_ROULETTE;
  try {
    const value = JSON.parse(raw) as { entries?: unknown; mode?: unknown } | null;
    const entries = Array.isArray(value?.entries) ? value.entries.filter((e): e is RouletteEntry =>
      typeof e?.id === "string" && (FILM_ID.test(e.id) || e.id.startsWith("custom:")) && typeof e.title === "string" && !!e.title.trim() &&
      (e.year === null || Number.isInteger(e.year)) && (e.posterUrl === null || isArtwork(e.posterUrl))) : [];
    return { entries: addEntries([], entries), mode: value?.mode === "knockout" ? "knockout" : "single" };
  } catch { return EMPTY_ROULETTE; }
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
