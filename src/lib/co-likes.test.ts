import { describe, expect, it, vi } from "vitest";
import { buildCoLikeIndex, type Like } from "./co-likes";
import { getListItemDetails } from "./tmdb";
import { isDailyPickEligible } from "./daily-drop";

vi.mock("./prisma", () => ({ prisma: {} }));
vi.mock("./tmdb", () => ({ getListItemDetails: vi.fn() }));

const like = (userId: string, tmdbId: number, mediaType: Like["mediaType"] = "MOVIE"): Like => ({
  userId, tmdbId, mediaType, title: `Title ${tmdbId}`, posterUrl: null, backdropUrl: null,
  overview: null, voteAverage: null, genres: [], runtime: null, releaseYear: null,
});

describe("co-like candidates", () => {
  it("requires three distinct peers other than the viewer and keys titles by media type", async () => {
    const index = buildCoLikeIndex([
      ...["a", "b", "c"].flatMap((id) => [like(id, 1), like(id, 2), like(id, 1, "TV")]),
      like("b", 3), like("c", 3), like("viewer", 1), like("viewer", 3),
      like("a", 1),
    ]);
    const titles = await index.candidates("viewer", [{ tmdbId: 1, mediaType: "MOVIE", rating: 5 }]);
    expect(titles.map(({ tmdbId, mediaType }) => [tmdbId, mediaType])).toEqual([[1, "TV"], [2, "MOVIE"]]);
    expect(titles[0]).not.toHaveProperty("userId");
    expect(titles[0].coLikeScore).toBe(1);
  });

  it("counts swipe likes without double counting library ratings and resolves swipe-only metadata from TMDB", async () => {
    vi.mocked(getListItemDetails).mockResolvedValue({
      ...like("unused", 2), mediaType: "movie", title: "Canonical title",
      releaseYear: 2020, releaseDate: "2020-01-01", voteCount: 1500, overview: "", voteAverage: 7, popularity: 0,
    });
    const peers = ["a", "b", "c"].flatMap((userId) => [1, 2].map((tmdbId) => ({ userId, tmdbId, mediaType: "MOVIE" as const })));
    const index = buildCoLikeIndex([like("a", 1), like("b", 1)], peers);
    const seeds = [{ tmdbId: 1, mediaType: "MOVIE" as const, rating: 4 }];
    expect(index.peerCount).toBe(3);
    const candidates = await index.candidates("viewer", seeds);
    expect(candidates).toMatchObject([{ tmdbId: 2, title: "Canonical title", coLikeScore: 1, releaseDate: "2020-01-01", voteCount: 1500 }]);
    expect(isDailyPickEligible(candidates[0], "2026-12-16")).toBe(true);
    expect(await index.candidates("c", seeds)).toEqual([]);
    expect(getListItemDetails).toHaveBeenCalledExactlyOnceWith(2, "movie");
  });
});
