import { DAY_MS, isDiscoveryDay } from "./discovery-day";
import { dropStreak } from "./daily-drop";
import { movieKey, type TasteEntry } from "./discovery-types";
import { diaryEntries, weeklyWatchStreak } from "./watch-log";
import { movieShareUrl, WATCHLOG_SHARE_URL } from "./share-links";

export const ARCHETYPES: Record<string, string> = {
  Action: "The Adrenaline Seeker", Adventure: "The Wayfarer", Animation: "The Dream Weaver",
  Comedy: "The Bright Side", Crime: "The Case Cracker", Documentary: "The Truth Seeker",
  Drama: "The Soul Searcher", Family: "The Memory Maker", Fantasy: "The World Wanderer",
  History: "The Time Traveller", Horror: "The Midnight Maven", Music: "The Rhythm Chaser",
  Mystery: "The Clue Collector", Romance: "The Romantic", "Science Fiction": "The Cosmic Explorer",
  Thriller: "The Edge Seeker", War: "The History Witness", Western: "The Frontier Spirit",
};

/** A rolling seven UTC-day view of the diary, not another store or a ranking signal. */
export function weekInFilm(entries: TasteEntry[], day: string, visitDays: string[] = []) {
  if (!isDiscoveryDay(day)) throw new Error("A valid recap day is required.");
  const end = Date.parse(day) + DAY_MS;
  const start = end - 7 * DAY_MS;
  const films = [...new Map(diaryEntries(entries).filter(entry => {
    const date = Date.parse(entry.watchLog.watchedAt ?? entry.watchLog.loggedAt);
    return entry.movie.mediaType === "MOVIE" && entry.watchLog.reaction !== "skip" && date >= start && date < end;
  }).map(entry => [movieKey(entry.movie), entry])).values()];
  const counts = new Map<string, number>();
  for (const { movie } of films) for (const genre of new Set(movie.genres)) counts.set(genre, (counts.get(genre) ?? 0) + 1);
  const genres = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
  const topGenre = genres[0];
  const reactions = { loved: 3, liked: 2, meh: 1, skip: 0 };
  const top = [...films].sort((a, b) => reactions[b.watchLog.reaction] - reactions[a.watchLog.reaction] ||
    Date.parse(b.watchLog.watchedAt ?? b.watchLog.loggedAt) - Date.parse(a.watchLog.watchedAt ?? a.watchLog.loggedAt) || movieKey(a.movie).localeCompare(movieKey(b.movie)))[0];
  const format = (date: number) => new Date(date).toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });
  const streak = dropStreak(visitDays, day);
  const watchStreak = weeklyWatchStreak(entries, day);
  return {
    count: films.length, genres, top: top?.movie ?? null,
    pickLabel: top?.watchLog.reaction === "loved" || top?.watchLog.reaction === "liked" ? "Your top pick" : "Your latest watch",
    range: `${format(start)} – ${format(end - DAY_MS)}, ${new Date(end - DAY_MS).getUTCFullYear()}`,
    archetype: films.length ? ARCHETYPES[topGenre] ?? "The Story Collector" : "Your next chapter awaits",
    reason: films.length ? topGenre ? `${topGenre} led your week. A little snapshot, not a label for life.` : "Good stories have a way of finding you." : "One good film is all it takes to start a week worth remembering.",
    streak,
    rhythm: streak.current > 0 ? `${streak.current}-day discovery streak` : streak.best > 0 ? `Best discovery streak: ${streak.best} ${streak.best === 1 ? "day" : "days"}` : "A rhythm of your own",
    watchStreak,
    watchRhythm: watchStreak.current > 0 ? `${watchStreak.current}-week watch streak`
      : watchStreak.best > 0 ? `Best watch streak: ${watchStreak.best} ${watchStreak.best === 1 ? "week" : "weeks"}`
      : "Start with 1 logged film",
  };
}

export type WeekInFilm = ReturnType<typeof weekInFilm>;
export function weekInvite(week: WeekInFilm) {
  return `My week in film · ${week.range}\n${week.archetype} · ${week.count} ${week.count === 1 ? "film" : "films"} logged\n${week.rhythm}${week.top ? `\n${week.pickLabel.replace("Your", "My")}: ${week.top.title}` : ""}\nFind your next favourite and start your own week on Watchlog. No signup.\n${week.top ? movieShareUrl(week.top) : WATCHLOG_SHARE_URL}`;
}
