import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STARTER_CATALOG } from "./starter-catalog";
import { movieKey } from "./discovery-types";
import * as providerLookup from "./provider-lookup";
import { chooseTonight, downloadMovieNight, filmForWatchlist, getTonightPlan, loadTonightPollFilms, movieNightCalendar, nextMovieNight, refreshPlanningMovie, tonightCandidates, writeTonightPlan } from "./tonight-plan";

const movie = STARTER_CATALOG[0];
const plan = { id: "night-1", movieKey: movieKey(movie), startsAt: "2026-12-20T14:00:00.000Z" };
beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) });
  vi.stubGlobal("window", new EventTarget());
});
afterEach(() => vi.unstubAllGlobals());

describe("movie-night planning", () => {
  it("isolates guest plans and each signed-in account without changing taste", () => {
    writeTonightPlan(plan, "alice");
    expect(getTonightPlan("alice")).toEqual(plan);
    expect(getTonightPlan("alice")).toBe(getTonightPlan("alice"));
    expect(getTonightPlan("bob")).toBeNull();
    expect(getTonightPlan()).toBeNull();
    writeTonightPlan({ ...plan, id: "guest-night" });
    writeTonightPlan(null, "alice");
    expect(getTonightPlan("alice")).toBeNull();
    expect(getTonightPlan()?.id).toBe("guest-night");
  });
  it("never reports a plan saved if browser storage rejects it", () => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => { throw new Error("Storage full"); } });
    expect(() => writeTonightPlan(plan)).toThrow("Storage full");
    expect(getTonightPlan()).toBeNull();
  });
  it("rejects corrupt persisted dates rather than breaking the calendar", () => {
    localStorage.setItem("watchlog:tonight:v1", JSON.stringify({ ...plan, startsAt: "not-a-date" }));
    expect(getTonightPlan()).toBeNull();
  });
  it("does not call unknown runtimes or series short films", () => {
    const movies = [{ ...movie, runtime: 85, genres: ["Comedy"] }, { ...movie, tmdbId: 2, runtime: null, genres: ["Comedy"] }, { ...movie, tmdbId: 3, runtime: 30, mediaType: "TV" as const, genres: ["Comedy"] }];
    expect(tonightCandidates(movies, "Comedy", "90")).toEqual([movies[0]]);
    expect(tonightCandidates(movies, "Horror", "any")).toEqual([]);
    expect(tonightCandidates(movies, "", "any")).toHaveLength(2);
  });
  it("keeps a saved runtime when refreshed catalog metadata has none", () => {
    const saved = { ...movie, runtime: 95, genres: ["Comedy"] };
    const refreshed = refreshPlanningMovie(saved, [{ ...movie, runtime: null, genres: [] }]);
    expect(tonightCandidates([refreshed], "Comedy", "120")).toEqual([refreshed]);
    expect(refreshed.runtime).toBe(95);
    expect(movieNightCalendar(plan, refreshed, "https://watchlog.example/")).toContain("DTEND:20261220T153500Z");
  });
  it("offers unknown-length films as fallback without treating them as definite matches", () => {
    const unknown = { ...movie, runtime: null, genres: ["Comedy"] };
    const long = { ...unknown, tmdbId: movie.tmdbId + 1, runtime: 157 };
    expect(tonightCandidates([unknown, long], "Comedy", "90")).toEqual([unknown]);
    expect(tonightCandidates([unknown, long], "Comedy", "120")).toEqual([unknown]);
    expect(tonightCandidates([unknown, long], "Comedy", "long")).toEqual([long]);
    expect(tonightCandidates([unknown], "Horror", "90")).toEqual([]);
  });
  it("adds known runtimes to frozen daily picks and fetches details for other saves", async () => {
    const coco = STARTER_CATALOG.find(film => film.tmdbId === 354912)!;
    const potter = STARTER_CATALOG.find(film => film.tmdbId === 674)!;
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ runtime: 87 }));
    try {
      expect((await filmForWatchlist({ ...coco, runtime: null }, STARTER_CATALOG)).runtime).toBe(105);
      expect((await filmForWatchlist({ ...potter, runtime: null }, STARTER_CATALOG)).runtime).toBe(157);
      expect(fetch).not.toHaveBeenCalled();
      expect((await filmForWatchlist({ ...movie, runtime: null }, [])).runtime).toBe(87);
      expect(fetch).toHaveBeenCalledWith(`/api/discovery/runtime?id=${movie.tmdbId}`, { signal: expect.any(AbortSignal) });
    } finally { fetch.mockRestore(); }
  });
  it("offers a different saved film when another is available, and handles empty pools", () => {
    expect(chooseTonight(STARTER_CATALOG.slice(0, 2), movieKey(movie), () => 0)).toBe(STARTER_CATALOG[1]);
    expect(chooseTonight([movie], movieKey(movie), () => 0)).toBe(movie);
    expect(chooseTonight([])).toBeNull();
  });
  it("checks later watchlist batches for five confirmed poll candidates, with a 200-title limit", async () => {
    const films = Array.from({ length: 220 }, (_, i) => ({ ...movie, tmdbId: i + 1 }));
    let firstOffer = 81;
    const lookup = vi.spyOn(providerLookup, "loadProviderItems").mockImplementation(async (_, keys) =>
      Object.fromEntries(keys.map(key => [key, {
        status: "available", link: "https://www.themoviedb.org/movie/watch",
        free: Number(key.split(":")[0]) >= firstOffer ? [{ id: 1, name: "Service" }] : [],
        subscription: [], ads: [], rent: [], buy: [],
      }])));
    try {
      expect(await loadTonightPollFilms(films, "IN")).toEqual([81, 82, 83, 84, 85]);
      expect(lookup).toHaveBeenCalledTimes(5);
      firstOffer = 201;
      lookup.mockClear();
      expect(await loadTonightPollFilms(films, "IN")).toEqual([]);
      expect(lookup).toHaveBeenCalledTimes(10);
    } finally { lookup.mockRestore(); }
  });
  it("suggests the next local evening, not a time already past", () => {
    expect(nextMovieNight(new Date(2026, 11, 20, 10))).toBe("2026-12-20T19:30");
    expect(nextMovieNight(new Date(2026, 11, 20, 21))).toBe("2026-12-21T19:30");
  });
});

describe("optional calendar export", () => {
  it("preserves the chosen instant, uses the film runtime and includes an explicit reminder", () => {
    const ics = movieNightCalendar(plan, { ...movie, runtime: 95 }, "https://watchlog.example/", new Date("2026-12-16T10:00:00Z"));
    expect(ics).toContain("DTSTART:20261220T140000Z\r\nDTEND:20261220T153500Z");
    expect(ics).toContain("TRIGGER:-PT30M");
    expect(ics).toContain("URL:https://watchlog.example/");
    expect(ics).not.toContain("alice");
  });
  it("downloads a reminder linking to the film and the viewer's region", async () => {
    const link = { href: "", download: "", click: vi.fn(), remove: vi.fn() };
    vi.stubGlobal("window", { location: { origin: "https://watchlog.example" } });
    vi.stubGlobal("document", { createElement: () => link, body: { append: vi.fn() } });
    const create = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:night");
    vi.useFakeTimers();
    try {
      downloadMovieNight(plan, movie, "US");
      vi.runAllTimers();
      const unfolded = (await (create.mock.calls[0][0] as Blob).text()).replace(/\r\n /g, "");
      expect(unfolded).toContain(`/movie/${movie.tmdbId}/watch?locale=US`);
      expect(unfolded).toContain(`URL:https://watchlog.example/?film=`);
      expect(link.click).toHaveBeenCalledOnce();
    } finally { vi.useRealTimers(); create.mockRestore(); }
  });
  it("escapes calendar content and folds Unicode by bytes without permitting injected events", () => {
    const title = "映画".repeat(45) + ", semi; slash\\\nEND:VEVENT";
    const ics = movieNightCalendar(plan, { ...movie, title }, "https://watchlog.example/");
    expect(ics.split("\r\n").every(line => new TextEncoder().encode(line).length <= 75)).toBe(true);
    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toContain("\\, semi\\; slash\\\\\\nEND:VEVENT");
    expect(unfolded.match(/\r\nEND:VEVENT\r\n/g)).toHaveLength(1);
  });
});
