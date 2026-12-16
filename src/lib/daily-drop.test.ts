import { afterEach, describe, expect, it, vi } from "vitest";
import { createDailyDrop, dropStreak, ensureDailyDrop, getDailyDrop, isDailyPickEligible, parseDailyDrop, tasteMilestone } from "./daily-drop";
import { discoveryDay, isDiscoveryDay } from "./discovery-day";
import { STARTER_CATALOG } from "./starter-catalog";
import { rankDiscovery } from "./discovery-ranking";
import { GET } from "@/app/api/discovery/day/route";
import { movieKey } from "./discovery-types";
import { mergeTasteEntries } from "./discovery-store";

const day = "2026-12-16";
const ranked = rankDiscovery(STARTER_CATALOG, [], "For you", day);
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("daily edit", () => {
  it("keeps unverified live buzz and unreleased films out of a fresh guest's edit", () => {
    const future = { ...ranked[0], tmdbId: 999991, title: "Unreleased blockbuster", releaseYear: 2027, voteAverage: 10, popularity: 10000, livePopularity: true as const };
    const unverified = { ...future, tmdbId: 999992, title: "Unknown low-vote sensation", releaseYear: 2020 };
    const candidates = [future, unverified, ...ranked];
    expect(createDailyDrop(null, day, candidates).picks).toEqual(ranked.filter(movie => isDailyPickEligible(movie, day)).slice(0, 3));
    expect(candidates[0]).toBe(future);
    expect(isDailyPickEligible({ ...ranked[0], releaseYear: 2026 }, day)).toBe(false);
    expect(isDailyPickEligible({ ...ranked[0], releaseYear: null }, day)).toBe(false);
    expect(isDailyPickEligible({ ...ranked[0], voteAverage: 6.9 }, day)).toBe(false);
    expect(isDailyPickEligible({ ...ranked[0], mediaType: "TV" }, day)).toBe(false);
  });

  it("never backfills from unsafe candidates when the eligible pool is exhausted", () => {
    const unsafe = { ...ranked[0], tmdbId: 999993, popularity: 99999 };
    expect(createDailyDrop(null, day, [unsafe]).picks).toEqual([]);
    expect(createDailyDrop(null, day, [unsafe, ranked[0]]).picks).toEqual([ranked[0]]);
  });

  it("allows mature, well-regarded non-editorial films and preserves loved-genre personalisation", () => {
    const scienceFiction = { ...ranked[0], tmdbId: 999981, title: "Established science fiction", genres: ["Science Fiction"], releaseYear: 2026, releaseDate: "2026-01-01", voteAverage: 8, voteCount: 2500, popularity: 50, livePopularity: true as const };
    const drama = { ...scienceFiction, tmdbId: 999982, title: "Established drama", genres: ["Drama"] };
    const loved = { ...STARTER_CATALOG[0], genres: ["Science Fiction"] };
    const taste = [{ movie: loved, action: "love" as const, updatedAt: day }];
    const candidates = rankDiscovery([drama, scienceFiction], taste, "For you", day);
    expect(candidates[0]).toBe(scienceFiction);
    const drop = createDailyDrop(null, day, candidates);
    expect(drop.picks).toEqual(candidates);
    expect(STARTER_CATALOG.some(m => movieKey(m) === movieKey(scienceFiction))).toBe(false);
    // Evidence must survive localStorage; otherwise a reload would repair a valid
    // personalised edition and silently change the user's picks.
    const reloaded = parseDailyDrop(JSON.stringify(drop));
    expect(reloaded?.picks[0]).toMatchObject({ releaseDate: "2026-01-01", voteCount: 2500 });
    expect(createDailyDrop(reloaded, day, [])).toBe(reloaded);
    expect(isDailyPickEligible({ ...scienceFiction, voteCount: 499 }, day)).toBe(false);
    expect(isDailyPickEligible({ ...scienceFiction, releaseDate: "2026-12-15" }, day)).toBe(false);
    expect(isDailyPickEligible({ ...scienceFiction, releaseDate: "2027-01-01", releaseYear: 2027 }, day)).toBe(false);
    expect(isDailyPickEligible({ ...scienceFiction, releaseDate: undefined }, day)).toBe(false);
  });

  it("repairs a pre-fix same-day snapshot without resetting history or replacing safe picks", () => {
    const unsafe = { ...ranked[0], tmdbId: 999994, releaseYear: 2026 };
    const previous = { day, picks: [unsafe, ranked[1], ranked[2]], days: ["2026-12-15", day] };
    const repaired = createDailyDrop(previous, day, ranked.slice(4));
    expect(repaired.picks).toEqual([ranked[1], ranked[2], ranked[4]]);
    expect(repaired.days).toEqual(previous.days);
    expect(dropStreak(repaired.days, day)).toEqual({ total: 2, best: 2, current: 2 });
    expect(createDailyDrop(repaired, day, ranked.slice(8))).toBe(repaired);
    expect(createDailyDrop(previous, "2026-12-15", ranked.slice(4)).day).toBe(day);
  });

  it("retains legacy non-editorial picks when the catalog supplies missing evidence, even after saving", () => {
    const verified = { ...ranked[0], tmdbId: 999985, releaseYear: 2020, releaseDate: "2020-01-01", voteAverage: 8, dailyVoteAverage: 7.5, voteCount: 2000 };
    const legacy = { ...verified, releaseDate: undefined, dailyVoteAverage: undefined, voteCount: undefined };
    const previous = { day, picks: [legacy], days: ["2026-12-15", day] };
    // A saved pick is no longer ranked, but must not be displaced by newcomers.
    const repaired = createDailyDrop(previous, day, ranked, [...ranked, verified]);
    expect(repaired.picks[0]).toBe(verified);
    expect(repaired.days).toEqual(previous.days);
    const reloaded = parseDailyDrop(JSON.stringify(repaired));
    expect(reloaded?.picks[0]).toMatchObject({ dailyVoteAverage: 7.5, voteCount: 2000 });
    expect(createDailyDrop(reloaded, day, ranked, [...ranked, verified])).toBe(reloaded);
  });

  it("keeps the same three titles after feedback, a reload or catalogue changes", () => {
    const drop = createDailyDrop(null, day, ranked);
    expect(drop.picks).toHaveLength(3);
    const reloaded = parseDailyDrop(JSON.stringify(drop));
    expect(createDailyDrop(reloaded, day, ranked.slice(4))).toBe(reloaded);
    expect(reloaded?.picks.map(movieKey)).toEqual(drop.picks.map(movieKey));
  });

  it("takes the next best ranked films outside yesterday's drop without changing ranking", () => {
    const original = [...ranked];
    const previous = createDailyDrop(null, day, ranked);
    const next = createDailyDrop(previous, "2026-12-17", ranked);
    expect(next.picks).toEqual(ranked.slice(3, 6));
    expect(ranked).toEqual(original);
    expect(next.days).toEqual([day, "2026-12-17"]);
  });

  it("backfills a small pool but never invents films or duplicates", () => {
    const small = ranked.slice(0, 2);
    const previous = createDailyDrop(null, day, small);
    expect(createDailyDrop(previous, "2026-12-17", [small[0], small[0], small[1]]).picks).toEqual(small);
    expect(createDailyDrop(null, day, []).picks).toEqual([]);
  });

  it("records one visit per UTC day, not per reload", () => {
    const drop = createDailyDrop(null, day, ranked);
    const next = createDailyDrop(createDailyDrop(drop, day, ranked), "2026-12-17", ranked);
    expect(dropStreak(next.days, next.day)).toEqual({ total: 2, best: 2, current: 2 });
  });

  it("does not let stale pre-rollover page props erase the newer confirmed drop", () => {
    const yesterday = createDailyDrop(null, day, ranked);
    const today = createDailyDrop(yesterday, "2026-12-17", ranked);
    const staleRemount = createDailyDrop(today, day, ranked.slice(6));
    expect(staleRemount).toBe(today);
    expect(createDailyDrop(staleRemount, "2026-12-17", ranked.slice(6))).toBe(today);
    expect(dropStreak(staleRemount.days, "2026-12-17")).toEqual({ total: 2, best: 2, current: 2 });
  });

  it("excludes pending guest feedback from the first account drop while account choices win", () => {
    const guest = ranked.slice(0, 3).map((movie, index) => ({ movie, action: ["seen", "save", "pass"][index] as "seen" | "save" | "pass", updatedAt: day }));
    const account = [{ ...guest[0], action: "love" as const }];
    const pending = mergeTasteEntries(guest, account, []);
    expect(pending.find(e => movieKey(e.movie) === movieKey(guest[0].movie))?.action).toBe("love");
    const drop = createDailyDrop(null, day, rankDiscovery(STARTER_CATALOG, pending, "For you", day));
    expect(drop.picks).toHaveLength(3);
    expect(drop.picks.some(m => guest.some(e => movieKey(e.movie) === movieKey(m)))).toBe(false);
    expect(createDailyDrop(drop, day, rankDiscovery(STARTER_CATALOG, pending, "For you", day))).toBe(drop);
  });

  it("preserves total visits and best streak after a gap; duplicate/future days cannot inflate it", () => {
    const days = ["2026-12-14", "2026-12-15", "2026-12-15", "2026-12-18", "2026-12-20", "garbage"];
    expect(dropStreak(days, "2026-12-18")).toEqual({ total: 3, best: 2, current: 1 });
    expect(dropStreak([], day)).toEqual({ total: 0, best: 0, current: 0 });
  });

  it("handles month, year and leap-day rollover", () => {
    expect(dropStreak(["2027-12-31", "2028-01-01"], "2028-01-01").current).toBe(2);
    expect(dropStreak(["2028-02-28", "2028-02-29", "2028-03-01"], "2028-03-01").current).toBe(3);
    expect(isDiscoveryDay("2026-02-29")).toBe(false);
  });

  it("recovers from malformed storage and sanitizes artwork and duplicate picks", () => {
    expect(parseDailyDrop("not json")).toBeNull();
    expect(parseDailyDrop('{"day":"2026-02-30","picks":[],"days":[]}')).toBeNull();
    const movie = { ...ranked[0], posterUrl: "javascript:alert(1)" };
    const parsed = parseDailyDrop(JSON.stringify({ day, picks: [movie, movie, {}], days: [day, day, "bad"] }));
    expect(parsed?.picks).toHaveLength(1);
    expect(parsed?.picks[0].posterUrl).toBeNull();
    expect(parsed?.days).toEqual([day]);
  });

  it("isolates guest and account history and tolerates an unavailable browser store", () => {
    const data = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) });
    vi.stubGlobal("window", new EventTarget());
    const guest = ensureDailyDrop(day, ranked);
    expect(ensureDailyDrop(day, ranked.slice(3)).picks.map(movieKey)).toEqual(guest.picks.map(movieKey));
    expect(getDailyDrop("someone")).toBeNull();
    ensureDailyDrop("2026-12-17", ranked, "someone");
    expect(getDailyDrop()?.day).toBe(day);
    vi.stubGlobal("localStorage", { getItem() { throw new Error("disabled"); }, setItem() { throw new Error("disabled"); } });
    expect(getDailyDrop()).toBeNull();
    expect(() => ensureDailyDrop(day, ranked)).toThrow("disabled");
  });
});

describe("taste milestones", () => {
  it("celebrates real love thresholds and shows a reachable next step", () => {
    expect(tasteMilestone(0).earned).toBeUndefined();
    expect(tasteMilestone(1).earned?.label).toBe("First spark");
    expect(tasteMilestone(5).next?.at).toBe(10);
    expect(tasteMilestone(25).earned?.label).toBe("A world of taste");
    expect(tasteMilestone(26).next).toBeUndefined();
  });
});

describe("server UTC clock", () => {
  it("uses UTC even when the provided date has a different local day", () => {
    expect(discoveryDay(new Date("2026-12-16T01:30:00+05:30"))).toEqual({ day: "2026-12-15", nextDropIn: 4 * 60 * 60 * 1000 });
    expect(discoveryDay(new Date("2026-12-31T23:59:59.900Z"))).toEqual({ day: "2026-12-31", nextDropIn: 100 });
  });

  it("returns an uncached new day from the public clock endpoint at rollover", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-31T23:59:59.900Z"));
    const before = GET();
    expect(before.headers.get("Cache-Control")).toBe("no-store");
    expect(await before.json()).toEqual({ day: "2026-12-31", nextDropIn: 100 });
    vi.advanceTimersByTime(100);
    expect(await GET().json()).toEqual({ day: "2027-01-01", nextDropIn: 86_400_000 });
  });
});
