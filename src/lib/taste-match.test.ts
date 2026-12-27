import { describe, expect, it } from "vitest";
import type { DiscoveryMovie, TasteAction, TasteEntry } from "./discovery-types";
import { buildTasteMatch, findSimilarVibeMovies } from "./taste-match";

function movie(tmdbId: number, other: Partial<DiscoveryMovie> = {}): DiscoveryMovie {
  return {
    tmdbId, title: `Film ${tmdbId}`, mediaType: "MOVIE", releaseYear: 1997, genres: ["Drama"],
    runtime: 105, voteAverage: 7.8, overview: "", posterUrl: null, backdropUrl: null, ...other,
  };
}

const entry = (movie: DiscoveryMovie, action: TasteAction): TasteEntry => ({ movie, action, updatedAt: "" });

describe("buildTasteMatch", () => {
  it("explains real overlap with a loved title, not the pick itself or a rejection", () => {
    const pick = movie(1, { genres: ["Drama", "Crime", "Mystery"] });
    const entries = [
      entry(pick, "love"), entry(movie(2, { genres: pick.genres }), "dislike"),
      entry(movie(3, { genres: ["Crime"] }), "love"), entry(movie(4, { genres: ["Crime", "Mystery"] }), "love"),
    ];
    expect(buildTasteMatch(pick, entries)).toEqual({
      headline: "Shares Crime with Film 4, which you loved.",
      chips: [{ kind: "genre", label: "Crime" }, { kind: "runtime", label: "Under 2h" }, { kind: "rating", label: "7.8 TMDB" }],
    });
  });

  it("uses factual, non-personalized evidence with no usable taste history", () => {
    expect(buildTasteMatch(movie(1), []).headline).toBe("Rated 7.8/10 on TMDB.");
    const longFilm = movie(1, { runtime: 120, voteAverage: 0 });
    expect(buildTasteMatch(longFilm, [entry(movie(2, { genres: ["Comedy"] }), "love")])).toEqual({
      headline: "Explore drama from the 1990s.",
      chips: [{ kind: "genre", label: "Drama" }, { kind: "era", label: "1990s" }],
    });
    expect(buildTasteMatch(movie(1, { runtime: null, shortRuntime: true, voteAverage: 0 }), []).headline).toBe("A film under two hours.");
    expect(buildTasteMatch(movie(1, { mediaType: "TV" }), []).chips).not.toContainEqual({ kind: "runtime", label: "Under 2h" });
  });

  it("does not invent chips from absent or invalid metadata", () => {
    expect(buildTasteMatch(movie(1, { genres: [], releaseYear: null, voteAverage: NaN, runtime: -1 }), [])).toEqual({
      headline: "Not enough details for a taste match yet.",
      chips: [],
    });
  });
});

describe("findSimilarVibeMovies", () => {
  it("ranks actual genre overlap and primary genre ahead of popularity or unrelated matches", () => {
    const seed = movie(1, { genres: ["Drama", "Mystery"] });
    const secondary = movie(2, { genres: ["Mystery", "Drama"], voteAverage: 9.9 });
    const primary = movie(3, { genres: ["Drama", "Mystery"], voteAverage: 5 });
    const extra = movie(4, { genres: ["Drama", "Mystery", "Comedy"], voteAverage: 10 });
    const unrelated = movie(5, { genres: ["Adventure"], releaseYear: 2020, runtime: 160, voteAverage: 10 });
    expect(findSimilarVibeMovies(seed, [unrelated, extra, secondary, primary], [], { limit: 2 })).toEqual([
      { movie: primary, vibeReason: "Shares Drama and Mystery with Film 1.", chips: [{ kind: "genre", label: "Drama" }, { kind: "genre", label: "Mystery" }, { kind: "era", label: "1990s" }] },
      { movie: secondary, vibeReason: "Shares Drama and Mystery with Film 1.", chips: [{ kind: "genre", label: "Drama" }, { kind: "genre", label: "Mystery" }, { kind: "era", label: "1990s" }] },
    ]);
  });

  it("uses format, era, runtime and rating to order equally overlapping titles", () => {
    const seed = movie(1);
    const films = [
      movie(2, { mediaType: "TV", voteAverage: 10 }), movie(3, { runtime: 128, voteAverage: 10 }),
      movie(4, { releaseYear: 1988, voteAverage: 10 }), movie(5, { voteAverage: 6 }), movie(6, { voteAverage: 7 }),
    ];
    expect(findSimilarVibeMovies(seed, films, []).map(match => match.movie.tmdbId)).toEqual([6, 5, 4, 3, 2]);
  });

  it("excludes the seed, duplicates, dislikes and passes without conflating film and series IDs", () => {
    const seed = movie(1);
    const series = movie(1, { mediaType: "TV" });
    const disliked = movie(2);
    const passed = movie(3);
    const saved = movie(4);
    expect(findSimilarVibeMovies(seed, [seed, disliked, passed, series, saved, saved], [
      entry(disliked, "dislike"), entry(passed, "pass"), entry(saved, "save"),
    ]).map(match => match.movie)).toEqual([saved, series]);
  });

  it("allows a verifiable era or runtime fallback and otherwise yields no match", () => {
    const seed = movie(1, { genres: [] });
    const era = movie(2, { runtime: 160 });
    const pace = movie(3, { releaseYear: 2021, runtime: 110 });
    expect(findSimilarVibeMovies(seed, [pace, era], []).map(match => match.vibeReason)).toEqual([
      "Another film from the 1990s.", "Runs within 5 min of Film 1.",
    ]);
    expect(findSimilarVibeMovies(movie(1, { genres: [], releaseYear: null, runtime: null }), [era, pace], [])).toEqual([]);
    expect(findSimilarVibeMovies(seed, [era], [], { limit: 0 })).toEqual([]);
    expect(findSimilarVibeMovies(seed, [era], [], { limit: NaN })).toEqual([]);
    expect(findSimilarVibeMovies(seed, [], [])).toEqual([]);
  });
});
