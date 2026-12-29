import { describe, expect, it } from "vitest";
import { movieKey, type DiscoveryMovie } from "./discovery-types";
import { freshOnServicesPicks } from "./fresh-on-services";
import { STARTER_CATALOG } from "./starter-catalog";
import type { WatchAvailability } from "./watch-providers";

const day = "2026-12-20";
const movie = (tmdbId: number, changes: Partial<DiscoveryMovie> = {}): DiscoveryMovie => ({
  tmdbId, title: "Recent film", mediaType: "MOVIE", releaseYear: 2026, releaseDate: "2026-12-19",
  voteAverage: 7.5, voteCount: 500, genres: ["Drama"], runtime: 100, overview: "", posterUrl: null, backdropUrl: null, ...changes,
});
const provider = { id: 8, name: "Netflix" };
const offer: WatchAvailability = {
  status: "available", link: "https://www.themoviedb.org/movie/1/watch", subscription: [provider], free: [], ads: [], rent: [], buy: [],
};
const availabilityFor = (movies: DiscoveryMovie[], item = offer) => Object.fromEntries(movies.map(film => [movieKey(film), item]));

describe("fresh on your services", () => {
  it("preserves taste order and caps the shelf without filling it with unmatched titles", () => {
    const ranked = Array.from({ length: 8 }, (_, i) => movie(8 - i));
    const available = availabilityFor(ranked.slice(1));
    expect(freshOnServicesPicks(ranked, day, available, [8])).toEqual(ranked.slice(1, 7));
    expect(freshOnServicesPicks(ranked, day, available, [8], undefined, { limit: 2 })).toEqual(ranked.slice(1, 3));
    expect(freshOnServicesPicks(ranked, day, available, [])).toEqual([]);
  });

  it("requires a released film with sufficient rating, votes, and consistent date evidence", () => {
    const eligible = movie(1, { releaseDate: day });
    const ranked = [eligible, movie(2, { voteAverage: 5.9 }), movie(3, { voteCount: 499 }), movie(4, { releaseDate: "2026-12-21" }),
      movie(5, { releaseDate: "2026-02-30" }), movie(6, { releaseYear: 2025 }), movie(7, { mediaType: "TV" }), movie(8, { releaseDate: null })];
    const available = availabilityFor(ranked);
    expect(freshOnServicesPicks(ranked, day, available, [8])).toEqual([eligible]);
    expect(freshOnServicesPicks(ranked, day, available, [8], undefined, { minRating: 8 })).toEqual([]);
  });

  it("includes the exact age boundary and uses the existing trusted starter date fallback", () => {
    const boundary = movie(1, { releaseDate: "2026-12-10" });
    const older = movie(2, { releaseDate: "2026-12-09" });
    const ranked = [older, boundary];
    expect(freshOnServicesPicks(ranked, day, availabilityFor(ranked), [8], undefined, { maxAgeDays: 10 })).toEqual([boundary]);
    const starter = STARTER_CATALOG.find(film => film.tmdbId === 640146)!;
    expect(freshOnServicesPicks([starter], day, availabilityFor([starter]), [8])).toEqual([starter]);
  });

  it("rejects missing, failed, unlinked, empty, rental-only, or unrelated offers", () => {
    const ranked = [movie(1)];
    expect(freshOnServicesPicks(ranked, day, {}, [8])).toEqual([]);
    const rejected: Partial<WatchAvailability>[] = [
      { status: "unavailable" }, { link: null }, { link: "https://example.com/" }, { subscription: [] },
      { subscription: [], rent: [provider], buy: [provider] }, { subscription: [{ id: 9, name: "Other service" }], rent: [provider] },
    ];
    for (const changes of rejected) {
      expect(freshOnServicesPicks(ranked, day, availabilityFor(ranked, { ...offer, ...changes }), [8])).toEqual([]);
    }
  });

  it("counts free and ad-supported plans matching a selected base service", () => {
    const ranked = [movie(1)];
    for (const group of ["free", "ads"] as const) {
      const available = availabilityFor(ranked, { ...offer, subscription: [], [group]: [{ id: 1796, name: "Netflix Standard with Ads" }] });
      expect(freshOnServicesPicks(ranked, day, available, [8])).toEqual([]);
      expect(freshOnServicesPicks(ranked, day, available, [8], [provider])).toEqual(ranked);
    }
  });
});
