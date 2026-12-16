import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/tmdb", () => ({ getListItemDetails: vi.fn() }));
import { getListItemDetails } from "./tmdb";
import { resolveSharedFilm } from "./shared-film";
import type { DiscoveryMovie } from "./discovery-types";

const movie: DiscoveryMovie = { tmdbId: 12, mediaType: "MOVIE", title: "Home", releaseYear: 2015, posterUrl: null, backdropUrl: null, overview: "", genres: ["Drama"], runtime: 95, voteAverage: 7 };
const details = vi.mocked(getListItemDetails);
beforeEach(() => { vi.stubEnv("TMDB_API_KEY", "unit-test-only"); details.mockReset(); });
afterEach(() => vi.unstubAllEnvs());

describe("shared film identity", () => {
  it("resolves an out-of-catalogue film by ID even if title search would omit it", async () => {
    details.mockResolvedValue({ ...movie, mediaType: "movie", releaseDate: null, popularity: 1 });
    expect(await resolveSharedFilm("12:MOVIE", [])).toMatchObject(movie);
    expect(details).toHaveBeenCalledWith(12, "movie");
  });
  it("uses the correct series endpoint", async () => {
    details.mockResolvedValue({ ...movie, mediaType: "tv", releaseDate: null, popularity: 1 });
    expect((await resolveSharedFilm("12:TV", []))?.mediaType).toBe("TV");
    expect(details).toHaveBeenCalledWith(12, "tv");
  });
  it("does not need a live service for starter films or ordinary visits", async () => {
    vi.stubEnv("TMDB_API_KEY", "");
    expect(await resolveSharedFilm("12:MOVIE", [movie])).toBe(movie);
    expect(await resolveSharedFilm(undefined, [])).toBeNull();
    expect(details).not.toHaveBeenCalled();
  });
  it("rejects malformed keys and safely falls back during an upstream outage", async () => {
    expect(await resolveSharedFilm("12:PERSON", [])).toBeNull();
    expect(details).not.toHaveBeenCalled();
    details.mockRejectedValue(new Error("unavailable"));
    expect(await resolveSharedFilm("12:MOVIE", [])).toBeNull();
  });
});
