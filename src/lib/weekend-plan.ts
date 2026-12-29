import { movieKey, type DiscoveryMovie } from "./discovery-types";
import { calendarDate, calendarText, foldCalendarLine } from "./movie-night-calendar";
import { movieShareUrl } from "./share-links";
import { collapseProviderVariants, providerMatchesServices, streamingProviders, type WatchAvailability, type WatchCountry, type WatchProvider } from "./watch-providers";

export const WEEKEND_SLOTS = ["fri", "sat", "sun"] as const;
export type WeekendSlot = typeof WEEKEND_SLOTS[number];
export type WeekendPlan = Partial<Record<WeekendSlot, string>>;
type WeekendFilms = Partial<Record<WeekendSlot, DiscoveryMovie>>;

const EVENT = "watchlog:weekend-changed";
const EMPTY: WeekendPlan = {};
const cache = new Map<string, { raw: string; plan: WeekendPlan }>();
const keyFor = (scope?: string) => `watchlog:weekend:v1:${scope ? `account:${scope}` : "guest"}`;

export const getWeekendServerSnapshot = () => EMPTY;

export function getWeekendPlan(scope?: string): WeekendPlan {
  if (typeof window === "undefined") return EMPTY;
  try {
    const key = keyFor(scope);
    const raw = localStorage.getItem(key);
    if (!raw) return EMPTY;
    const hit = cache.get(key);
    if (hit?.raw === raw) return hit.plan;
    const value = JSON.parse(raw);
    const plan: WeekendPlan = {};
    for (const slot of WEEKEND_SLOTS) {
      const saved = value?.[slot];
      if (typeof saved === "string" && /^[1-9]\d{0,9}:MOVIE$/.test(saved)) plan[slot] = saved;
    }
    cache.set(key, { raw, plan });
    return plan;
  } catch { return EMPTY; }
}

export function subscribeWeekend(callback: () => void, scope?: string) {
  const key = keyFor(scope);
  const change = (event: Event) => { if ((event as CustomEvent<string>).detail === key) callback(); };
  const storage = (event: StorageEvent) => { if (event.key === key || event.key === null) callback(); };
  window.addEventListener(EVENT, change);
  window.addEventListener("storage", storage);
  return () => { window.removeEventListener(EVENT, change); window.removeEventListener("storage", storage); };
}

export function writeWeekendPlan(plan: WeekendPlan, scope?: string) {
  const key = keyFor(scope);
  localStorage.setItem(key, JSON.stringify(plan));
  window.dispatchEvent(new CustomEvent(EVENT, { detail: key }));
}

export function setWeekendSlot(plan: WeekendPlan, slot: WeekendSlot, pick?: string): WeekendPlan {
  const next = { ...plan };
  if (!pick) {
    delete next[slot];
    return next;
  }
  const previousSlot = WEEKEND_SLOTS.find(day => day !== slot && plan[day] === pick);
  if (previousSlot) {
    if (plan[slot]) next[previousSlot] = plan[slot];
    else delete next[previousSlot];
  }
  next[slot] = pick;
  return next;
}

export function upcomingFriday(now = new Date()) {
  const friday = new Date(now);
  friday.setHours(19, 30, 0, 0);
  friday.setDate(friday.getDate() + (5 - friday.getDay() + 7) % 7);
  if (friday <= now) friday.setDate(friday.getDate() + 7);
  return friday;
}

export function weekendSlotDate(friday: Date, slot: WeekendSlot) {
  const date = new Date(friday);
  date.setDate(date.getDate() + WEEKEND_SLOTS.indexOf(slot));
  return date;
}

export function weekendRadar(movies: DiscoveryMovie[], availability: Record<string, WatchAvailability>, selected: number[], services: WatchProvider[]) {
  return movies.flatMap(movie => {
    if (movie.mediaType !== "MOVIE") return [];
    const providers = collapseProviderVariants(streamingProviders(availability[movieKey(movie)])
      .filter(provider => providerMatchesServices(provider, selected, services)));
    return providers.length ? [{ movie, providers }] : [];
  });
}

export function weekendPackCalendar(films: WeekendFilms, friday: Date, appUrl: string, country: WatchCountry, now = new Date()) {
  const events = WEEKEND_SLOTS.flatMap(slot => {
    const movie = films[slot];
    if (!movie) return [];
    const start = weekendSlotDate(friday, slot);
    const runtime = movie.runtime ?? 0;
    const knownRuntime = Number.isFinite(runtime) && runtime > 0;
    const end = new Date(start.getTime() + (knownRuntime ? Math.min(runtime, 1440) : 120) * 60_000);
    const url = movieShareUrl(movie, appUrl);
    const whereToWatch = `https://www.themoviedb.org/movie/${movie.tmdbId}/watch?locale=${country}`;
    const summary = calendarText(`Movie night: ${movie.title}`);
    const description = calendarText(`Your Watchlog weekend pick.\nOpen your saved film: ${url}\nWhere to watch: ${whereToWatch}${knownRuntime ? "" : "\nEnd time is estimated at two hours."}`);
    return ["BEGIN:VEVENT", `UID:weekend-${calendarDate(start)}-${movie.tmdbId}@watchlog`, `DTSTAMP:${calendarDate(now)}`,
      `DTSTART:${calendarDate(start)}`, `DTEND:${calendarDate(end)}`, `SUMMARY:${summary}`, `DESCRIPTION:${description}`,
      `URL:${url}`, "BEGIN:VALARM", "TRIGGER:-PT30M", "ACTION:DISPLAY", `DESCRIPTION:${summary}`, "END:VALARM", "END:VEVENT"];
  });
  if (!events.length) return null;
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Watchlog//Weekend Film Plan//EN", "CALSCALE:GREGORIAN",
    ...events, "END:VCALENDAR", ""].map(foldCalendarLine).join("\r\n");
}
