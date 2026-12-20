import type { TasteAction, TasteEntry, WatchLog, WatchReaction } from "./discovery-types";
import { DAY_MS, isDiscoveryDay } from "./discovery-day";

export const WATCH_REACTIONS: { value: WatchReaction; label: string; action: TasteAction }[] = [
  { value: "loved", label: "Loved", action: "love" },
  { value: "liked", label: "Liked", action: "love" },
  { value: "meh", label: "Meh", action: "seen" },
  { value: "skip", label: "Skip", action: "pass" },
];
export const watchAction = (reaction: WatchReaction): TasteAction => WATCH_REACTIONS.find(item => item.value === reaction)!.action;
export const cleanWatchNote = (note: string) => note.replace(/[\r\n\t]+/g, " ").trim().slice(0, 180);

export function parseWatchLog(value: unknown): WatchLog | null {
  if (!value || typeof value !== "object") return null;
  const log = value as Record<string, unknown>;
  if (!WATCH_REACTIONS.some(item => item.value === log.reaction) || typeof log.note !== "string" || log.note.length > 180 || typeof log.loggedAt !== "string" || !Number.isFinite(Date.parse(log.loggedAt))) return null;
  if (log.watchedAt !== undefined && (typeof log.watchedAt !== "string" || !Number.isFinite(Date.parse(log.watchedAt)))) return null;
  return { reaction: log.reaction as WatchReaction, note: cleanWatchNote(log.note), loggedAt: new Date(log.loggedAt).toISOString(),
    ...(typeof log.watchedAt === "string" ? { watchedAt: new Date(log.watchedAt).toISOString() } : {}) };
}

// A diary is a view of existing taste entries, never a second store.
export function diaryEntries(entries: TasteEntry[]) {
  return entries.filter((entry): entry is TasteEntry & { watchLog: WatchLog } => !!parseWatchLog(entry.watchLog))
    .sort((a, b) => Date.parse(b.watchLog.loggedAt) - Date.parse(a.watchLog.loggedAt));
}

const WEEK_MS = 7 * DAY_MS;
function utcWeekStart(timestamp: number) {
  const daysSinceMonday = (new Date(timestamp).getUTCDay() + 6) % 7;
  return (Math.floor(timestamp / DAY_MS) - daysSinceMonday) * DAY_MS;
}

export function weeklyWatchStreak(entries: TasteEntry[], day: string) {
  if (!isDiscoveryDay(day)) throw new Error("A valid watch streak day is required.");
  const end = Date.parse(day) + DAY_MS;
  const thisWeekStart = utcWeekStart(end - DAY_MS);
  const counts = new Map<number, number>();
  for (const { movie, watchLog } of diaryEntries(entries)) {
    if (movie.mediaType !== "MOVIE") continue;
    const timestamp = Date.parse(watchLog.watchedAt ?? watchLog.loggedAt);
    if (watchLog.reaction === "skip" || timestamp >= end) continue;
    const week = utcWeekStart(timestamp);
    counts.set(week, (counts.get(week) ?? 0) + 1);
  }
  const thisWeekCount = counts.get(thisWeekStart) ?? 0;
  const thisWeek = thisWeekCount > 0;
  const endingWeek = thisWeek ? thisWeekStart : thisWeekStart - WEEK_MS;
  let current = 0, best = 0, run = 0;
  let previous: number | undefined;
  for (const week of [...counts.keys()].sort((a, b) => a - b)) {
    run = previous === week - WEEK_MS ? run + 1 : 1;
    best = Math.max(best, run);
    if (week === endingWeek) current = run;
    previous = week;
  }
  return { thisWeekCount, thisWeek, activeWeeks: counts.size, best, current };
}

export function monthlyTaste(entries: TasteEntry[], now = new Date()) {
  const diary = diaryEntries(entries).filter(entry => entry.watchLog.reaction !== "skip");
  const month = (date: Date) => `${date.getFullYear()}-${date.getMonth()}`;
  const previousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const current = diary.filter(entry => month(new Date(entry.watchLog.loggedAt)) === month(now));
  const previous = diary.filter(entry => month(new Date(entry.watchLog.loggedAt)) === month(previousMonth));
  const counts = (items: typeof diary) => {
    const result = new Map<string, number>();
    for (const { movie } of items) for (const genre of new Set(movie.genres)) result.set(genre, (result.get(genre) ?? 0) + 1);
    return result;
  };
  const before = counts(previous);
  const genres = [...counts(current)].map(([name, count]) => ({ name, count,
    change: previous.length ? Math.round(100 * (count / current.length - (before.get(name) ?? 0) / previous.length)) : null,
  })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return { total: diary.length, current: current.length, previous: previous.length, genres };
}
