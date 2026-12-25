import { afterEach, describe, expect, it, vi } from "vitest";
import { getTonightPlan, writeTonightPlan } from "./tonight-plan";
import type { DiscoveryMovie, TasteEntry } from "./discovery-types";
import { getLeavingDates, onMyServices, restoreTonightPlan, setLeavingDate, tonightPlanFor, tonightStart, urgentFilms } from "./urgency";

const film = (tmdbId: number, mediaType: DiscoveryMovie["mediaType"] = "MOVIE"): DiscoveryMovie =>
  ({ tmdbId, mediaType, title: `Film ${tmdbId}`, posterUrl: null, backdropUrl: null, releaseYear: null, genres: [], runtime: null, overview: "", voteAverage: 7 });
const entry = (movie: DiscoveryMovie, action: TasteEntry["action"]): TasteEntry => ({ movie, action, updatedAt: "2026-12-01T00:00:00Z" });

afterEach(() => vi.unstubAllGlobals());

describe("urgentFilms", () => {
  const today = "2026-12-25";
  it("orders leaving films by date ahead of new arrivals and merges both badges", () => {
    const films = urgentFilms(
      [{ movie: film(1), lastDay: "2027-01-08" }, { movie: film(2), lastDay: today }],
      [film(3), film(1)], [], today);
    expect(films.map(f => [f.movie.tmdbId, f.daysLeft, f.fresh])).toEqual([[2, 0, false], [1, 14, true], [3, undefined, true]]);
  });
  it("drops expired or distant dates, series, and watched or hidden films, but keeps saved ones", () => {
    const films = urgentFilms(
      [{ movie: film(1), lastDay: "2026-12-24" }, { movie: film(2), lastDay: "2027-01-09" }, { movie: film(3, "TV"), lastDay: today }],
      [film(4), film(5), film(6), film(7), film(8)],
      [entry(film(4), "love"), entry(film(5), "dislike"), entry(film(6), "seen"), entry(film(7), "pass"), entry(film(8), "save")], today);
    expect(films.map(f => f.movie.tmdbId)).toEqual([8]);
  });
});

describe("onMyServices", () => {
  const films = [1, 2, 3].map(id => ({ movie: film(id), fresh: true }));
  const offer = (status: "available" | "unavailable", id: number) => ({ status, link: null, subscription: [{ id, name: `Service ${id}` }], free: [], ads: [], rent: [], buy: [] });
  const availability = { "1:MOVIE": offer("available", 8), "2:MOVIE": offer("available", 9) };
  it("keeps only confirmed streams on selected services when the preference is on", () => {
    expect(onMyServices(films, availability, [8], true).map(f => f.movie.tmdbId)).toEqual([1]);
    expect(onMyServices(films, { "1:MOVIE": offer("unavailable", 8) }, [8], true)).toEqual([]);
  });
  it("leaves the shelf alone when the preference is off or no service is chosen", () => {
    expect(onMyServices(films, availability, [8], false)).toBe(films);
    expect(onMyServices(films, availability, [], true)).toBe(films);
  });
});

describe("tonight", () => {
  it("uses 19:30, then the next quarter hour 45 minutes out", () => {
    expect(tonightStart(new Date(2026, 11, 25, 12, 0))).toEqual(new Date(2026, 11, 25, 19, 30));
    expect(tonightStart(new Date(2026, 11, 25, 20, 2))).toEqual(new Date(2026, 11, 25, 21, 0));
  });
  it("keeps the same film's upcoming plan and replaces other films", () => {
    const now = new Date(2026, 11, 25, 12, 0);
    const plan = { id: "a", movieKey: "1:MOVIE", startsAt: new Date(2026, 11, 25, 22, 0).toISOString() };
    expect(tonightPlanFor(film(1), plan, now)).toBe(plan);
    expect(tonightPlanFor(film(2), plan, now)).toMatchObject({ movieKey: "2:MOVIE", startsAt: new Date(2026, 11, 25, 19, 30).toISOString() });
    expect(tonightPlanFor(film(2), plan, now).id).not.toBe("a");
  });
});

describe("undoing a prioritized film", () => {
  const earlier = { id: "a", movieKey: "1:MOVIE", startsAt: "2026-12-25T19:30:00.000Z" };
  const next = { id: "b", movieKey: "2:MOVIE", startsAt: "2026-12-25T20:00:00.000Z" };
  function stub() {
    const data = new Map<string, string>();
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("localStorage", { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v) });
  }
  it("restores the earlier plan, or none", () => {
    stub();
    writeTonightPlan(next);
    restoreTonightPlan({ previous: earlier, next });
    expect(getTonightPlan()).toEqual(earlier);
    writeTonightPlan(next);
    restoreTonightPlan({ previous: null, next });
    expect(getTonightPlan()).toBeNull();
  });
  it("leaves a plan the viewer changed afterwards", () => {
    stub();
    const changed = { ...next, startsAt: "2026-12-25T22:00:00.000Z" };
    writeTonightPlan(changed);
    restoreTonightPlan({ previous: earlier, next });
    expect(getTonightPlan()).toEqual(changed);
  });
});

describe("leaving-date storage", () => {
  function stub() {
    const data = new Map<string, string>();
    vi.stubGlobal("window", { dispatchEvent: () => true });
    vi.stubGlobal("localStorage", { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v) });
    return data;
  }
  it("saves, replaces, removes and prunes expired dates within one scope", () => {
    stub();
    setLeavingDate(film(1), "2026-12-26", "2026-12-25");
    setLeavingDate(film(2), "2026-12-30", "2026-12-25");
    setLeavingDate(film(2), "2026-12-31", "2026-12-27");
    expect(getLeavingDates().map(r => [r.movie.tmdbId, r.lastDay])).toEqual([[2, "2026-12-31"]]);
    expect(getLeavingDates("someone")).toEqual([]);
    setLeavingDate(film(2), null, "2026-12-27");
    expect(getLeavingDates()).toEqual([]);
  });
  it("ignores malformed storage", () => {
    const data = stub();
    data.set("watchlog:leaving:v1", "{oops");
    expect(getLeavingDates()).toEqual([]);
    data.set("watchlog:leaving:v1", JSON.stringify([null, { movie: film(1), lastDay: "soon" }]));
    expect(getLeavingDates()).toEqual([]);
  });
});
