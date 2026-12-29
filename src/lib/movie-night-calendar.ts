import type { DiscoveryMovie } from "./discovery-types";

export type MovieNightPreset = "tonight" | "friday" | "weekend";

export function resolveMovieNightSlot(preset: MovieNightPreset, now = new Date()): Date {
  const slot = new Date(now);
  slot.setHours(20, 0, 0, 0);
  if (preset === "tonight") {
    if (slot <= now) slot.setDate(slot.getDate() + 1);
  } else {
    const weekday = preset === "friday" ? 5 : 6;
    const days = (weekday - now.getDay() + 7) % 7;
    slot.setDate(slot.getDate() + (days === 0 && slot <= now ? 7 : days));
  }
  return slot;
}

export const calendarText = (value: string) => value.replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/;/g, "\\;").replace(/,/g, "\\,");
export const calendarDate = (date: Date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");

export function foldCalendarLine(line: string) {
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

interface MovieNightEvent {
  movie: Pick<DiscoveryMovie, "title"> & Partial<Pick<DiscoveryMovie, "runtime" | "tmdbId" | "mediaType">>;
  startsAt: Date;
  appUrl: string;
  watchUrl?: string;
  now?: Date;
  uid?: string;
}

export function buildMovieNightIcs({ movie, startsAt, appUrl, watchUrl, now = new Date(), uid }: MovieNightEvent) {
  const runtime = movie.runtime;
  const knownRuntime = typeof runtime === "number" && Number.isSafeInteger(runtime) && runtime > 0;
  const minutes = knownRuntime ? Math.min(runtime, 1440) : 120;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  const duration = [hours ? `${hours}h` : "", remainder ? `${remainder}m` : ""].filter(Boolean).join(" ");
  const summary = calendarText(`Movie night: ${movie.title}`);
  const description = calendarText(`Runtime: ${duration}${knownRuntime ? "" : " (estimated)"}${watchUrl ? `\nWhere to watch: ${watchUrl}` : ""}`);
  const url = new URL(appUrl);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Invalid Watchlog link");
  const start = calendarDate(startsAt);
  const end = calendarDate(new Date(startsAt.getTime() + minutes * 60_000));
  const identity = calendarText(uid ?? `${movie.mediaType}-${movie.tmdbId}-${start}@watchlog.mynk322.in`);
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Watchlog//Movie Night//EN", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
    `UID:${identity}`, `DTSTAMP:${calendarDate(now)}`, `DTSTART:${start}`, `DTEND:${end}`,
    `SUMMARY:${summary}`, `DESCRIPTION:${description}`, `URL:${url.href}`, "BEGIN:VALARM", "TRIGGER:-PT30M", "ACTION:DISPLAY",
    `DESCRIPTION:${summary}`, "END:VALARM", "END:VEVENT", "END:VCALENDAR", ""].map(foldCalendarLine).join("\r\n");
}

export function movieNightFilename(title: string) {
  const slug = title.normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
  return `watchlog-${Array.from(slug).slice(0, 55).join("").replace(/-+$/, "") || "movie-night"}.ics`;
}
