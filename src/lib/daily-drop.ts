import { DAY_MS, isDiscoveryDay } from "./discovery-day";
import { movieKey, type DiscoveryMovie } from "./discovery-types";
import { parseDiscoveryMovie } from "./discovery-validation";
import { STARTER_CATALOG } from "./starter-catalog";

export interface DailyDrop { day: string; picks: DiscoveryMovie[]; days: string[] }
const KEY = "watchlog:daily-drop:v1";
const EVENT = "watchlog:daily-drop-changed";
const cache = new Map<string, { raw: string | null; value: DailyDrop | null }>();
const storageKey = (scope?: string) => scope ? `${KEY}:account:${scope}` : KEY;
const editorial = new Map(STARTER_CATALOG.map(movie => [movieKey(movie), movie]));

// The live discovery pool includes upcoming films and ratings with unknown vote
// counts. Require either an established editorial film or a verified, mature
// release with a meaningful rating sample. Keep the shipped taste ranking.
export function isDailyPickEligible(movie: DiscoveryMovie, day: string) {
  const rating = movie.dailyVoteAverage ?? movie.voteAverage;
  if (movie.mediaType !== "MOVIE" || !Number.isFinite(rating) || rating < 7 || movie.releaseYear === null) return false;
  const trusted = editorial.get(movieKey(movie));
  const year = Number(day.slice(0, 4));
  if (trusted && trusted.releaseYear !== null && trusted.releaseYear < year && trusted.voteAverage >= 7 && movie.releaseYear < year) return true;
  return isDiscoveryDay(movie.releaseDate) && Number(movie.releaseDate.slice(0, 4)) === movie.releaseYear &&
    Date.parse(day) - Date.parse(movie.releaseDate) >= 90 * DAY_MS &&
    Number.isSafeInteger(movie.voteCount) && (movie.voteCount ?? 0) >= 500;
}

export function parseDailyDrop(raw: string | null): DailyDrop | null {
  try {
    const data = raw ? JSON.parse(raw) : null;
    if (!data || !isDiscoveryDay(data.day) || !Array.isArray(data.picks) || !Array.isArray(data.days)) return null;
    const picks = data.picks.map(parseDiscoveryMovie).filter((m: DiscoveryMovie | null): m is DiscoveryMovie => m !== null);
    return { day: data.day, picks: [...new Map<string, DiscoveryMovie>(picks.map((m: DiscoveryMovie) => [movieKey(m), m])).values()].slice(0, 3),
      days: [...new Set<string>(data.days.filter(isDiscoveryDay))].sort() };
  } catch { return null; }
}

export function getDailyDrop(scope?: string): DailyDrop | null {
  try {
    const key = storageKey(scope);
    const raw = localStorage.getItem(key);
    const previous = cache.get(key);
    if (previous?.raw === raw) return previous.value;
    const value = parseDailyDrop(raw);
    cache.set(key, { raw, value });
    return value;
  } catch { return null; }
}

export const getDailyDropServer = () => null;
export function subscribeDailyDrop(callback: () => void, scope?: string) {
  const storage = (event: StorageEvent) => { if (event.key === storageKey(scope) || event.key === null) callback(); };
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", storage);
  return () => { window.removeEventListener(EVENT, callback); window.removeEventListener("storage", storage); };
}

export function createDailyDrop(previous: DailyDrop | null, day: string, ranked: DiscoveryMovie[], catalog: DiscoveryMovie[] = ranked): DailyDrop {
  // App Router can remount with yesterday's cached server props before the
  // clock request completes. An older render must never erase a newer drop.
  const sameEdition = previous && previous.day >= day;
  const editionDay = sameEdition ? previous.day : day;
  // Old snapshots lack release/vote evidence. Enrich from the full catalog,
  // including picks saved since the edition froze (and now absent from ranking).
  const evidence = new Map(catalog.map(movie => [movieKey(movie), movie]));
  const retained = sameEdition ? previous.picks
    .map(movie => isDailyPickEligible(movie, editionDay) ? movie : evidence.get(movieKey(movie)) ?? movie)
    .filter(movie => isDailyPickEligible(movie, editionDay)) : [];
  if (sameEdition && retained.length === previous.picks.length && retained.every((movie, index) => movie === previous.picks[index])) return previous;
  // A little novelty without touching the shipped ranking: take the best unseen
  // candidates, preferring films outside the last drop. Backfill for small pools.
  const last = new Set(previous?.picks.map(movieKey));
  const eligible = ranked.filter(movie => isDailyPickEligible(movie, editionDay));
  // Repair old unsafe snapshots, but keep their eligible picks and visit history.
  const candidates = [...retained, ...eligible.filter(m => !last.has(movieKey(m))), ...eligible];
  const picks = [...new Map(candidates.map(m => [movieKey(m), m])).values()].slice(0, 3);
  return { day: editionDay, picks, days: [...new Set([...(previous?.days ?? []), editionDay])].sort() };
}

export function ensureDailyDrop(day: string, ranked: DiscoveryMovie[], scope?: string, catalog: DiscoveryMovie[] = ranked) {
  const previous = getDailyDrop(scope);
  const next = createDailyDrop(previous, day, ranked, catalog);
  if (next !== previous) {
    localStorage.setItem(storageKey(scope), JSON.stringify(next));
    window.dispatchEvent(new Event(EVENT));
  }
  return next;
}

export function dropStreak(days: string[], day: string) {
  const sorted = [...new Set(days.filter(d => isDiscoveryDay(d) && d <= day))].sort();
  let best = 0;
  let run = 0;
  let previous = 0;
  for (const date of sorted) {
    const current = Date.parse(date);
    run = current - previous === DAY_MS ? run + 1 : 1;
    best = Math.max(best, run);
    previous = current;
  }
  return { total: sorted.length, best, current: sorted.at(-1) === day ? run : 0 };
}

export function tasteMilestone(loves: number) {
  const steps = [{ at: 1, label: "First spark" }, { at: 5, label: "Finding your rhythm" }, { at: 10, label: "Distinctly you" }, { at: 25, label: "A world of taste" }];
  const earned = steps.filter(step => loves >= step.at).at(-1);
  return { earned, next: steps.find(step => loves < step.at), steps };
}
