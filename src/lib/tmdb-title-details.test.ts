import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTitleCredits, getDetails } from "./tmdb";

const fetch = vi.fn<typeof globalThis.fetch>();

beforeEach(() => {
  fetch.mockReset();
  vi.stubGlobal("fetch", fetch);
  vi.stubEnv("TMDB_API_KEY", "test-token");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("TMDB title detail payloads", () => {
  it("uses the existing title endpoint for extended details and caches it for an hour", async () => {
    fetch.mockResolvedValueOnce(Response.json({
      id: 42, title: "Film", original_title: "Orijinal", tagline: " A tagline ",
      release_date: "2026-01-23", vote_count: 3, imdb_id: "tt1234", status: "Released",
      production_companies: [{ name: "A studio" }], production_countries: [{ name: "Türkiye" }],
      spoken_languages: [{ english_name: "Turkish", name: "Türkçe" }, { name: "English" }],
      budget: 123, revenue: 456,
    }));
    expect(await getDetails(42, "movie", { watchLink: false })).toMatchObject({
      originalTitle: "Orijinal", tagline: "A tagline", releaseDate: "2026-01-23",
      voteCount: 3, imdbId: "tt1234", status: "Released", studios: ["A studio"],
      countries: ["Türkiye"], languages: ["Turkish", "English"], budget: 123, revenue: 456,
    });
    expect(fetch).toHaveBeenCalledExactlyOnceWith(new URL("https://api.themoviedb.org/3/movie/42"),
      expect.objectContaining({ next: { revalidate: 3600 } }));
  });

  it("requests the IMDb ID in the existing TV details call", async () => {
    fetch.mockResolvedValueOnce(Response.json({ id: 7, name: "Show", external_ids: { imdb_id: "tt1234567" } }));
    expect(await getDetails(7, "tv", { watchLink: false })).toMatchObject({ imdbId: "tt1234567" });
    expect(fetch).toHaveBeenCalledExactlyOnceWith(new URL("https://api.themoviedb.org/3/tv/7?append_to_response=external_ids"),
      expect.objectContaining({ next: { revalidate: 3600 } }));
  });

  it("preserves legacy top billing and delivers up to 24 ordered cast members and grouped crew", async () => {
    fetch.mockResolvedValueOnce(Response.json({
      cast: Array.from({ length: 26 }, (_, i) => ({
        id: 25 - i, order: 25 - i, name: `Actor ${25 - i}`, character: `Character ${25 - i}`,
      })),
      crew: [
        { id: 28, name: "Director", job: "Director" },
        { id: 29, name: "Writer", job: "Writer" },
        { id: 29, name: "Writer", job: "Screenplay" },
        { id: 30, name: "Editor", job: "Editor" },
        { id: 31, name: "Unlisted job", job: "Costume Design" },
      ],
    }));
    const result = await getTitleCredits(42, "movie");
    expect(result.fullCast.map(({ id }) => id)).toEqual(Array.from({ length: 24 }, (_, i) => i));
    expect(result.cast).toEqual(result.fullCast.slice(0, 5));
    expect(result.directors).toMatchObject([{ id: 28, name: "Director" }]);
    expect(result.crew).toEqual([
      { role: "Director", people: [{ id: 28, name: "Director" }] },
      { role: "Writer / Screenplay", people: [{ id: 29, name: "Writer" }] },
      { role: "Editor", people: [{ id: 30, name: "Editor" }] },
    ]);
    expect(fetch).toHaveBeenCalledExactlyOnceWith(new URL("https://api.themoviedb.org/3/movie/42/credits"),
      expect.objectContaining({ next: { revalidate: 3600 } }));
  });

  it("normalizes missing TV details and leaves credits empty on an upstream error", async () => {
    fetch.mockResolvedValueOnce(Response.json({ id: 7, name: "Show", original_name: "Série", first_air_date: "2024-02-03", budget: 0 }));
    fetch.mockResolvedValueOnce(new Response(null, { status: 404 }));

    expect(await getDetails(7, "tv", { watchLink: false })).toMatchObject({
      originalTitle: "Série", releaseDate: "2024-02-03", tagline: null, voteCount: 0,
      imdbId: null, studios: [], countries: [], languages: [], budget: null, revenue: null,
    });
    expect(await getTitleCredits(7, "tv")).toEqual({ cast: [], directors: [], fullCast: [], crew: [] });
  });
});
