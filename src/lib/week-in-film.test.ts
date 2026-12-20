import { expect, it } from "vitest";
import { STARTER_CATALOG } from "./starter-catalog";
import type { TasteEntry, WatchReaction } from "./discovery-types";
import { weekInFilm, weekInvite } from "./week-in-film";

const log = (id: number, date: string, reaction: WatchReaction = "liked", genres = ["Drama"]): TasteEntry => ({
  movie: { ...STARTER_CATALOG[0], tmdbId: id, genres }, action: reaction === "skip" ? "pass" : reaction === "meh" ? "seen" : "love",
  updatedAt: date, watchLog: { reaction, loggedAt: date, note: "Private diary note" },
});

it("uses seven inclusive UTC dates across a year boundary, excluding skips, TV, future and undated ratings", () => {
  const entries = [log(1, "2026-12-28T00:00:00Z"), log(2, "2027-01-03T23:59:59Z"), log(3, "2026-12-27T23:59:59Z"), log(4, "2027-01-04T00:00:00Z"), log(5, "2027-01-03T12:00:00Z", "skip")];
  const tv = log(6, "2027-01-03T12:00:00Z"); tv.movie.mediaType = "TV";
  const undated = { ...log(7, "2027-01-03T12:00:00Z"), watchLog: undefined };
  expect(weekInFilm([...entries, tv, undated], "2027-01-03")).toMatchObject({ count: 2, range: "Dec 28 – Jan 3, 2027", archetype: "The Soul Searcher" });
});

it("prefers loved over liked over meh, then recency, and deduplicates genre evidence", () => {
  const entries = [log(1, "2026-12-16T00:00:00Z", "loved", ["Horror", "Horror"]), log(2, "2026-12-20T00:00:00Z", "liked", ["Drama"]), log(3, "2026-12-18T00:00:00Z", "loved", ["Drama"])];
  const week = weekInFilm(entries, "2026-12-20", ["2026-12-19", "2026-12-20", "2026-12-20", "2026-12-21"]);
  expect(week).toMatchObject({ count: 3, archetype: "The Soul Searcher", top: { tmdbId: 3 }, rhythm: "2-day discovery streak" });
  expect(weekInvite(week)).not.toContain("Private diary note");
  expect(weekInvite(week)).toContain("https://watchlog.mynk322.in/?film=3%3AMOVIE");
});

it("does not move old watches into this week after edits or a skip reversal", () => {
  const entry = log(1, "2026-12-20T00:00:00Z");
  entry.watchLog!.watchedAt = "2026-11-10T00:00:00Z";
  expect(weekInFilm([entry], "2026-12-20").count).toBe(0);
});

it("keeps milestones after a gap and invites an empty week without inventing an archetype or pick", () => {
  expect(weekInFilm([], "2026-12-20", ["2026-12-01", "2026-12-02"])).toMatchObject({ count: 0, top: null, archetype: "Your next chapter awaits", rhythm: "Best discovery streak: 2 days" });
  const week = weekInFilm([log(1, "2026-12-20T00:00:00Z", "meh", [])], "2026-12-20");
  expect(week).toMatchObject({ archetype: "The Story Collector", pickLabel: "Your latest watch" });
});

it("reports a gentle weekly watch streak independently of daily discovery visits", () => {
  const entries = [log(1, "2026-12-13T12:00:00Z"), log(2, "2026-12-20T12:00:00Z")];
  expect(weekInFilm(entries, "2026-12-21", ["2026-12-21"])).toMatchObject({
    rhythm: "1-day discovery streak", watchRhythm: "2-week watch streak",
    watchStreak: { thisWeek: false, thisWeekCount: 0, current: 2, best: 2, activeWeeks: 2 },
  });
  expect(weekInFilm(entries, "2026-12-28").watchRhythm).toBe("Best watch streak: 2 weeks");
  expect(weekInFilm([], "2026-12-21").watchRhythm).toBe("Start with 1 logged watch");
});
