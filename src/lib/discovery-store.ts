import { movieKey, type DiscoveryMovie, type TasteAction, type TasteEntry } from "./discovery-types";

const KEY = "watchlog:taste:v1";
const EVENT = "watchlog:taste-changed";
const EMPTY: TasteEntry[] = [];
let cachedRaw: string | null = null;
let cached: TasteEntry[] = EMPTY;

export function getTasteSnapshot(): TasteEntry[] {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === cachedRaw) return cached;
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    cached = Array.isArray(parsed) ? parsed.filter((e): e is TasteEntry => !!e?.movie && Number.isInteger(e.movie.tmdbId) && ["MOVIE", "TV"].includes(e.movie.mediaType) && typeof e.movie.title === "string" && Array.isArray(e.movie.genres) && ["love", "dislike", "save", "pass", "seen"].includes(e.action)) : EMPTY;
    cachedRaw = raw;
    return cached;
  } catch { return cached; }
}

export const getTasteServerSnapshot = () => EMPTY;
export function subscribeTaste(callback: () => void) {
  const storage = (e: StorageEvent) => { if (e.key === KEY || e.key === null) callback(); };
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", storage);
  return () => { window.removeEventListener(EVENT, callback); window.removeEventListener("storage", storage); };
}

export function writeTaste(entries: TasteEntry[]): void {
  // Do not claim a save succeeded when storage is full or disabled.
  localStorage.setItem(KEY, JSON.stringify(entries));
  window.dispatchEvent(new Event(EVENT));
}

export function recordTaste(movie: DiscoveryMovie, action: TasteAction) {
  const entries = getTasteSnapshot();
  const previous = entries.find(e => movieKey(e.movie) === movieKey(movie));
  const entry = { movie, action, updatedAt: new Date().toISOString() };
  writeTaste([entry, ...entries.filter(e => movieKey(e.movie) !== movieKey(movie))]);
  return { previous, entry };
}

export function restoreTaste(movie: DiscoveryMovie, previous?: TasteEntry) {
  const entries = getTasteSnapshot().filter(e => movieKey(e.movie) !== movieKey(movie));
  writeTaste(previous ? [previous, ...entries] : entries);
}
