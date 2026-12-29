import { describe, expect, it } from "vitest";
import { STARTER_CATALOG } from "./starter-catalog";
import {
  describeDoubleFeature,
  doubleFeatureUrl,
  formatDoubleFeatureRuntime,
  formatDuration,
  generateDoubleFeatures,
  parseDoubleFeatureParams,
  resolveDoubleFeaturePair,
} from "./double-feature";
import type { DiscoveryMovie } from "./discovery-types";

const findById = (id: number) => STARTER_CATALOG.find(m => m.tmdbId === id)!;

describe("Double-Feature pairing engine", () => {
  it("pairs iconic auteur films with a director connection and exact total runtime", () => {
    const whiplash = findById(244786);
    const pairings = generateDoubleFeatures(whiplash, STARTER_CATALOG, { day: "2026-12-20", limit: 5 });
    expect(pairings.length).toBeGreaterThanOrEqual(3);
    expect(pairings[0].second.tmdbId).toBe(313369); // La La Land (Damien Chazelle)
    expect(pairings[0].connectionType).toBe("director");
    expect(pairings[0].director).toBe("Damien Chazelle");
    expect(pairings[0].totalRuntimeMinutes).toBe(107 + 128);
    expect(pairings[0].runtimeLabel).toBe("3h 55m total");
  });

  it("pairs Nolan sci-fi/mind-benders cleanly and never pairs a film with itself", () => {
    const interstellar = findById(157336);
    const pairings = generateDoubleFeatures(interstellar, STARTER_CATALOG, { day: "2026-12-20", limit: 5 });
    expect(pairings.every(p => p.second.tmdbId !== interstellar.tmdbId)).toBe(true);
    expect([27205, 1124, 329865]).toContain(pairings[0].second.tmdbId);
    expect(pairings[0].connectionReason.length).toBeGreaterThan(20);
  });

  it("works for arbitrary non-starter films without inventing runtimes", () => {
    const custom: DiscoveryMovie = {
      tmdbId: 9999991,
      mediaType: "MOVIE",
      title: "Midnight Jazz in Tokyo",
      releaseYear: 2024,
      posterUrl: null,
      backdropUrl: null,
      overview: "A young pianist chases obsession and perfection through late-night jazz clubs.",
      genres: ["Drama", "Music"],
      runtime: null,
      voteAverage: 8.1,
    };
    const pairings = generateDoubleFeatures(custom, STARTER_CATALOG, { day: "2026-12-20", limit: 3 });
    expect(pairings).toHaveLength(3);
    expect(pairings[0].totalRuntimeMinutes).toBeNull();
    expect(pairings[0].runtimeLabel).toMatch(/Feature \+ /);
  });

  it("formats durations and missing runtimes honestly", () => {
    expect(formatDuration(95)).toBe("1h 35m");
    expect(formatDuration(120)).toBe("2h");
    expect(formatDuration(45)).toBe("45m");
    expect(formatDoubleFeatureRuntime({ runtime: 130 }, { runtime: 110 })).toEqual({
      totalRuntimeMinutes: 240,
      runtimeLabel: "4h total",
    });
    expect(formatDoubleFeatureRuntime({ runtime: null }, { runtime: null })).toEqual({
      totalRuntimeMinutes: null,
      runtimeLabel: "Double feature",
    });
  });

  it("is deterministic for the same anchor and catalog", () => {
    const parasite = findById(496243);
    const first = generateDoubleFeatures(parasite, STARTER_CATALOG, { day: "2026-12-20" });
    const second = generateDoubleFeatures(parasite, STARTER_CATALOG, { day: "2026-12-20" });
    expect(first.map(p => p.second.tmdbId)).toEqual(second.map(p => p.second.tmdbId));
  });
});

describe("Double-Feature share links", () => {
  it("encodes starter pairs compactly without redundant fallback titles and round-trips", () => {
    const a = findById(157336);
    const b = findById(329865);
    const url = new URL(doubleFeatureUrl(a, b));
    expect(url.pathname).toBe("/double-feature");
    expect(url.searchParams.get("a")).toBe("157336:MOVIE");
    expect(url.searchParams.get("b")).toBe("329865:MOVIE");
    expect(url.searchParams.get("at")).toBeNull();
    expect(url.searchParams.get("bt")).toBeNull();

    const parsed = parseDoubleFeatureParams(url.searchParams)!;
    expect(parsed).not.toBeNull();
    const resolved = resolveDoubleFeaturePair(parsed, STARTER_CATALOG);
    expect(resolved.first.title).toBe("Interstellar");
    expect(resolved.second.title).toBe("Arrival");
    expect(resolved.totalRuntimeMinutes).toBe(169 + 116);
  });

  it("includes sanitized fallback titles for non-starter films", () => {
    const custom: DiscoveryMovie = {
      tmdbId: 8888888,
      mediaType: "MOVIE",
      title: "  Secret\u0000 Night\nFilm  ",
      releaseYear: 2023,
      posterUrl: null,
      backdropUrl: null,
      overview: "",
      genres: ["Thriller"],
      runtime: 105,
      voteAverage: 7.5,
    };
    const b = findById(496243);
    const url = new URL(doubleFeatureUrl(custom, b));
    expect(url.searchParams.get("at")).toBe("Secret Night Film");
    expect(url.searchParams.get("bt")).toBeNull();

    const parsed = parseDoubleFeatureParams(url.searchParams)!;
    const resolved = resolveDoubleFeaturePair(parsed, STARTER_CATALOG);
    expect(resolved.first.title).toBe("Secret Night Film");
    expect(resolved.second.title).toBe("Parasite");
  });

  it("rejects missing, invalid, or duplicate film keys", () => {
    expect(parseDoubleFeatureParams(new URLSearchParams(""))).toBeNull();
    expect(parseDoubleFeatureParams(new URLSearchParams("a=157336:MOVIE"))).toBeNull();
    expect(parseDoubleFeatureParams(new URLSearchParams("a=157336:MOVIE&b=157336:MOVIE"))).toBeNull();
    expect(parseDoubleFeatureParams(new URLSearchParams("a=0:MOVIE&b=329865:MOVIE"))).toBeNull();
    expect(parseDoubleFeatureParams(new URLSearchParams("a=157336:PERSON&b=329865:MOVIE"))).toBeNull();
  });

  it("describes arbitrary pairs cleanly", () => {
    const pairing = describeDoubleFeature(findById(496243), findById(210577));
    expect(pairing.sharedGenres).toContain("Thriller");
    expect(pairing.runtimeLabel).toBe("4h 42m total");
  });
});
