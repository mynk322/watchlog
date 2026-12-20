import { afterEach, expect, it, vi } from "vitest";
import { getDetailExtras } from "./tmdb";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("fetches one cached payload and picks the newest official, embeddable YouTube trailer", async () => {
  vi.stubEnv("TMDB_API_KEY", "unit-test-placeholder");
  const fetchMock = vi.fn().mockResolvedValue(Response.json({
    videos: { results: [
      { key: "unofficial1", type: "Trailer", site: "YouTube" },
      { key: "official001", type: "Trailer", site: "YouTube", official: true, published_at: "2020-01-01" },
      { key: "official002", type: "Trailer", site: "YouTube", official: true, published_at: "2021-01-01" },
      { key: "otherhost01", type: "Trailer", site: "Vimeo", official: true, published_at: "2022-01-01" },
      { key: "bad/id00000", type: "Trailer", site: "YouTube", official: true, published_at: "2023-01-01" },
      { key: "teaser00001", type: "Teaser", site: "YouTube", official: true, published_at: "2024-01-01" },
    ] },
    recommendations: { results: [{ id: 2, title: "Another film", media_type: "movie", vote_count: 800 }] },
  }));
  vi.stubGlobal("fetch", fetchMock);
  const result = await getDetailExtras(1, "movie");
  expect(result.trailerId).toBe("official002");
  expect(result.similar[0]).toMatchObject({ tmdbId: 2, mediaType: "MOVIE", voteCount: 800 });
  expect(fetchMock).toHaveBeenCalledOnce();
  const [url, options] = fetchMock.mock.calls[0];
  expect(url.pathname).toBe("/3/movie/1");
  expect(url.searchParams.get("append_to_response")).toBe("videos,recommendations");
  expect(options.next.revalidate).toBe(86_400);
});

it("returns null when there is no trailer and does not request TV recommendations", async () => {
  vi.stubEnv("TMDB_API_KEY", "unit-test-placeholder");
  const fetchMock = vi.fn().mockResolvedValue(Response.json({ videos: { results: [] } }));
  vi.stubGlobal("fetch", fetchMock);
  expect(await getDetailExtras(1, "tv")).toEqual({ trailerId: null, similar: [] });
  expect(fetchMock.mock.calls[0][0].searchParams.get("append_to_response")).toBe("videos");
});
