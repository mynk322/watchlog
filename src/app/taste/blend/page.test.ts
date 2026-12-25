import { createElement } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { DiscoveryMovie } from "@/lib/discovery-types";
import { getDiscoveryCandidates, type TmdbListItem } from "@/lib/tmdb";
import { enrichDiscoveryMetadata } from "@/lib/tmdb-metadata";
import TasteBlendPage from "./page";

vi.mock("@/lib/tmdb", () => ({ getDiscoveryCandidates: vi.fn() }));
vi.mock("@/components/taste-blend", () => ({ TasteBlend: () => null }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("hydrates cached films below the live fetch budget without increasing upstream requests", async () => {
  vi.stubEnv("TMDB_API_KEY", "fixture");
  vi.stubGlobal("React", { createElement });
  const fetch = vi.fn(async () => Response.json({ keywords: { keywords: [{ name: "Mystery" }] } }));
  vi.stubGlobal("fetch", fetch);
  const fresh: TmdbListItem[] = Array.from({ length: 26 }, (_, i) => ({
    tmdbId: 8123400 + i, mediaType: "movie", title: `Candidate ${i}`, releaseYear: null, releaseDate: null,
    posterUrl: null, backdropUrl: null, overview: "", genres: [], runtime: null, voteAverage: 0, popularity: 0,
  }));
  const cached = fresh[25];
  await enrichDiscoveryMetadata([{ ...cached, mediaType: "MOVIE" }]);
  fetch.mockClear();
  vi.mocked(getDiscoveryCandidates).mockResolvedValueOnce(fresh);

  const page = await TasteBlendPage();
  const { catalog } = page.props as { catalog: DiscoveryMovie[] };
  expect(catalog.find(movie => movie.tmdbId === cached.tmdbId)?.keywords).toEqual(["mystery"]);
  expect(catalog.find(movie => movie.tmdbId === fresh[24].tmdbId)?.keywords).toBeUndefined();
  expect(fetch).toHaveBeenCalledTimes(12);
});
