import { describe, expect, it, vi } from "vitest";
import { buildCoLikeIndex, type Like } from "./co-likes";

vi.mock("./prisma", () => ({ prisma: {} }));

const like = (userId: string, tmdbId: number, mediaType: Like["mediaType"] = "MOVIE"): Like => ({
  userId, tmdbId, mediaType, title: `Title ${tmdbId}`, posterUrl: null, backdropUrl: null,
  overview: null, voteAverage: null, genres: [], runtime: null, releaseYear: null,
});

describe("co-like candidates", () => {
  it("requires three distinct peers other than the viewer and keys titles by media type", () => {
    const index = buildCoLikeIndex([
      ...["a", "b", "c"].flatMap((id) => [like(id, 1), like(id, 2), like(id, 1, "TV")]),
      like("b", 3), like("c", 3), like("viewer", 1), like("viewer", 3),
      like("a", 1),
    ]);
    const titles = index.candidates("viewer", [{ tmdbId: 1, mediaType: "MOVIE", rating: 5 }]);
    expect(titles.map(({ tmdbId, mediaType }) => [tmdbId, mediaType])).toEqual([[1, "TV"], [2, "MOVIE"]]);
    expect(titles[0]).not.toHaveProperty("userId");
    expect(titles[0].coLikeScore).toBe(1);
  });
});
