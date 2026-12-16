import { describe, expect, it } from "vitest";
import { movieShareUrl, sharedFilm, tasteInvite, WATCHLOG_SHARE_URL } from "./share-links";
import type { DiscoveryMovie } from "./discovery-types";

const movie: DiscoveryMovie = { tmdbId: 27205, mediaType: "MOVIE", title: "A film & its sequel?", releaseYear: 2010, genres: ["Science Fiction"], posterUrl: null, backdropUrl: null, overview: "", runtime: 148, voteAverage: 8.4 };

describe("public sharing boundary", () => {
  it("links to a guest film, not an external database or a private title row", () => {
    const privateRow = { ...movie, id: "private-library-row", userId: "private-account", rating: 4.5 };
    const url = new URL(movieShareUrl(privateRow));
    expect(url.origin + url.pathname).toBe(WATCHLOG_SHARE_URL);
    expect(sharedFilm(url.searchParams)).toEqual({ key: "27205:MOVIE", query: movie.title });
    expect(url.toString()).not.toContain("private");
    expect([...url.searchParams.keys()]).toEqual(["film", "q"]);
  });
  it("supports series and preserves Unicode without putting taste in the URL", () => {
    const url = new URL(movieShareUrl({ ...movie, mediaType: "TV", title: "暗黒 · café" }));
    expect(sharedFilm(url.searchParams)).toEqual({ key: "27205:TV", query: "暗黒 · café" });
  });
  it.each(["0:MOVIE", "-1:MOVIE", "12:PERSON", "12:MOVIE<script>", "12345678901:TV", ""])('ignores malformed film key "%s"', key => {
    expect(sharedFilm(new URLSearchParams({ film: key }))).toBeNull();
  });
  it("bounds title search and accepts ID-only links", () => {
    expect(sharedFilm(new URLSearchParams({ film: "12:MOVIE" }))).toEqual({ key: "12:MOVIE", query: "" });
    expect(new URL(movieShareUrl({ ...movie, title: "x".repeat(300) })).searchParams.get("q")).toHaveLength(160);
  });
  it("shares only the previewed six public favourites and three genres", () => {
    const movies = Array.from({ length: 7 }, (_, index) => ({ ...movie, title: `Film ${index + 1}`, userId: "private-account" }));
    const invite = tasteInvite(movies, ["Drama", "Comedy", "Mystery", "Horror"]);
    expect(invite).toContain("Film 6");
    expect(invite).not.toMatch(/Film 7|Horror|private-account/);
    expect(invite).toContain(WATCHLOG_SHARE_URL);
  });
});
