import { movieKey, type DiscoveryMovie, type TasteEntry } from "./discovery-types";
import { parseDiscoveryMovie } from "./discovery-validation";
import { isDiscoveryDay } from "./discovery-day";
import { getTonightPlan, toLocalDateTime, writeTonightPlan, type TonightPlan } from "./tonight-plan";
import { matchesServices, type WatchAvailability, type WatchProvider } from "./watch-providers";

/** No provider feed publishes departure dates, so "leaving" is only ever a date the viewer entered. */
export interface LeavingDate { movie: DiscoveryMovie; lastDay: string }
export interface UrgentFilm { movie: DiscoveryMovie; lastDay?: string; daysLeft?: number; fresh: boolean }

export const LEAVING_WINDOW_DAYS = 14;
const KEY = "watchlog:leaving:v1";
const EVENT = "watchlog:leaving-changed";
const EMPTY: LeavingDate[] = [];
const cache = new Map<string, { raw: string | null; dates: LeavingDate[] }>();
const keyFor = (scope?: string) => scope ? `${KEY}:account:${scope}` : KEY;

export function getLeavingDates(scope?: string): LeavingDate[] {
  if (typeof window === "undefined") return EMPTY;
  try {
    const key = keyFor(scope);
    const raw = localStorage.getItem(key);
    const hit = cache.get(key);
    if (hit && hit.raw === raw) return hit.dates;
    const value: unknown = JSON.parse(raw ?? "[]");
    const dates = Array.isArray(value) ? value.flatMap(row => {
      const movie = parseDiscoveryMovie(row?.movie);
      return movie && isDiscoveryDay(row.lastDay) ? [{ movie, lastDay: row.lastDay as string }] : [];
    }) : EMPTY;
    cache.set(key, { raw, dates });
    return dates;
  } catch { return EMPTY; }
}

export const getLeavingServerSnapshot = () => EMPTY;
export function subscribeLeaving(callback: () => void, scope?: string) {
  const storage = (event: StorageEvent) => { if (event.key === keyFor(scope) || event.key === null) callback(); };
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", storage);
  return () => { window.removeEventListener(EVENT, callback); window.removeEventListener("storage", storage); };
}

export function setLeavingDate(movie: DiscoveryMovie, lastDay: string | null, today: string, scope?: string) {
  const others = getLeavingDates(scope).filter(row => movieKey(row.movie) !== movieKey(movie) && row.lastDay >= today);
  localStorage.setItem(keyFor(scope), JSON.stringify(lastDay ? [...others, { movie, lastDay }] : others));
  window.dispatchEvent(new Event(EVENT));
}

export const localDay = (now = new Date()) => toLocalDateTime(now).slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** Films leaving soonest come first, then this week's arrivals. Watched and hidden films never appear. */
export function urgentFilms(dates: LeavingDate[], fresh: DiscoveryMovie[], entries: TasteEntry[], today: string): UrgentFilm[] {
  const dismissed = new Set(entries.filter(entry => entry.action !== "save").map(entry => movieKey(entry.movie)));
  const arrivals = new Map(fresh.map(movie => [movieKey(movie), movie]));
  const leaving = dates.flatMap(({ movie, lastDay }) => {
    const daysLeft = daysBetween(today, lastDay);
    return daysLeft >= 0 && daysLeft <= LEAVING_WINDOW_DAYS
      ? [{ movie, lastDay, daysLeft, fresh: arrivals.has(movieKey(movie)) }] : [];
  }).sort((a, b) => a.daysLeft - b.daysLeft);
  const listed = new Set(leaving.map(film => movieKey(film.movie)));
  return [...leaving, ...[...arrivals.values()].filter(movie => !listed.has(movieKey(movie))).map(movie => ({ movie, fresh: true }))]
    .filter(film => film.movie.mediaType === "MOVIE" && !dismissed.has(movieKey(film.movie)));
}

/** "Only my services" keeps just the films with a confirmed stream there; unchecked availability never counts. */
export function onMyServices(films: UrgentFilm[], availability: Record<string, WatchAvailability>, services: number[], only: boolean, catalog?: WatchProvider[]) {
  if (!only || !services.length) return films;
  return films.filter(film => matchesServices(availability[movieKey(film.movie)], services, catalog));
}

export function leavingLabel(daysLeft: number) {
  return daysLeft === 0 ? "Last day today" : daysLeft === 1 ? "Leaves tomorrow" : `${daysLeft} days left`;
}

/** 19:30 local, or the next quarter hour at least 45 minutes away once the evening has started. */
export function tonightStart(now = new Date()) {
  const evening = new Date(now);
  evening.setHours(19, 30, 0, 0);
  const soonest = Math.ceil((now.getTime() + 45 * 60_000) / 900_000) * 900_000;
  return new Date(Math.max(evening.getTime(), soonest));
}

/** Re-prioritizing tonight's film keeps its time and calendar identity instead of duplicating the event. */
export function tonightPlanFor(movie: DiscoveryMovie, current: TonightPlan | null, now = new Date()): TonightPlan {
  const same = current?.movieKey === movieKey(movie) ? current : null;
  if (same && Date.parse(same.startsAt) > now.getTime() && localDay(new Date(same.startsAt)) === localDay(now)) return same;
  return { id: same?.id ?? crypto.randomUUID(), movieKey: movieKey(movie), startsAt: tonightStart(now).toISOString() };
}

export interface TonightChange { previous: TonightPlan | null; next: TonightPlan }

/** Puts the earlier plan back, unless the viewer has changed tonight's plan since. */
export function restoreTonightPlan({ previous, next }: TonightChange, scope?: string) {
  const current = getTonightPlan(scope);
  if (current?.id === next.id && current.movieKey === next.movieKey && current.startsAt === next.startsAt) writeTonightPlan(previous, scope);
}
