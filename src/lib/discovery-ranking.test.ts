import { describe, expect, it } from "vitest";
import { fitsMood, rankDiscovery, recommendationReason } from "./discovery-ranking";
import type { DiscoveryMovie, TasteEntry } from "./discovery-types";

const day = "2026-07-16";
function movie(tmdbId: number, genres: string[], popularity = 20): DiscoveryMovie {
  return {
    tmdbId, title: `Movie ${tmdbId}`, mediaType: "MOVIE", genres, popularity, releaseYear: 2020,
    runtime: null, voteAverage: 7, overview: "", posterUrl: null, backdropUrl: null,
  };
}
const feedback = (title: DiscoveryMovie, action: TasteEntry["action"]): TasteEntry => ({ movie: title, action, updatedAt: day });

describe("rankDiscovery", () => {
  it("uses unseen titles in the mood, without recycling skips or treating them as dislikes", () => {
    const skipped = movie(1, ["Animation"]);
    const liked = movie(2, ["Animation"]);
    const unseen = movie(3, ["Animation"]);
    const outside = movie(4, ["Horror"], 10000);
    expect(rankDiscovery([skipped, liked, unseen, outside, unseen], [feedback(skipped, "pass"), feedback(liked, "love")], "Feel-good", day))
      .toEqual([unseen]);
    expect(recommendationReason(unseen, [feedback(skipped, "pass"), feedback(liked, "love")]))
      .toBe("Because you loved Movie 2 · Animation");
  });

  it("uses both preference directions while capping the prior and maintaining hard exclusions", () => {
    const liked = movie(1, ["Horror"]);
    const disliked = movie(2, ["Action"]);
    const horror = movie(3, ["Horror"], 110);
    const blockbuster = movie(4, ["Action"], 10000);
    const saved = movie(5, ["Horror"], 10000);
    expect(rankDiscovery([liked, disliked, horror, blockbuster, saved],
      [feedback(liked, "love"), feedback(disliked, "dislike"), feedback(saved, "save")], "For you", day))
      .toEqual([horror, blockbuster]);
  });

  it("rotates near ties by UTC day without displacing a clear favorite", () => {
    const head = movie(500, ["Horror"], 500);
    const catalog = [head, ...Array.from({ length: 15 }, (_, i) => movie(i + 1, ["Comedy"]))];
    const first = rankDiscovery(catalog, [], "For you", day);
    const second = rankDiscovery(catalog, [], "For you", "2026-07-17");
    expect(first[0]).toBe(head);
    expect(second[0]).toBe(head);
    expect(second.slice(1, 7)).not.toEqual(first.slice(1, 7));
    expect(rankDiscovery(catalog, [], "For you", day)).toEqual(first);
  });

  it("leans on popularity without likes, then lets TMDB affinity break ties as evidence grows", () => {
    const popular = movie(1, ["Drama"], 100);
    const related = { ...movie(2, ["Drama"], 65), tmdbAffinity: 1 };
    const likes = Array.from({ length: 20 }, (_, i) => feedback(movie(i + 10, ["Drama"]), "love"));
    const catalog = [related, popular];
    expect(rankDiscovery(catalog, [], "For you", day)[0]).toBe(popular);
    expect(rankDiscovery(catalog, likes, "For you", day)[0]).toBe(related);
  });

  it("does not let stale editorial popularity crowd out fresh candidates", () => {
    const editorial = movie(1, ["Drama"], 190);
    const fresh = { ...movie(2, ["Drama"], 60), livePopularity: true as const };
    expect(rankDiscovery([editorial, fresh], [], "For you", day)[0]).toBe(fresh);
    expect(rankDiscovery([editorial, movie(2, ["Drama"], 60)], [], "For you", day)[0]).toBe(editorial);
  });

  it("uses the cold blend when a mood hides all co-like candidates", () => {
    const editorial = movie(1, ["Comedy"], 190);
    const fresh = { ...movie(2, ["Comedy"], 60), livePopularity: true as const };
    const coLike = { ...movie(3, ["Horror"], 100), coLikeScore: 1 };
    expect(rankDiscovery([editorial, fresh, coLike], [], "Feel-good", day)[0]).toBe(fresh);
  });

  it("reserves only one top-three slot for a clear taste, even beyond the reranking band", () => {
    const popular = Array.from({ length: 12 }, (_, i) => movie(i + 1, ["Comedy"], 180));
    const horror = movie(20, ["Horror"], 1);
    const love = feedback(movie(21, ["Horror"]), "love");
    const pass = feedback(movie(22, ["Comedy"]), "pass");
    const catalog = [...popular, horror, pass.movie];
    const narrowed = rankDiscovery(catalog, [love, pass], "For you", day);
    expect(narrowed.slice(0, 2)).toEqual(rankDiscovery(popular, [love, pass], "For you", day).slice(0, 2));
    expect(narrowed[2]).toBe(horror);
    expect(narrowed).not.toContain(pass.movie);
    expect(rankDiscovery(catalog, [love, pass], "Feel-good", day)).not.toContain(horror);
    const ambiguous = feedback(movie(21, ["Horror", "Drama"]), "love");
    expect(rankDiscovery(catalog, [ambiguous, pass], "For you", day).slice(0, 3)).not.toContain(horror);
  });

  it("accepts a short-runtime filter result without inventing an exact runtime", () => {
    const title = { ...movie(1, []), shortRuntime: true };
    expect(fitsMood(title, "Under 2 hours")).toBe(true);
    expect(fitsMood({ ...title, runtime: 120 }, "Under 2 hours")).toBe(false);
    expect(fitsMood(movie(2, []), "Under 2 hours")).toBe(false);
  });

  it("boosts candidates matching director, cast, keywords, language, and runtime when metadata is present", () => {
    const loved = {
      ...movie(100, ["Drama"], 50),
      directorIds: [701],
      castIds: [801, 802],
      keywords: ["slow burn", "paris"],
      originalLanguage: "fr",
      runtime: 96,
    };
    const popular = {
      ...movie(1, ["Drama"], 180),
      directorIds: [999],
      castIds: [998],
      keywords: ["blockbuster"],
      originalLanguage: "en",
      runtime: 165,
    };
    const match = {
      ...movie(2, ["Drama"], 40),
      directorIds: [701],
      castIds: [801],
      keywords: ["slow burn", "paris"],
      originalLanguage: "fr",
      runtime: 98,
    };
    expect(rankDiscovery([popular, match], [feedback(loved, "love")], "For you", day)[0]).toBe(match);
    const plainPopular = movie(1, ["Drama"], 180);
    const plainMatch = movie(2, ["Drama"], 40);
    expect(rankDiscovery([plainPopular, plainMatch], [feedback(movie(100, ["Drama"], 50), "love")], "For you", day)[0]).toBe(plainPopular);
  });

  it("ignores TV episode runtimes when computing film runtime affinity", () => {
    const tvShow = { ...movie(200, ["Drama"], 50), mediaType: "TV" as const, runtime: 22 };
    const shortFilm = { ...movie(1, ["Drama"], 90), runtime: 60 };
    const featureFilm = { ...movie(2, ["Drama"], 140), runtime: 130 };
    expect(rankDiscovery([shortFilm, featureFilm], [feedback(tvShow, "love")], "For you", day)[0]).toBe(featureFilm);
    expect(rankDiscovery([shortFilm, featureFilm], [feedback(tvShow, "love")], "For you", day))
      .toEqual(rankDiscovery([shortFilm, featureFilm], [feedback({ ...tvShow, runtime: null }, "love")], "For you", day));
  });
});

describe("recommendationReason", () => {
  const pick = movie(99, ["Drama", "Comedy"]);
  const logged = (id: number, genres: string[], reaction: "liked" | "loved", updatedAt = day): TasteEntry => ({
    ...feedback(movie(id, genres), "love"), updatedAt,
    watchLog: { reaction, loggedAt: updatedAt, note: "" },
  });

  it("uses the actual reaction and most distinct shared genres", () => {
    expect(recommendationReason(pick, [
      logged(1, ["Drama", "Drama"], "loved"),
      logged(2, ["Comedy", "Drama"], "liked"),
      feedback(movie(3, ["Drama", "Comedy"]), "save"),
    ])).toBe("Because you liked Movie 2 · Comedy");
  });

  it("resolves ties by reaction, recency and movie ID, independent of input order", () => {
    const entries = [
      logged(1, ["Drama"], "liked", "2026-07-17"),
      logged(2, ["Drama"], "loved", "2026-07-15"),
      logged(5, ["Drama"], "loved", "2026-07-16T00:30:00+01:00"),
      { movie: movie(1, ["Drama"]), action: "love" } as TasteEntry,
      logged(4, ["Drama"], "loved"),
      logged(3, ["Comedy"], "loved"),
    ];
    expect(recommendationReason(pick, entries)).toBe("Because you loved Movie 3 · Comedy");
    expect(recommendationReason(pick, [...entries].reverse())).toBe("Because you loved Movie 3 · Comedy");
  });

  it("never cites the pick itself, non-positive feedback, or a seed without overlap", () => {
    const fallback = "A little outside your usual orbit";
    expect(recommendationReason(pick, [])).toBe(fallback);
    expect(recommendationReason(pick, [
      feedback(pick, "love"),
      feedback(movie(1, ["Drama"]), "pass"),
      { ...logged(2, ["Drama"], "liked"), watchLog: { reaction: "meh", loggedAt: day, note: "" } },
      logged(3, ["Horror"], "liked"),
    ])).toBe(fallback);
  });
});
