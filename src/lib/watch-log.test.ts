import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { STARTER_CATALOG } from "./starter-catalog";
import { confirmedGuestImports, getTasteSnapshot, guestTasteImport, recordTaste, recordWatchLog, restoreTaste } from "./discovery-store";
import { diaryEntries, monthlyTaste, parseWatchLog, weeklyWatchStreak } from "./watch-log";
import { parseTasteEntry } from "./discovery-validation";
import { rankDiscovery } from "./discovery-ranking";
import type { TasteEntry } from "./discovery-types";
import { movieNightCalendar } from "./tonight-plan";

const movie = STARTER_CATALOG[0];
beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) });
  vi.stubGlobal("window", new EventTarget());
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it("keeps a saved runtime when logging a frozen daily pick, including account-only metadata", () => {
  const frozen = { ...movie, runtime: null };
  const { entry: saved } = recordTaste({ ...movie, runtime: 91 }, "save");
  recordWatchLog(frozen, "skip");
  const logged = getTasteSnapshot()[0];
  const plan = { id: "night", movieKey: `${movie.tmdbId}:MOVIE`, startsAt: "2026-12-20T19:30:00Z" };
  expect(movieNightCalendar(plan, logged.movie, "https://watchlog.example")).toContain("DTEND:20261220T210100Z");
  expect(recordWatchLog(frozen, "liked", "", "alice", saved).entry.movie.runtime).toBe(91);
  expect(recordWatchLog({ ...movie, runtime: 94 }, "meh").entry.movie.runtime).toBe(94);
});

it("logs over a watchlist entry in the same guest store and updates picks immediately", () => {
  recordTaste(movie, "save");
  recordWatchLog(movie, "liked", "A good night.\nWould watch again.");
  const entries = getTasteSnapshot();
  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({ action: "love", watchLog: { reaction: "liked", note: "A good night. Would watch again." } });
  expect(diaryEntries(entries)).toHaveLength(1);
  expect(rankDiscovery(STARTER_CATALOG, entries)).not.toContainEqual(movie);
  expect(getTasteSnapshot("alice")).toHaveLength(0);
});

it("keeps a single log date when editing and can undo to the watchlist", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-30T12:00:00Z"));
  recordTaste(movie, "save");
  const { previous } = recordWatchLog(movie, "loved", "First note");
  vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
  recordWatchLog(movie, "meh", "On reflection…");
  expect(getTasteSnapshot()[0]).toMatchObject({ action: "seen", watchLog: { loggedAt: "2026-11-30T12:00:00.000Z", note: "On reflection…" } });
  restoreTaste(movie, previous);
  expect(getTasteSnapshot()[0].action).toBe("save");
  expect(diaryEntries(getTasteSnapshot())).toHaveLength(0);
});

it("does not count skips or undated historical ratings as watched this month", () => {
  const entry = (id: number, reaction: "loved" | "skip", loggedAt: string, genres: string[]): TasteEntry => ({ movie: { ...movie, tmdbId: id, genres }, action: reaction === "skip" ? "pass" : "love", updatedAt: loggedAt, watchLog: { reaction, loggedAt, note: "" } });
  const entries: TasteEntry[] = [
    entry(1, "loved", "2026-12-04T12:00:00Z", ["Drama", "Drama"]),
    entry(2, "loved", "2026-12-05T12:00:00Z", ["Comedy"]),
    entry(3, "loved", "2026-11-04T12:00:00Z", ["Drama"]),
    entry(4, "skip", "2026-12-06T12:00:00Z", ["Horror"]),
    { movie, action: "love", updatedAt: "2026-12-07T12:00:00Z" },
  ];
  const summary = monthlyTaste(entries, new Date("2026-12-16T12:00:00Z"));
  expect(summary).toMatchObject({ total: 3, current: 2, previous: 1 });
  expect(summary.genres).toContainEqual({ name: "Drama", count: 1, change: -50 });
  expect(summary.genres).toContainEqual({ name: "Comedy", count: 1, change: 50 });
  expect(summary.genres.some(genre => genre.name === "Horror")).toBe(false);
});

it("keeps an account-only log date when editing from a second device", () => {
  const original: TasteEntry = { movie, action: "love", updatedAt: "2026-11-30T12:00:00Z", watchLog: { reaction: "liked", note: "Original", loggedAt: "2026-11-30T12:00:00.000Z" } };
  expect(getTasteSnapshot("alice")).toHaveLength(0);
  recordWatchLog(movie, "meh", "Edited on another device", "alice", original);
  expect(getTasteSnapshot("alice")[0].watchLog).toMatchObject({ note: "Edited on another device", loggedAt: original.watchLog!.loggedAt });
});

it("round-trips account metadata and ignores malformed or mismatched logs", () => {
  const watchLog = { reaction: "meh", loggedAt: "2026-12-16T12:00:00Z", note: "Not my night" };
  expect(parseTasteEntry({ movie, action: "seen", watchLog })?.watchLog?.reaction).toBe("meh");
  expect(parseTasteEntry({ movie, action: "save", watchLog })?.watchLog).toBeUndefined();
  expect(parseWatchLog({ ...watchLog, loggedAt: "bad date" })).toBeNull();
  expect(parseWatchLog({ ...watchLog, note: "x".repeat(181) })).toBeNull();
});

it("dates the first actual watch today rather than to a previous skip", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-02T12:00:00Z"));
  const { entry: skipped } = recordWatchLog(movie, "skip", "Maybe later", "alice");
  vi.setSystemTime(new Date("2026-12-16T12:00:00Z"));
  recordWatchLog(movie, "liked", "Finally watched", "alice", skipped);
  expect(getTasteSnapshot("alice")[0].watchLog?.loggedAt).toBe("2026-12-16T12:00:00.000Z");
  expect(monthlyTaste(getTasteSnapshot("alice"), new Date()).current).toBe(1);
});

it("does not report a diary entry when local storage fails", () => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => { throw new Error("quota"); } });
  expect(() => recordWatchLog(movie, "loved")).toThrow("quota");
  expect(diaryEntries(getTasteSnapshot())).toHaveLength(0);
});

it("retains an actual watch through Skip and a later reaction, including on another device", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-02T12:00:00Z"));
  recordWatchLog(movie, "liked", "Original");
  vi.setSystemTime(new Date("2026-12-16T12:00:00Z"));
  const { entry: skipped } = recordWatchLog(movie, "skip", "Original");
  const synced = parseTasteEntry(skipped)!;
  expect(synced.watchLog?.watchedAt).toBe("2026-11-02T12:00:00.000Z");
  expect(monthlyTaste([synced]).total).toBe(0);
  recordWatchLog(movie, "liked", "Original", "alice", synced);
  expect(getTasteSnapshot("alice")[0].watchLog).toMatchObject({ loggedAt: "2026-11-02T12:00:00.000Z", note: "Original" });
  expect(monthlyTaste(getTasteSnapshot("alice"))).toMatchObject({ current: 0, previous: 1 });
  recordWatchLog(movie, "liked", "Original");
  expect(getTasteSnapshot()[0].watchLog?.loggedAt).toBe("2026-11-02T12:00:00.000Z");
  expect(confirmedGuestImports([skipped], [{ ...skipped, watchLog: { reaction: "skip", note: "Original", loggedAt: skipped.watchLog!.loggedAt } }])).toEqual([]);
  expect(parseWatchLog({ ...synced.watchLog, watchedAt: "invalid" })).toBeNull();
});

it("imports a guest diary over a historical Title without discarding overlapping account notes", () => {
  const { entry } = recordWatchLog(movie, "liked", "Guest watch");
  expect(guestTasteImport([entry], [movie], [])).toEqual([entry]);
  expect(confirmedGuestImports([entry], [entry])).toEqual([entry]);
  const account: TasteEntry = { ...entry, watchLog: { ...entry.watchLog!, note: "Account watch" } };
  expect(guestTasteImport([entry], [movie], [account])).toEqual([]);
  expect(confirmedGuestImports([entry], [account])).toEqual([]);
  // A concurrent insert winning createMany must not consume the guest note either.
  expect(confirmedGuestImports([entry], [{ movie, action: "save", updatedAt: "" }])).toEqual([]);
  const skip: TasteEntry = { ...entry, action: "pass", watchLog: { ...entry.watchLog!, reaction: "skip" } };
  expect(guestTasteImport([skip], [movie], [])).toEqual([]);
  expect(confirmedGuestImports([skip], [])).toEqual([]);
});

it("counts UTC Monday-to-Sunday weeks and keeps the current run until a full week is missed", () => {
  const dates = ["2026-12-27T23:59:59Z", "2027-01-04T00:30:00+01:00", "2027-01-03T23:59:59.999Z", "2027-01-05T12:00:00Z"];
  const entries: TasteEntry[] = dates.map((loggedAt, tmdbId) => ({
    movie: { ...movie, tmdbId }, action: "seen", updatedAt: loggedAt, watchLog: { reaction: "meh", loggedAt, note: "" },
  }));
  expect(weeklyWatchStreak(entries, "2027-01-03")).toEqual({ thisWeek: true, thisWeekCount: 2, activeWeeks: 2, current: 2, best: 2 });
  expect(weeklyWatchStreak(entries, "2027-01-04")).toEqual({ thisWeek: false, thisWeekCount: 0, activeWeeks: 2, current: 2, best: 2 });
  expect(weeklyWatchStreak(entries, "2027-01-05")).toEqual({ thisWeek: true, thisWeekCount: 1, activeWeeks: 3, current: 3, best: 3 });
  expect(weeklyWatchStreak(entries, "2027-01-18")).toEqual({ thisWeek: false, thisWeekCount: 0, activeWeeks: 3, current: 0, best: 3 });
});

it("uses the original watch date, ignores skips and malformed logs, and handles empty diaries", () => {
  const loggedAt = "2026-12-16T12:00:00Z";
  const lateEdit: TasteEntry = { movie, action: "love", updatedAt: loggedAt,
    watchLog: { reaction: "liked", loggedAt, watchedAt: "2026-12-06T12:00:00Z", note: "" } };
  const skip: TasteEntry = { ...lateEdit, action: "pass", watchLog: { ...lateEdit.watchLog!, reaction: "skip" } };
  const malformed: TasteEntry = { ...lateEdit, watchLog: { ...lateEdit.watchLog!, watchedAt: "invalid" } };
  const day = "2026-12-16";
  const empty = { thisWeek: false, thisWeekCount: 0, activeWeeks: 0, current: 0, best: 0 };
  expect(weeklyWatchStreak([], day)).toEqual(empty);
  expect(weeklyWatchStreak([skip, malformed, { ...lateEdit, watchLog: undefined }], day)).toEqual(empty);
  expect(weeklyWatchStreak([lateEdit], day)).toEqual({ ...empty, activeWeeks: 1, best: 1 });
  expect(() => weeklyWatchStreak([], "2026-02-30")).toThrow("A valid watch streak day is required.");
});

it("does not extend a film streak with a logged TV series", () => {
  const filmDate = "2026-12-06T12:00:00Z";
  const seriesDate = "2026-12-13T12:00:00Z";
  const film: TasteEntry = { movie, action: "love", updatedAt: filmDate,
    watchLog: { reaction: "loved", loggedAt: filmDate, note: "" } };
  const series: TasteEntry = { movie: { ...movie, mediaType: "TV" }, action: "love", updatedAt: seriesDate,
    watchLog: { reaction: "liked", loggedAt: seriesDate, note: "" } };
  expect(weeklyWatchStreak([film, series], "2026-12-13")).toEqual({
    thisWeek: false, thisWeekCount: 0, current: 1, best: 1, activeWeeks: 1,
  });
  expect(weeklyWatchStreak([series], "2026-12-13").activeWeeks).toBe(0);
});
