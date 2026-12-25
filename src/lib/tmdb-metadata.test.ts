import { afterEach, expect, it, vi } from "vitest";
import { STARTER_CATALOG } from "./starter-catalog";
import { enrichDiscoveryMetadata, withStarterMetadata } from "./tmdb-metadata";
import type { DiscoveryMovie } from "./discovery-types";

const movie = (tmdbId: number, mediaType: DiscoveryMovie["mediaType"] = "MOVIE"): DiscoveryMovie => ({
  tmdbId, mediaType, title: "A movie", releaseYear: null, posterUrl: null, backdropUrl: null,
  overview: "", genres: [], runtime: null, voteAverage: 0,
});
const mockFetch = (impl: typeof fetch) => {
  vi.stubEnv("TMDB_API_KEY", "fixture");
  const mocked = vi.fn(impl);
  vi.stubGlobal("fetch", mocked);
  return mocked;
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("bundles thematic metadata for every starter identity without fetching", async () => {
  const fetch = mockFetch(async () => { throw new Error("Unexpected fetch"); });
  for (const starter of STARTER_CATALOG) {
    expect(starter.directorIds).toBeInstanceOf(Array);
    expect(starter.castIds).toBeInstanceOf(Array);
    expect(starter.keywords).toBeInstanceOf(Array);
    expect(starter).toHaveProperty("originalLanguage");
  }
  const parasite = withStarterMetadata(movie(496243));
  expect(parasite).toMatchObject({ directorIds: [21684], originalLanguage: "ko" });
  expect(parasite.castIds?.length).toBe(8);
  expect(parasite.keywords).toContain("class differences");
  const input = [parasite, movie(496243), { ...movie(900000), keywords: [] }];
  expect(await enrichDiscoveryMetadata(input)).toEqual(input);
  expect(fetch).not.toHaveBeenCalled();
});

it("normalizes movie and TV metadata, sharing in-flight and cached identities", async () => {
  const fetch = mockFetch(async input => Response.json({
    original_language: "fr",
    credits: { crew: [{ id: 14, job: "Producer" }, { id: 21, job: "Director" }], cast: [{ id: 32, order: 2 }, { id: 31, order: 1 }] },
    keywords: { keywords: [{ name: "  Mystery " }, { name: "mystery" }], results: [{ name: "Crime" }] },
    created_by: String(input).includes("/tv/") ? [{ id: 17 }] : [],
  }));
  const film = movie(900001);
  const tv = movie(900001, "TV");
  const [a, b] = await Promise.all([enrichDiscoveryMetadata([film, tv, film]), enrichDiscoveryMetadata([film])]);
  expect(a).toEqual([
    { ...film, directorIds: [21], castIds: [31, 32], keywords: ["mystery"], originalLanguage: "fr" },
    { ...tv, directorIds: [17], castIds: [31, 32], keywords: ["crime"], originalLanguage: "fr" },
    b[0],
  ]);
  expect(b[0]).toEqual(a[0]);
  expect(await enrichDiscoveryMetadata([film, tv], { maxFetches: 0 })).toEqual(a.slice(0, 2));
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    "https://api.themoviedb.org/3/movie/900001?append_to_response=credits,keywords",
    "https://api.themoviedb.org/3/tv/900001?append_to_response=credits,keywords",
  ]);
});

it("bounds cold fetches and leaves over-budget items unchanged", async () => {
  const fetch = mockFetch(async () => Response.json({}));
  const items = Array.from({ length: 8 }, (_, i) => movie(900010 + i));
  const result = await enrichDiscoveryMetadata(items, { maxFetches: 2 });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(result[0]).toMatchObject({ directorIds: [], castIds: [], keywords: [], originalLanguage: null });
  expect(result.slice(2)).toEqual(items.slice(2));
});

it("degrades to partial metadata on a network failure and pauses subsequent requests", async () => {
  const fetch = mockFetch(async input => {
    if (String(input).includes("900021")) throw new Error("upstream disconnected");
    return Response.json({ original_language: "es" });
  });
  const items = Array.from({ length: 8 }, (_, i) => movie(900020 + i));
  const result = await enrichDiscoveryMetadata(items);
  expect(result[0].originalLanguage).toBe("es");
  expect(result.slice(1)).toEqual(items.slice(1));
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(await enrichDiscoveryMetadata([movie(900029)])).toEqual([movie(900029)]);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("backs off on 429 across calls and bypasses the cache when no key is configured", async () => {
  const now = vi.spyOn(Date, "now");
  now.mockImplementation(() => new Date().getTime() + 10_000);
  try {
    const fetch = mockFetch(async () => new Response(null, { status: 429, headers: { "Retry-After": "120" } }));
    const items = Array.from({ length: 8 }, (_, i) => movie(900030 + i));
    expect(await enrichDiscoveryMetadata(items)).toEqual(items);
    expect(await enrichDiscoveryMetadata([movie(900040)])).toEqual([movie(900040)]);
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.stubEnv("TMDB_API_KEY", undefined);
    const cached = [movie(900001)];
    expect(await enrichDiscoveryMetadata(cached)).toBe(cached);
    expect(fetch).toHaveBeenCalledTimes(1);
  } finally {
    now.mockRestore();
  }
});
