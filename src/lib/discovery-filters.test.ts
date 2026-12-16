import { describe, expect, it } from "vitest";
import { DEFAULT_DISCOVERY_FILTERS as defaults, discoveryShelf, fitsDiscoveryFilters, isReleasedDiscoveryFilm } from "./discovery-filters";
import { STARTER_CATALOG } from "./starter-catalog";
import { rankDiscovery } from "./discovery-ranking";
import { movieKey, type DiscoveryMovie } from "./discovery-types";
import type { WatchAvailability } from "./watch-providers";

const day = "2026-12-16";
const movie = (tmdbId: number, patch: Partial<DiscoveryMovie> = {}): DiscoveryMovie => ({ ...STARTER_CATALOG[0], tmdbId, releaseYear: 2020, genres: ["Comedy"], popularity: 30, runtime: 90, ...patch });
const included: WatchAvailability = { status: "available", link: null, subscription: [{ id: 8, name: "Netflix" }], free: [], ads: [], rent: [], buy: [] };

describe("discovery session filters", () => {
  it("preserves the default taste order and hard exclusions, without mutating input", () => {
    const taste = [{ movie: STARTER_CATALOG[0], action: "love" as const, updatedAt: day }];
    const ranked = rankDiscovery(STARTER_CATALOG, taste, "For you", day);
    const before = [...ranked];
    expect(discoveryShelf(ranked, defaults, day).items).toEqual(ranked);
    discoveryShelf(ranked, { ...defaults, reach: "gems", tone: "darker" }, day);
    expect(ranked).toEqual(before);
    expect(discoveryShelf(ranked, { ...defaults, mood: "Hidden gems" }, day).items).not.toContain(taste[0].movie);
  });

  it("excludes upcoming films, uncertain current-year releases and TV even in fallback", () => {
    const released = movie(1, { releaseYear: 2026, releaseDate: day });
    const upcoming = movie(2, { releaseDate: "2026-12-17" });
    const unknown = movie(3, { releaseYear: 2026 });
    const tv = movie(4, { mediaType: "TV" });
    const invalid = movie(5, { releaseDate: "2026-02-30" });
    expect(isReleasedDiscoveryFilm(movie(6, { releaseYear: null }), day)).toBe(false);
    expect(discoveryShelf([upcoming, unknown, tv, invalid, released], { ...defaults, mood: "Mind-bending" }, day).items).toEqual([released]);
  });

  it("uses exact runtimes for under 95, not the less-specific short-runtime flag", () => {
    const filters = { ...defaults, length: "Under 95 minutes" as const };
    expect(fitsDiscoveryFilters(movie(1, { runtime: 94 }), filters)).toBe(true);
    for (const runtime of [0, 95, 119, null]) expect(fitsDiscoveryFilters(movie(2, { runtime, shortRuntime: true }), filters)).toBe(false);
    const short = discoveryShelf(STARTER_CATALOG, filters, day);
    expect(short.fallback).toBeNull();
    expect(short.items.length).toBeGreaterThan(6);
    expect(short.items.every(m => m.runtime !== null && m.runtime > 0 && m.runtime < 95)).toBe(true);
  });

  it("changes the live order for both tuning directions and retains taste order on ties", () => {
    const comedy = movie(1, { popularity: 20 });
    const horror = movie(2, { genres: ["Horror"], popularity: 100 });
    const unknown = movie(3, { popularity: undefined });
    const tied = movie(4, { popularity: 20 });
    const ranked = [horror, unknown, comedy, tied];
    expect(discoveryShelf(ranked, { ...defaults, reach: "gems" }, day).items).toEqual([comedy, tied, horror, unknown]);
    expect(discoveryShelf(ranked, { ...defaults, reach: "mainstream" }, day).items[0]).toBe(horror);
    expect(discoveryShelf(ranked, { ...defaults, tone: "lighter" }, day).items).toEqual([unknown, comedy, tied, horror]);
    expect(discoveryShelf([comedy, horror], { ...defaults, tone: "darker" }, day).items[0]).toBe(horror);
    expect(fitsDiscoveryFilters(unknown, { ...defaults, mood: "Hidden gems" })).toBe(false);
    expect(fitsDiscoveryFilters(movie(5, { genres: ["Comedy", "Horror"] }), { ...defaults, mood: "Comfort watch" })).toBe(false);
    expect(fitsDiscoveryFilters(movie(6, { genres: ["Animation", "Fantasy", "Family"] }), { ...defaults, mood: "Mind-bending" })).toBe(false);
  });

  it("layers service constraints after tuning, and labels relaxed mood or service fallbacks", () => {
    const a = movie(1), b = movie(2, { genres: ["Mystery"], popularity: 1 });
    const availability = { [movieKey(a)]: included };
    expect(discoveryShelf([a, b], { ...defaults, reach: "gems" }, day, availability, [8], false).items).toEqual([a, b]);
    expect(discoveryShelf([a, b], { ...defaults, mood: "Mind-bending" }, day, availability, [8], true)).toMatchObject({ items: [a], fallback: "filters", matchingCount: 0 });
    expect(discoveryShelf([a, b], defaults, day, {}, [8], true)).toMatchObject({ items: [a, b], fallback: "services", matchingCount: 0 });
    const long = movie(3, { runtime: 150 });
    expect(discoveryShelf([long, a], { ...defaults, length: "Under 95 minutes" }, day, {}, [8], true)).toMatchObject({ items: [a], fallback: "services" });
    expect(discoveryShelf([long], { ...defaults, length: "Under 95 minutes" }, day, {}, [8], true)).toMatchObject({ items: [long], fallback: "services-and-filters" });
    expect(discoveryShelf([a], defaults, day).items).toEqual([a]);
    expect(discoveryShelf([], defaults, day).items).toEqual([]);
  });

  it("keeps every mood/time combination populated with honest fallbacks for guests", () => {
    for (const mood of ["For you", "Comfort watch", "Mind-bending", "On the edge", "Hidden gems"] as const) {
      for (const length of ["Any length", "Under 95 minutes", "Under 2 hours"] as const) {
        const shelf = discoveryShelf(STARTER_CATALOG, { ...defaults, mood, length }, day);
        expect(shelf.items.length).toBeGreaterThan(0);
        expect(shelf.items.every(m => isReleasedDiscoveryFilm(m, day))).toBe(true);
        if (!shelf.fallback) expect(shelf.items.every(m => fitsDiscoveryFilters(m, { ...defaults, mood, length }))).toBe(true);
      }
    }
  });

  it("requires a modest, known audience for gems, not merely low current popularity", () => {
    const filters = { ...defaults, mood: "Hidden gems" as const };
    expect(fitsDiscoveryFilters(movie(1, { popularity: 3, voteCount: 500, voteAverage: 7.4 }), filters)).toBe(true);
    // Merged feeds retain a separate fresh rating paired with the fresh vote count.
    expect(fitsDiscoveryFilters(movie(1, { popularity: 3, voteCount: 500, voteAverage: 7.4, dailyVoteAverage: 6.8 }), filters)).toBe(false);
    expect(fitsDiscoveryFilters(movie(1, { popularity: 3, voteCount: 500, voteAverage: 6.8, dailyVoteAverage: 7.4 }), filters)).toBe(true);
    for (const voteCount of [undefined, 0, 99, 1501, 12000]) {
      expect(fitsDiscoveryFilters(movie(2, { popularity: 3, voteCount, voteAverage: 7.4 }), filters)).toBe(false);
    }
    expect(fitsDiscoveryFilters(movie(3, { popularity: 20, voteCount: 500, voteAverage: 7.4 }), filters)).toBe(false);
    const shelf = discoveryShelf(STARTER_CATALOG, filters, day);
    expect(shelf.fallback).toBeNull();
    for (const title of ["Zombieland", "A Quiet Place"]) expect(shelf.items.map(m => m.title)).not.toContain(title);
    expect(shelf.items.length).toBeGreaterThanOrEqual(4);
    expect(discoveryShelf(STARTER_CATALOG, { ...filters, length: "Under 95 minutes" }, day).fallback).toBeNull();
  });
});
