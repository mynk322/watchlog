import { expect, it } from "vitest";
import { buildSwipeDeck } from "./discovery-picks";
import { movieKey, type DiscoveryMovie } from "./discovery-types";
import { STARTER_CATALOG } from "./starter-catalog";
import { filterSwipeDeck, fitsSwipeMood } from "./swipe-moods";

const day = "2026-12-16";
const film: DiscoveryMovie = {
  ...STARTER_CATALOG[0], tmdbId: 999991, releaseYear: 2026, releaseDate: day,
  genres: ["Comedy"], runtime: 94, voteAverage: 7, voteCount: 100, popularity: 1,
};

it("requires a confirmed runtime strictly under 95 minutes", () => {
  expect(fitsSwipeMood(film, "Under 95m")).toBe(true);
  for (const runtime of [null, 0, 95]) {
    expect(fitsSwipeMood({ ...film, runtime, shortRuntime: true }, "Under 95m")).toBe(false);
  }
});

it("matches Feel-good films only when light genres are not mixed with dark ones", () => {
  expect(fitsSwipeMood(film, "Feel-good")).toBe(true);
  expect(fitsSwipeMood({ ...film, genres: ["Drama"] }, "Feel-good")).toBe(false);
  for (const genre of ["Horror", "Thriller", "Crime", "War"]) {
    expect(fitsSwipeMood({ ...film, genres: ["Comedy", genre] }, "Feel-good")).toBe(false);
  }
});

it("matches Mind-bender for sci-fi or mystery, excluding family films", () => {
  expect(fitsSwipeMood({ ...film, genres: ["Science Fiction"] }, "Mind-bender")).toBe(true);
  expect(fitsSwipeMood({ ...film, genres: ["Mystery"] }, "Mind-bender")).toBe(true);
  expect(fitsSwipeMood({ ...film, genres: ["Family", "Mystery"] }, "Mind-bender")).toBe(false);
  expect(fitsSwipeMood(film, "Mind-bender")).toBe(false);
});

it("uses the existing hidden gem evidence and admits lower-vote gems only when requested", () => {
  const insufficientVotes = { ...film, tmdbId: 999992, voteCount: 99 };
  const popular = { ...film, tmdbId: 999993, popularity: 15 };
  const future = { ...film, tmdbId: 999994, releaseDate: "2026-12-17" };
  const blockbuster = { ...film, tmdbId: 999995, voteCount: 2000 };
  const catalog = [film, insufficientVotes, popular, future, blockbuster];

  expect(fitsSwipeMood(film, "Hidden Gem")).toBe(true);
  expect(fitsSwipeMood(insufficientVotes, "Hidden Gem")).toBe(false);
  expect(fitsSwipeMood(blockbuster, "Hidden Gem")).toBe(false);
  expect(buildSwipeDeck(catalog, day)).toEqual([blockbuster]);
  expect(buildSwipeDeck(catalog, day, true)).toEqual([blockbuster, film]);
});

it("uses the current rating for Date Night, and excludes horror and war", () => {
  expect(fitsSwipeMood(film, "Date Night")).toBe(true);
  expect(fitsSwipeMood({ ...film, dailyVoteAverage: 6.8 }, "Date Night")).toBe(true);
  expect(fitsSwipeMood({ ...film, dailyVoteAverage: 6.7 }, "Date Night")).toBe(false);
  expect(fitsSwipeMood({ ...film, genres: ["Action"] }, "Date Night")).toBe(false);
  for (const genre of ["Horror", "War"]) {
    expect(fitsSwipeMood({ ...film, genres: ["Romance", genre] }, "Date Night")).toBe(false);
  }
});

it("restores snoozed films independently of dislikes and passes without reordering the deck", () => {
  const disliked = { ...film, tmdbId: 999992 };
  const passed = { ...film, tmdbId: 999993 };
  const next = { ...film, tmdbId: 999994, runtime: 100 };
  const deck = [film, disliked, passed, next];
  const snoozedKeys = new Set([movieKey(film)]);
  const ratedKeys = new Set([movieKey(disliked)]);
  const skippedKeys = new Set([movieKey(passed)]);

  expect(filterSwipeDeck(deck, null, snoozedKeys, ratedKeys, skippedKeys)).toEqual([next]);
  expect(filterSwipeDeck(deck, "Under 95m", snoozedKeys, ratedKeys, skippedKeys)).toEqual([]);
  expect(filterSwipeDeck(deck, "Under 95m", new Set(), ratedKeys, skippedKeys)).toEqual([film]);
  expect(filterSwipeDeck(deck, null, new Set(), ratedKeys, skippedKeys)).toEqual([film, next]);
  expect(filterSwipeDeck([], null, snoozedKeys, ratedKeys, skippedKeys)).toEqual([]);
});
