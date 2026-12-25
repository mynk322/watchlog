import { homeWatchOffers } from "./blend-watchability";
import { movieKey, type DiscoveryMovie } from "./discovery-types";
import { loadProviderItems } from "./provider-lookup";
import type { WatchCountry } from "./watch-providers";

export interface TonightPlan { id: string; movieKey: string; startsAt: string }
export type DurationFilter = "any" | "90" | "120" | "long";
const KEY = "watchlog:tonight:v1";
const EVENT = "watchlog:tonight-changed";
const cached = new Map<string, { raw: string | null; plan: TonightPlan | null }>();
const keyFor = (scope?: string) => scope ? `${KEY}:account:${scope}` : KEY;

export function getTonightPlan(scope?: string): TonightPlan | null {
  if (typeof window === "undefined") return null;
  try {
    const key = keyFor(scope);
    const raw = localStorage.getItem(key);
    const hit = cached.get(key);
    if (hit && hit.raw === raw) return hit.plan;
    const value = JSON.parse(raw ?? "null");
    const plan = value && typeof value.id === "string" && /^[\w-]{1,80}$/.test(value.id)
      && typeof value.movieKey === "string" && /^\d+:(MOVIE|TV)$/.test(value.movieKey)
      && typeof value.startsAt === "string" && /^\d{4}-/.test(value.startsAt)
      && Number.isFinite(Date.parse(value.startsAt))
      ? { id: value.id, movieKey: value.movieKey, startsAt: value.startsAt } : null;
    cached.set(key, { raw, plan });
    return plan;
  } catch { return null; }
}

export const getTonightServerSnapshot = () => null;
export function subscribeTonight(callback: () => void, scope?: string) {
  const storage = (event: StorageEvent) => { if (event.key === keyFor(scope) || event.key === null) callback(); };
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", storage);
  return () => { window.removeEventListener(EVENT, callback); window.removeEventListener("storage", storage); };
}
export function writeTonightPlan(plan: TonightPlan | null, scope?: string) {
  localStorage.setItem(keyFor(scope), JSON.stringify(plan));
  window.dispatchEvent(new Event(EVENT));
}

// This chooses only from the user's watchlist; it does not change recommendation ranking.
export function refreshPlanningMovie(movie: DiscoveryMovie, catalog: DiscoveryMovie[]) {
  const current = catalog.find(candidate => movieKey(candidate) === movieKey(movie));
  return current ? { ...movie, ...current,
    runtime: current.runtime && current.runtime > 0 ? current.runtime : movie.runtime,
    genres: current.genres.length ? current.genres : movie.genres,
    posterUrl: current.posterUrl ?? movie.posterUrl,
    backdropUrl: current.backdropUrl ?? movie.backdropUrl,
  } : movie;
}

export function watchlistMovieWithKnownRuntime(movie: DiscoveryMovie, catalog: DiscoveryMovie[]) {
  if (movie.mediaType !== "MOVIE" || (movie.runtime ?? 0) > 0) return movie;
  const known = catalog.find(candidate => movieKey(candidate) === movieKey(movie))?.runtime;
  return known && known > 0 ? { ...movie, runtime: known } : movie;
}

export async function filmForWatchlist(movie: DiscoveryMovie, catalog: DiscoveryMovie[]) {
  movie = watchlistMovieWithKnownRuntime(movie, catalog);
  if (movie.mediaType !== "MOVIE" || (movie.runtime ?? 0) > 0) return movie;
  try {
    const response = await fetch(`/api/discovery/runtime?id=${movie.tmdbId}`, { signal: AbortSignal.timeout(4000) });
    if (response.ok) {
      const { runtime } = await response.json();
      if (Number.isSafeInteger(runtime) && runtime > 0 && runtime < 1500) return { ...movie, runtime };
    }
  } catch { /* A metadata outage must not prevent saving. */ }
  return movie;
}

export function tonightCandidates(movies: DiscoveryMovie[], genre: string, duration: DurationFilter) {
  const films = movies.filter(movie => movie.mediaType === "MOVIE" && (!genre || movie.genres.includes(genre)));
  if (duration === "any") return films;
  const matches = films.filter(({ runtime }) => runtime && runtime > 0 && (duration === "long" ? runtime > 120 : runtime <= Number(duration)));
  return matches.length ? matches : films.filter(({ runtime }) => !runtime || runtime <= 0);
}

export async function loadTonightPollFilms(movies: DiscoveryMovie[], country: WatchCountry) {
  const shortlist = [...new Map(movies.map(movie => [movie.tmdbId, movie])).values()].slice(0, 200);
  const confirmed: number[] = [];
  for (let index = 0; index < shortlist.length && confirmed.length < 5; index += 20) {
    const batch = shortlist.slice(index, index + 20);
    const offers = await loadProviderItems(country, batch.map(movieKey));
    if (!Object.keys(offers).length) break;
    for (const movie of batch) {
      if (homeWatchOffers(offers[movieKey(movie)]).length) confirmed.push(movie.tmdbId);
      if (confirmed.length === 5) break;
    }
  }
  return confirmed;
}

export function chooseTonight(movies: DiscoveryMovie[], currentKey?: string, random = Math.random) {
  const alternatives = movies.filter(movie => movieKey(movie) !== currentKey);
  const pool = alternatives.length ? alternatives : movies;
  return pool.length ? pool[Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)))] : null;
}
export function toLocalDateTime(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
export function nextMovieNight(now = new Date()) {
  const next = new Date(now);
  next.setHours(19, 30, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return toLocalDateTime(next);
}

const calendarText = (value: string) => value.replace(/\\/g, "\\\\").replace(/\r?\n|\r/g, "\\n").replace(/;/g, "\\;").replace(/,/g, "\\,");
const calendarDate = (date: Date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
function foldCalendarLine(line: string) {
  const encoder = new TextEncoder();
  let chunk = "", bytes = 0;
  const lines: string[] = [];
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) { lines.push(chunk); chunk = " "; bytes = 1; }
    chunk += char; bytes += size;
  }
  return [...lines, chunk].join("\r\n");
}
export function movieNightCalendar(plan: TonightPlan, movie: DiscoveryMovie, appUrl: string, now = new Date(), country: WatchCountry = "IN") {
  const start = new Date(plan.startsAt);
  const minutes = movie.runtime && movie.runtime > 0 ? Math.min(movie.runtime, 1440) : 120;
  const end = new Date(start.getTime() + minutes * 60_000);
  const description = `Your Watchlog movie night.\nOpen your saved pick: ${appUrl}\nWhere to watch: https://www.themoviedb.org/movie/${movie.tmdbId}/watch?locale=${country}${movie.runtime ? "" : "\nEnd time is estimated at two hours."}`;
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Watchlog//Movie Night//EN", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:${plan.id}@watchlog`, `DTSTAMP:${calendarDate(now)}`, `DTSTART:${calendarDate(start)}`, `DTEND:${calendarDate(end)}`,
    `SUMMARY:${calendarText(`Movie night: ${movie.title}`)}`, `DESCRIPTION:${calendarText(description)}`,
    `URL:${appUrl}`, "BEGIN:VALARM", "TRIGGER:-PT30M", "ACTION:DISPLAY", `DESCRIPTION:${calendarText(`Movie night: ${movie.title}`)}`,
    "END:VALARM", "END:VEVENT", "END:VCALENDAR", ""].map(foldCalendarLine).join("\r\n");
}

export function downloadMovieNight(plan: TonightPlan, movie: DiscoveryMovie, country: WatchCountry) {
  const url = URL.createObjectURL(new Blob([movieNightCalendar(plan, movie, `${window.location.origin}/`, new Date(), country)], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url; link.download = `watchlog-${movie.title.replace(/[^a-z0-9]+/gi, "-").slice(0, 60)}.ics`;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
