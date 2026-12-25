import { afterEach, expect, it, vi } from "vitest";
import { getDiscoveryCandidates, getPersonMovieCredits } from "./tmdb";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("includes deeper Romance pages in the shared discovery pool", async () => {
  vi.stubEnv("TMDB_API_KEY", "unit-test-placeholder");
  const fetchMock = vi.fn(async (url: URL) => {
    const page = Number(url.searchParams.get("page") ?? 1);
    const results = url.searchParams.get("with_genres") === "10749"
      ? [{ id: page, title: `Romance ${page}`, genre_ids: [10749], release_date: "2024-01-01", vote_count: 750 }]
      : [];
    return Response.json({ results });
  });
  vi.stubGlobal("fetch", fetchMock);

  const items = await getDiscoveryCandidates();
  expect(items.map(({ tmdbId, genres }) => [tmdbId, genres])).toEqual([
    [1, ["Romance"]], [2, ["Romance"]], [3, ["Romance"]],
  ]);
  expect(items[0]).toMatchObject({ releaseDate: "2024-01-01", voteCount: 750 });
  const requestCount = fetchMock.mock.calls.length;
  await getDiscoveryCandidates();
  expect(fetchMock).toHaveBeenCalledTimes(requestCount);
});

it("drops real shorts from a person's credits but keeps features Discover mislabels as short", async () => {
  vi.stubEnv("TMDB_API_KEY", "unit-test-placeholder");
  const credit = (id: number) => ({ id, title: `Film ${id}`, job: "Director", vote_count: 500 });
  vi.stubGlobal("fetch", vi.fn(async (url: URL) => {
    if (url.pathname.endsWith("/discover/movie")) return Response.json({ results: [credit(1), credit(2)] });
    if (url.pathname.endsWith("/movie/1")) return Response.json({ runtime: 151 });
    if (url.pathname.endsWith("/movie/2")) return Response.json({ runtime: 12 });
    return Response.json({ name: "A Director", profile_path: null, movie_credits: { crew: [credit(1), credit(2), credit(3)] } });
  }));

  expect((await getPersonMovieCredits(7, 50)).crew.map(({ tmdbId }) => tmdbId)).toEqual([1, 3]);
});
