import { expect, it, vi } from "vitest";
import { fitsMood } from "@/lib/discovery-ranking";
import { STARTER_CATALOG } from "@/lib/starter-catalog";
import { getDiscoveryCandidates } from "@/lib/tmdb";
import type { DiscoveryMovie } from "@/lib/discovery-types";
import { DiscoveryPage } from "./discovery-page";
import { createElement } from "react";

vi.mock("@clerk/nextjs/server", () => ({ auth: async () => ({ userId: null }) }));
vi.mock("@/lib/app-mode", () => ({ authConfigured: () => false }));
vi.mock("@/lib/tmdb", () => ({ getDiscoveryCandidates: vi.fn() }));
vi.mock("@/lib/trending", () => ({ getTrendingItems: async () => [] }));
vi.mock("./discovery-workspace", () => ({ DiscoveryWorkspace: () => null }));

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
