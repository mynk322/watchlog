import { expect, it } from "vitest";
import { DEFAULT_DISCOVERY_FILTERS, discoveryShelf } from "./discovery-filters";
import { buildSwipeDeck, rankDiscoveryPicks } from "./discovery-picks";
import { rankDiscovery } from "./discovery-ranking";
import { isRecommendationEligible } from "./pick-eligibility";
import { STARTER_CATALOG } from "./starter-catalog";
import type { DiscoveryMovie } from "./discovery-types";
import type { WatchAvailability } from "./watch-providers";

const day = "2026-12-16";
const film: DiscoveryMovie = {
  ...STARTER_CATALOG[0], tmdbId: 999991, releaseYear: 2026, releaseDate: day, voteAverage: 8, voteCount: 500,
  genres: ["Thriller", "Drama"], popularity: 1,
};
const unsafe = [
  { ...film, tmdbId: 999992, releaseDate: "2026-12-17" },
  { ...film, tmdbId: 999993, voteAverage: 0 },
  { ...film, tmdbId: 999994, voteAverage: 5.1 },
  { ...film, tmdbId: 999995, voteAverage: 10, voteCount: 5 },
  { ...film, tmdbId: 999996, releaseDate: undefined },
  { ...film, tmdbId: 999997, releaseDate: "2026-02-30" },
];

it("accepts a release on the current day, but rejects incomplete or inadequate audience evidence", () => {
  expect(isRecommendationEligible(film, day)).toBe(true);
  unsafe.forEach(movie => expect(isRecommendationEligible(movie, day)).toBe(false));
  expect(isRecommendationEligible(STARTER_CATALOG[0], day)).toBe(true);
  expect(isRecommendationEligible({ ...STARTER_CATALOG[0], voteCount: 5 }, day)).toBe(false);
});

it("keeps weak matches below better picks without admitting junk on Netflix or in another mood", () => {
  const parasite = STARTER_CATALOG.find(movie => movie.title === "Parasite")!;
  const loves = [{ movie: parasite, action: "love" as const, updatedAt: day }];
  const weak = { ...film, tmdbId: 999998, genres: ["Comedy"], popularity: 350 };
  expect(rankDiscovery([film, weak], loves, "For you", day)[0]).toBe(weak);
  const candidates = [...unsafe, film, weak];
  expect(rankDiscoveryPicks(candidates, loves, "On the edge", day)).toEqual([film]);
  const ranked = rankDiscoveryPicks(candidates, loves, "For you", day);
  const netflix: WatchAvailability = { status: "available", link: null, subscription: [{ id: 8, name: "Netflix" }], free: [], ads: [], buy: [], rent: [] };
  const availability = Object.fromEntries(candidates.map(movie => [`${movie.tmdbId}:MOVIE`, netflix]));
  expect(discoveryShelf(ranked, DEFAULT_DISCOVERY_FILTERS, day, availability, [8], true).items).toEqual([film, weak]);
});

it("uses the current rating rather than the cached rating to prioritize strong matches", () => {
  const loves = [{ movie: { ...film, tmdbId: 999989 }, action: "love" as const, updatedAt: day }];
  const staleHigh = { ...film, tmdbId: 999988, voteAverage: 8, dailyVoteAverage: 6.5, popularity: 350 };
  const currentHigh = { ...film, voteAverage: 6.5, dailyVoteAverage: 8 };
  expect(rankDiscovery([staleHigh, currentHigh], loves, "For you", day)[0]).toBe(staleHigh);
  expect(rankDiscoveryPicks([staleHigh, currentHigh], loves, "For you", day)).toEqual([currentHigh, staleHigh]);
});

it("admits released 100-vote hidden gems only when requested, without relaxing evidence for other titles", () => {
  const gem = { ...film, voteCount: 100 };
  const candidates = [gem, { ...gem, tmdbId: 1, voteCount: 99 }, { ...gem, tmdbId: 2, popularity: 30 },
    { ...gem, tmdbId: 3, releaseDate: "2026-12-17" }, { ...gem, tmdbId: 4, voteAverage: 0 }];
  expect(rankDiscoveryPicks(candidates, [], "For you", day)).toEqual([]);
  const ranked = rankDiscoveryPicks(candidates, [], "For you", day, true);
  expect(ranked).toEqual([gem]);
  expect(discoveryShelf(ranked, { ...DEFAULT_DISCOVERY_FILTERS, mood: "Hidden gems" }, day)).toMatchObject({
    items: [gem], fallback: null, matchingCount: 1,
  });
});

it("opens with the recognizable starter cards both online and offline and skips non-film or genreless cards", () => {
  const liveOnly = { ...film, voteCount: 40000 };
  const tv = { ...film, tmdbId: 1000000, mediaType: "TV" as const, voteCount: 10000 };
  const genreless = { ...film, tmdbId: 1000001, genres: [], voteCount: 10000 };
  const offline = buildSwipeDeck(STARTER_CATALOG, day);
  expect(offline.slice(0, 3).map(movie => movie.title)).toEqual(["Inception", "Interstellar", "The Dark Knight"]);
  expect(offline.slice(0, 12)).toHaveLength(12);
  expect(offline.slice(0, 12).every(movie => (movie.voteCount ?? 0) >= 25000)).toBe(true);
  const titles = offline.map(movie => movie.title);
  for (const title of ["Dune", "Everything Everywhere All at Once"]) {
    expect(titles).toContain(title);
    expect(titles.indexOf(title)).toBeLessThan(titles.indexOf("Columbus"));
  }
  const online = buildSwipeDeck([...unsafe, liveOnly, tv, genreless, ...STARTER_CATALOG], day);
  expect(online.slice(0, 12)).toEqual(offline.slice(0, 12));
  expect(online[12]).toBe(liveOnly);
  expect(online.every(movie => movie.mediaType === "MOVIE" && movie.genres.length > 0 && isRecommendationEligible(movie, day))).toBe(true);
});
