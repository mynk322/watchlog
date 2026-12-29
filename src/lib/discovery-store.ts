import { movieKey, type DiscoveryLibraryItem, type DiscoveryMovie, type TasteAction, type TasteEntry, type WatchReaction } from "./discovery-types";
import { cleanWatchNote, watchAction } from "./watch-log";
import { getGhostItems, subscribeGhost } from "./ghost-watchlist";
import { parseDiscoveryMovie } from "./discovery-validation";
import { updateOfflineWatchlist, writeOfflineCache } from "./offline-cache";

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
  const storage = (e: StorageEvent) => { if (e.key === storageKey(scope) || e.key === null) callback(); };
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", storage);
  return () => { window.removeEventListener(EVENT, callback); window.removeEventListener("storage", storage); };
}

export function writeTaste(entries: TasteEntry[], scope?: string): void {
  // Do not claim a save succeeded when storage is full or disabled.
  const previous = scope ? getTasteSnapshot(scope) : [];
  localStorage.setItem(storageKey(scope), JSON.stringify(entries));
  if (scope) {
    const previousByKey = new Map(previous.map(entry => [movieKey(entry.movie), entry]));
    const keys = new Set(entries.map(entry => movieKey(entry.movie)));
    const changed = entries.filter(entry => previousByKey.get(movieKey(entry.movie)) !== entry);
    updateOfflineWatchlist(
      scope,
      changed.filter(entry => entry.action === "save").map(entry => entry.movie),
      [
        ...changed.filter(entry => entry.action !== "save"),
        ...previous.filter(entry => entry.action === "save" && !keys.has(movieKey(entry.movie))),
      ].map(entry => entry.movie),
    );
  }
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

/** One write for a whole batch; films with any existing choice are left alone. */
export function saveAllTaste(movies: DiscoveryMovie[], scope?: string) {
  const entries = getTasteSnapshot(scope);
  const known = new Set(entries.map(e => movieKey(e.movie)));
  const updatedAt = new Date().toISOString();
  const added: TasteEntry[] = movies.filter(movie => !known.has(movieKey(movie))).map(movie => ({ movie, action: "save", updatedAt }));
  if (added.length) writeTaste([...added, ...entries], scope);
  return added;
}

export function restoreTaste(movie: DiscoveryMovie, previous?: TasteEntry, scope?: string) {
  const entries = getTasteSnapshot(scope).filter(e => movieKey(e.movie) !== movieKey(movie));
  writeTaste(previous ? [previous, ...entries] : entries, scope);
}

export function backfillSavedRuntime(saved: TasteEntry, runtime: number, scope?: string) {
  const entries = getTasteSnapshot(scope);
  const index = entries.findIndex(entry => movieKey(entry.movie) === movieKey(saved.movie) &&
    entry.action === "save" && entry.updatedAt === saved.updatedAt && !(entry.movie.runtime && entry.movie.runtime > 0));
  if (index < 0) return false;
  const current = entries[index];
  writeTaste(entries.map((entry, i) => i === index ? { ...current, movie: { ...current.movie, runtime } } : entry), scope);
  return true;
}

export function recordWatchLog(movie: DiscoveryMovie, reaction: WatchReaction, note = "", scope?: string, accountEntry?: TasteEntry) {
  const entries = getTasteSnapshot(scope);
  const previous = entries.find(e => movieKey(e.movie) === movieKey(movie));
  // Frozen daily picks may predate the runtime fetched when saving a film.
  const knownRuntime = accountEntry?.movie.runtime || previous?.movie.runtime;
  if (!(movie.runtime && movie.runtime > 0) && knownRuntime && knownRuntime > 0) movie = { ...movie, runtime: knownRuntime };
  const accountMovie = accountEntry?.movie;
  const savedMovie = previous?.movie;
  movie = {
    ...movie,
    directorIds: movie.directorIds ?? accountMovie?.directorIds ?? savedMovie?.directorIds,
    castIds: movie.castIds ?? accountMovie?.castIds ?? savedMovie?.castIds,
    keywords: movie.keywords ?? accountMovie?.keywords ?? savedMovie?.keywords,
    originalLanguage: movie.originalLanguage ?? accountMovie?.originalLanguage ?? savedMovie?.originalLanguage
      ?? [movie, accountMovie, savedMovie].find(source => source?.originalLanguage === null)?.originalLanguage,
  };
  const updatedAt = new Date().toISOString();
  const previousLog = accountEntry?.watchLog ?? previous?.watchLog;
  const watchedAt = previousLog?.watchedAt ?? (previousLog && previousLog.reaction !== "skip" ? previousLog.loggedAt : reaction !== "skip" ? updatedAt : undefined);
  const loggedAt = reaction === "skip" ? previousLog?.loggedAt ?? updatedAt : watchedAt ?? updatedAt;
  const entry: TasteEntry = { movie, action: watchAction(reaction), updatedAt,
    watchLog: { reaction, note: cleanWatchNote(note), loggedAt, ...(watchedAt ? { watchedAt } : {}) } };
  writeTaste([entry, ...entries.filter(e => movieKey(e.movie) !== movieKey(movie))], scope);
  return { previous, entry };
}

/** Account titles expressed as taste entries; they carry no edit timestamp. */
export const libraryTasteEntries = (library: DiscoveryLibraryItem[]): TasteEntry[] => library.map(m => ({ movie: m, action: m.status === "WATCHLIST" ? "save" : (m.rating ?? 0) >= 4 ? "love" : m.rating !== null && m.rating <= 2 ? "dislike" : "seen", updatedAt: "" }));

export function mergeTasteEntries(library: TasteEntry[], account: TasteEntry[], local: TasteEntry[]) {
  const all = new Map([...library,...account].map(e => [movieKey(e.movie),e]));
  for (const entry of local) {
    const current = all.get(movieKey(entry.movie));
    // A later account edit (including one from another device) wins over a stale browser mirror.
    if (!current || !current.updatedAt || Date.parse(entry.updatedAt) >= Date.parse(current.updatedAt)) all.set(movieKey(entry.movie),entry);
  }
  return [...all.values()];
}

export function trackGuestOfflineWatchlist() {
  const sync = () => {
    const ghostEntries = getGhostItems().flatMap(item => {
      const movie = item?.status === "WATCHLIST" ? parseDiscoveryMovie(item) : null;
      return movie ? [{ movie, action: "save" as const, updatedAt: "" }] : [];
    });
    const watchlist = mergeTasteEntries(ghostEntries, [], getTasteSnapshot())
      .filter(entry => entry.action === "save").map(entry => entry.movie);
    writeOfflineCache(undefined, { watchlist });
  };
  const stopGhost = subscribeGhost(sync);
  const stopTaste = subscribeTaste(sync);
  sync();
  return () => { stopGhost(); stopTaste(); };
}

export function guestTasteImport(batch: TasteEntry[], library: DiscoveryMovie[], account: TasteEntry[]) {
  const titles = new Set(library.map(movieKey));
  const signals = new Set(account.map(entry => movieKey(entry.movie)));
  // A diary can accompany a historical Title without changing that Title's rating.
  return batch.filter(entry => !signals.has(movieKey(entry.movie)) && (!titles.has(movieKey(entry.movie)) || !!entry.watchLog && entry.watchLog.reaction !== "skip"));
}

export function confirmedGuestImports(batch: TasteEntry[], accepted: TasteEntry[]) {
  return batch.filter(entry => {
    if (!entry.watchLog) return true; // Preserve the existing account-wins policy for plain choices.
    const log = accepted.find(item => movieKey(item.movie) === movieKey(entry.movie))?.watchLog;
    return !!log && log.reaction === entry.watchLog.reaction && log.note === entry.watchLog.note && log.loggedAt === entry.watchLog.loggedAt && log.watchedAt === entry.watchLog.watchedAt;
  });
}
