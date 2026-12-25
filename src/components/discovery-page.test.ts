import { expect, it, vi } from "vitest";
import { fitsMood } from "@/lib/discovery-ranking";
import { STARTER_CATALOG } from "@/lib/starter-catalog";
import { getDiscoveryCandidates } from "@/lib/tmdb";
import { getTrendingItems } from "@/lib/trending";
import type { DiscoveryMovie } from "@/lib/discovery-types";
import { DiscoveryPage } from "./discovery-page";
import { createElement } from "react";
import { isDailyPickEligible } from "@/lib/daily-drop";

vi.mock("@clerk/nextjs/server", () => ({ auth: async () => ({ userId: null }) }));
vi.mock("@/lib/app-mode", async importOriginal => ({ ...await importOriginal<typeof import("@/lib/app-mode")>(), authConfigured: () => false }));
vi.mock("@/lib/tmdb", () => ({ getDiscoveryCandidates: vi.fn() }));
vi.mock("@/lib/trending", () => ({ getTrendingItems: vi.fn().mockResolvedValue([]) }));
vi.mock("./discovery-workspace", () => ({ DiscoveryWorkspace: () => null }));

it("pairs the daily rating with its vote sample without changing the shelf's rating", async () => {
  vi.stubEnv("DATABASE_URL", "unused-fixture");
  vi.stubEnv("TMDB_API_KEY", "unused-fixture");
  vi.stubGlobal("React", { createElement });
  try {
    const movie = { ...STARTER_CATALOG[0], tmdbId: 999984, releaseYear: 2020, voteAverage: 8.5 };
    vi.mocked(getTrendingItems).mockResolvedValueOnce([{ ...movie, id: "cached", fetchedAt: new Date() }]);
    vi.mocked(getDiscoveryCandidates).mockResolvedValueOnce([{
      ...movie, mediaType: "movie", releaseDate: "2020-01-01", voteAverage: 6, voteCount: 5000, popularity: 100,
    }]);
    const page = await DiscoveryPage({});
    const { catalog } = page.props as { catalog: DiscoveryMovie[] };
    const merged = catalog.find(({ tmdbId }) => tmdbId === movie.tmdbId)!;
    expect(merged).toMatchObject({ voteAverage: 8.5, dailyVoteAverage: 6, voteCount: 5000 });
    expect(isDailyPickEligible(merged, "2026-12-16")).toBe(false);
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});

it("preserves starter genres and runtime when the same film only appears in wider results", async () => {
  vi.stubEnv("DATABASE_URL", "unused-fixture");
  vi.stubEnv("TMDB_API_KEY", "unused-fixture");
  vi.stubGlobal("React", { createElement });
  try {
    const starter = STARTER_CATALOG.find(({ runtime }) => runtime !== null && runtime < 120)!;
    vi.mocked(getDiscoveryCandidates).mockResolvedValue([{
      ...starter, title: "Live title", mediaType: "movie", releaseDate: null, runtime: null, genres: [], popularity: 100,
    }]);
    const page = await DiscoveryPage({});
    const { catalog } = page.props as { catalog: DiscoveryMovie[] };
    const matches = catalog.filter(({ tmdbId }) => tmdbId === starter.tmdbId);
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ title: "Live title", genres: starter.genres, runtime: starter.runtime });
    expect(fitsMood(matches[0], "Under 2 hours")).toBe(true);
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});

it("preserves the source flag when a trending title gets its popularity from wider results", async () => {
  vi.stubEnv("DATABASE_URL", "unused-fixture");
  vi.stubEnv("TMDB_API_KEY", "unused-fixture");
  vi.stubGlobal("React", { createElement });
  try {
    const starter = STARTER_CATALOG[0];
    vi.mocked(getTrendingItems).mockResolvedValueOnce([{ ...starter, id: "trend", fetchedAt: new Date() }]);
    vi.mocked(getDiscoveryCandidates).mockResolvedValueOnce([{
      ...starter, mediaType: "movie", releaseDate: "2014-01-01", voteCount: 5000, popularity: 100, livePopularity: true,
    }]);
    const page = await DiscoveryPage({});
    const { catalog } = page.props as { catalog: DiscoveryMovie[] };
    expect(catalog.find(({ tmdbId }) => tmdbId === starter.tmdbId)).toMatchObject({
      popularity: 100, livePopularity: true, releaseDate: "2014-01-01", voteCount: 5000,
    });
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});

it("retains bundled metadata for starter overlaps and enriches live-only candidates", async () => {
  vi.stubEnv("DATABASE_URL", "unused-fixture");
  vi.stubEnv("TMDB_API_KEY", "unused-fixture");
  vi.stubGlobal("React", { createElement });
  const fetch = vi.fn(async () => Response.json({ original_language: "fr", keywords: { keywords: [{ name: "mystery" }] } }));
  vi.stubGlobal("fetch", fetch);
  try {
    const [primary, broad] = STARTER_CATALOG;
    const raw = (movie: DiscoveryMovie) => ({
      ...movie, directorIds: undefined, castIds: undefined, keywords: undefined, originalLanguage: undefined,
    });
    vi.mocked(getTrendingItems).mockResolvedValueOnce([{ ...raw(primary), id: "trend", fetchedAt: new Date() }]);
    const liveId = 999983;
    vi.mocked(getDiscoveryCandidates).mockResolvedValueOnce([
      { ...raw(broad), mediaType: "movie", releaseDate: null, popularity: 100 },
      { ...raw(broad), tmdbId: liveId, mediaType: "movie", releaseDate: null, popularity: 100 },
    ]);
    const page = await DiscoveryPage({});
    const { catalog } = page.props as { catalog: DiscoveryMovie[] };
    for (const { tmdbId, directorIds, castIds, keywords, originalLanguage } of [primary, broad]) {
      expect(catalog.find(movie => movie.tmdbId === tmdbId)).toMatchObject({ directorIds, castIds, keywords, originalLanguage });
    }
    expect(catalog.find(movie => movie.tmdbId === liveId)).toMatchObject({ keywords: ["mystery"], originalLanguage: "fr" });
    expect(fetch).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(`/movie/${liveId}?`), expect.anything());
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});
