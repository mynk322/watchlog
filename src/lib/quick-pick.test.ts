import { describe, expect, it } from "vitest";
import type { DiscoveryMovie } from "./discovery-types";
import { buildQuickPicks, type QuickPickOptions } from "./quick-pick";
import type { WatchAvailability } from "./watch-providers";

const day = "2026-06-01";
const defaults: QuickPickOptions = { runtime: "medium", company: "solo", onMyServicesOnly: false };
const film = (tmdbId: number, overrides: Partial<DiscoveryMovie> = {}): DiscoveryMovie => ({
  tmdbId, mediaType: "MOVIE", title: `Film ${tmdbId}`, releaseYear: 2020,
  posterUrl: null, backdropUrl: null, overview: "", genres: ["Drama"], runtime: 100, voteAverage: 8, ...overrides,
});
const ids = (movies: DiscoveryMovie[], options: Partial<QuickPickOptions>) =>
  buildQuickPicks(movies, [], day, { ...defaults, ...options }).picks.map(({ movie }) => movie.tmdbId);

describe("buildQuickPicks", () => {
  it("keeps taste order, takes at most three, and excludes TV, future releases and unconfirmed current-year films", () => {
    const movies = [
      film(3, { releaseDate: day, releaseYear: 2026 }),
      film(4, { releaseDate: "2026-06-02" }), film(5, { mediaType: "TV" }),
      film(6, { releaseYear: 2026 }), film(2), film(1), film(7),
    ];
    expect(ids(movies, {})).toEqual([3, 2, 1]);
  });

  it("applies exact runtime boundaries and only uses the short runtime hint as a medium fallback", () => {
    const movies = [film(0, { runtime: 0 }), film(94, { runtime: 94 }), film(95, { runtime: 95 }),
      film(135, { runtime: 135 }), film(136, { runtime: 136 }), film(1, { runtime: null, shortRuntime: true }),
      film(2, { runtime: null }), film(3, { runtime: -1, shortRuntime: true })];
    expect(ids(movies, { runtime: "short" })).toEqual([94]);
    expect(ids(movies, { runtime: "medium" })).toEqual([95, 135, 1]);
    expect(ids(movies, { runtime: "epic" })).toEqual([136]);
  });

  it("uses company genres and excludes dark genre combinations for family", () => {
    const movies = [film(1, { genres: ["Animation", "Horror"] }), film(2, { genres: ["Comedy", "Crime"] }),
      film(3, { genres: ["Adventure", "War"] }), film(4, { genres: ["Family"] }),
      film(5, { genres: ["Romance"] }), film(6, { genres: ["Science Fiction"] })];
    expect(ids(movies, { company: "family" })).toEqual([4]);
    expect(ids(movies, { company: "date" })).toEqual([2, 5]);
    expect(ids(movies, { company: "friends" })).toEqual([2, 3, 6]);
    expect(ids(movies, { company: "solo" })).toEqual([1, 2, 3]);
  });

  it("uses confirmed streams including equivalent plans, not rentals, and does not pad with off-service picks", () => {
    const provider = { id: 9, name: "Netflix with Ads" };
    const offer: WatchAvailability = { status: "available", link: null, subscription: [], free: [], ads: [], rent: [], buy: [] };
    const result = buildQuickPicks([film(1), film(2), film(3)], [], day, { ...defaults, onMyServicesOnly: true },
      { "1:MOVIE": { ...offer, rent: [provider] }, "3:MOVIE": { ...offer, ads: [provider] } },
      [8], [{ id: 8, name: "Netflix" }]);
    expect(result.picks.map(({ movie }) => movie.tmdbId)).toEqual([3]);
    expect(result.fallbackNotice).toBeNull();
  });

  it("reports why service filtering is relaxed for no selections or no confirmed matches", () => {
    const options = { ...defaults, onMyServicesOnly: true };
    const movies = [film(1), film(2)];
    const missing = buildQuickPicks(movies, [], day, options);
    const unconfirmed = buildQuickPicks(movies, [], day, options, {}, [8]);
    expect(missing.picks.map(({ movie }) => movie)).toEqual(movies);
    expect(missing.fallbackNotice).toContain("No services selected");
    expect(unconfirmed.picks).toEqual(missing.picks);
    expect(unconfirmed.fallbackNotice).toContain("No matches confirmed");
    expect(buildQuickPicks(movies, [], day, defaults, {}, [8]).fallbackNotice).toBeNull();
  });

  it("does not relax runtime or company when none match, even with service filtering", () => {
    expect(buildQuickPicks([film(1)], [], day, { ...defaults, company: "family", onMyServicesOnly: true }, {}, [8]))
      .toEqual({ picks: [], fallbackNotice: null });
    expect(buildQuickPicks([], [], day, defaults)).toEqual({ picks: [], fallbackNotice: null });
  });

  it("explains real taste and runtime fit and URL-encodes the trailer search", () => {
    const movie = film(1, { title: "Film & Friends?", runtime: null, shortRuntime: true });
    const [item] = buildQuickPicks([movie], [{ movie: film(2), action: "love", updatedAt: "" }], day,
      { ...defaults, company: "date" }).picks;
    expect(item.explanation).toBe("Because you loved Film 2 · Drama — likely under two hours for date night.");
    const url = new URL(item.trailerUrl);
    expect(url.origin + url.pathname).toBe("https://www.youtube.com/results");
    expect(url.searchParams.get("search_query")).toBe("Film & Friends? 2020 official trailer");
    expect(buildQuickPicks([film(1)], [], day, defaults).picks[0].explanation)
      .toBe("An editorial quick pick — 100 minutes for a solo watch.");
  });
});
