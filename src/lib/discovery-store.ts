import { movieKey, type DiscoveryMovie, type TasteAction, type TasteEntry } from "./discovery-types";

const KEY = "watchlog:taste:v1";
const EVENT = "watchlog:taste-changed";
const EMPTY: TasteEntry[] = [];
const cache = new Map<string, { raw: string | null; entries: TasteEntry[] }>();
const storageKey = (scope?: string) => scope ? `${KEY}:account:${scope}` : KEY;

export function getTasteSnapshot(scope?: string): TasteEntry[] {
  if (typeof window === "undefined") return EMPTY;
  try {
    const key = storageKey(scope);
    const raw = localStorage.getItem(key);
    const cached = cache.get(key);
    if (cached && raw === cached.raw) return cached.entries;
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    const entries = Array.isArray(parsed) ? parsed.filter((e): e is TasteEntry => !!e?.movie && Number.isInteger(e.movie.tmdbId) && ["MOVIE", "TV"].includes(e.movie.mediaType) && typeof e.movie.title === "string" && Array.isArray(e.movie.genres) && e.movie.genres.every((g: unknown) => typeof g === "string") && Number.isFinite(e.movie.voteAverage) && ["love", "dislike", "save", "pass", "seen"].includes(e.action)) : EMPTY;
    cache.set(key, { raw, entries });
    return entries;
  } catch { return EMPTY; }
}

export const getTasteServerSnapshot = () => EMPTY;
export function subscribeTaste(callback: () => void, scope?: string) {
  const storage = (e: StorageEvent) => { if (e.key === storageKey(scope) || e.key === `${storageKey(scope)}:skipped` || e.key === null) callback(); };
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", storage);
  return () => { window.removeEventListener(EVENT, callback); window.removeEventListener("storage", storage); };
}

export function getSkippedRaw(scope?: string): string {
  try { return localStorage.getItem(`${storageKey(scope)}:skipped`) ?? "[]"; } catch { return "[]"; }
}
export const getSkippedServerSnapshot = () => "[]";
export function parseSkipped(raw: string): string[] {
  try { const values: unknown = JSON.parse(raw); return Array.isArray(values) ? values.filter((v): v is string => typeof v === "string" && /^\d+:(MOVIE|TV)$/.test(v)).slice(0,1000) : []; } catch { return []; }
}
export function writeSkipped(keys: string[], scope?: string) {
  localStorage.setItem(`${storageKey(scope)}:skipped`,JSON.stringify(keys));
  window.dispatchEvent(new Event(EVENT));
}

export function writeTaste(entries: TasteEntry[], scope?: string): void {
  // Do not claim a save succeeded when storage is full or disabled.
  localStorage.setItem(storageKey(scope), JSON.stringify(entries));
  window.dispatchEvent(new Event(EVENT));
}

export function recordTaste(movie: DiscoveryMovie, action: TasteAction, scope?: string) {
  const entries = getTasteSnapshot(scope);
  const previous = entries.find(e => movieKey(e.movie) === movieKey(movie));
  // Saving is not a way to erase an existing watched/rating signal.
  if (action === "save" && previous && ["love", "dislike", "seen"].includes(previous.action)) return { previous, entry: previous };
  const entry = { movie, action, updatedAt: new Date().toISOString() };
  writeTaste([entry, ...entries.filter(e => movieKey(e.movie) !== movieKey(movie))], scope);
  return { previous, entry };
}

export function restoreTaste(movie: DiscoveryMovie, previous?: TasteEntry, scope?: string) {
  const entries = getTasteSnapshot(scope).filter(e => movieKey(e.movie) !== movieKey(movie));
  writeTaste(previous ? [previous, ...entries] : entries, scope);
}

export function mergeTasteEntries(library: TasteEntry[], account: TasteEntry[], local: TasteEntry[]) {
  const all = new Map([...library,...account].map(e => [movieKey(e.movie),e]));
  for (const entry of local) {
    const current = all.get(movieKey(entry.movie));
    // A later account edit (including one from another device) wins over a stale browser mirror.
    if (!current || !current.updatedAt || Date.parse(entry.updatedAt) >= Date.parse(current.updatedAt)) all.set(movieKey(entry.movie),entry);
  }
  return [...all.values()];
}
