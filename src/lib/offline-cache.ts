import { movieKey, type DiscoveryMovie } from "./discovery-types";
import { parseDiscoveryMovie } from "./discovery-validation";

const PREFIX = "watchlog:offline:v1:";
const ACTIVE = `${PREFIX}active`;
const WATCHLIST_LIMIT = 100;
const PICKS_LIMIT = 9;
const MAX_JSON_LENGTH = 500_000;
const deviceScope = (userId?: string) => userId ? `account:${encodeURIComponent(userId)}` : "guest";
const storageKey = (userId?: string) => PREFIX + deviceScope(userId);

interface OfflineSnapshot {
  watchlist: DiscoveryMovie[];
  picks: DiscoveryMovie[];
}

function movies(input: unknown, limit: number): DiscoveryMovie[] {
  const result = new Map<string, DiscoveryMovie>();
  if (Array.isArray(input)) {
    for (const candidate of input.slice(0, limit)) {
      const movie = parseDiscoveryMovie(candidate);
      if (movie && !result.has(movieKey(movie))) {
        result.set(movieKey(movie), { ...movie, overview: movie.overview.slice(0, 500) });
      }
    }
  }
  return [...result.values()];
}

export function setActiveOfflineScope(userId?: string) {
  try { localStorage.setItem(ACTIVE, deviceScope(userId)); } catch { /* Storage is optional. */ }
}

export function readOfflineCache(userId?: string): OfflineSnapshot | null {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw || raw.length > MAX_JSON_LENGTH) return null;
    const data = JSON.parse(raw);
    if (!Array.isArray(data?.watchlist) || !Array.isArray(data?.picks)) return null;
    return { watchlist: movies(data.watchlist, WATCHLIST_LIMIT), picks: movies(data.picks, PICKS_LIMIT) };
  } catch { return null; }
}

export function writeOfflineCache(userId: string | undefined, update: Partial<OfflineSnapshot>) {
  try {
    const previous = readOfflineCache(userId);
    const snapshot = {
      watchlist: update.watchlist ? movies(update.watchlist, WATCHLIST_LIMIT) : previous?.watchlist ?? [],
      picks: update.picks ? movies(update.picks, PICKS_LIMIT) : previous?.picks ?? [],
    };
    const key = storageKey(userId);
    const value = JSON.stringify(snapshot);
    if (value.length <= MAX_JSON_LENGTH && localStorage.getItem(key) !== value) localStorage.setItem(key, value);
  } catch { /* Never let an optional snapshot block the main app. */ }
}

type MovieIdentity = Pick<DiscoveryMovie, "tmdbId" | "mediaType">;

export function updateOfflineWatchlist(userId: string, saved: DiscoveryMovie[], removed: MovieIdentity[]) {
  if (!saved.length && !removed.length) return;
  const changed = new Set([...saved, ...removed].map(movieKey));
  const previous = readOfflineCache(userId)?.watchlist ?? [];
  writeOfflineCache(userId, { watchlist: [...saved, ...previous.filter(movie => !changed.has(movieKey(movie)))] });
}

export function mirrorOfflineTitle(userId: string | null | undefined, title: unknown, saved: boolean) {
  if (!userId) return;
  const movie = parseDiscoveryMovie(title);
  if (movie) updateOfflineWatchlist(userId, saved ? [movie] : [], saved ? [] : [movie]);
}
