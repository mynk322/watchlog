import { describe, expect, it } from "vitest";
import { rankDiscoveryPicks } from "./discovery-picks";
import type { DiscoveryMovie, TasteAction, TasteEntry } from "./discovery-types";
import { buildPostWatchNextUp } from "./post-watch-next";

const day = "2026-12-20";
const film = (tmdbId: number, genres: string[], overrides: Partial<DiscoveryMovie> = {}): DiscoveryMovie => ({
  tmdbId, mediaType: "MOVIE", title: `Film ${tmdbId}`, genres, releaseYear: 2024, releaseDate: "2024-03-01",
  posterUrl: null, backdropUrl: null, overview: "", runtime: 100, voteAverage: 8, voteCount: 750, ...overrides,
});
const entry = (movie: DiscoveryMovie, action: TasteAction): TasteEntry => ({ movie, action, updatedAt: day });
const watched = film(1, ["Drama", "Crime"]);
const same = [film(2, ["Drama"]), film(3, ["Comedy", "Crime"]), film(4, ["Crime"])];
const different = film(5, ["Comedy"], { popularity: 300 });

describe("buildPostWatchNextUp", () => {
  it.each(["loved", "liked"] as const)("prioritizes shared genres for %s in taste-ranked order", reaction => {
    const entries = [entry(watched, "save"), entry(film(6, ["Comedy"]), "love")];
    const catalog = [different, ...same];
    const rated = { ...entry(watched, "love"), watchLog: { reaction, note: "", loggedAt: day } };
    const rank = rankDiscoveryPicks(catalog, [entries[1], rated], "For you", day);
    const result = buildPostWatchNextUp({ watched, reaction, catalog, entries, day });
    expect(result.heading).toContain(`${reaction} ${watched.title}`);
    expect(result.items.map(item => item.movie)).toEqual(rank.filter(movie => same.includes(movie)));
    expect(result.items[0].reason).toMatch(/Shares (drama|crime) with Film 1/);
    expect(entries[0].action).toBe("save");
  });

  it("pivots away from the primary genre for Meh and falls back in taste order", () => {
    const secondDrama = film(7, ["Drama", "Comedy"], { popularity: 350 });
    const unknownGenre = film(8, []);
    const catalog = [same[0], secondDrama, unknownGenre, different, same[1]];
    const rank = rankDiscoveryPicks(catalog, [entry(watched, "seen")], "For you", day);
    const result = buildPostWatchNextUp({ watched, reaction: "meh", catalog, entries: [entry(watched, "love")], day, limit: 5 });
    expect(result.heading).toBe("Something different after Film 1");
    expect(result.items.map(item => item.movie)).toEqual([
      ...rank.filter(movie => movie === different || movie === same[1]),
      ...rank.filter(movie => movie !== different && movie !== same[1]),
    ]);
    expect(result.items[0].reason).toBe("A change of pace: comedy");
  });

  it("excludes the watched title, every tracked choice, unreleased and ineligible candidates", () => {
    const entries = [entry(same[0], "save"), entry(same[1], "pass"), entry(same[2], "seen"), entry(film(11, []), "dislike")];
    const future = film(9, ["Drama"], { releaseYear: 2026, releaseDate: "2026-12-21" });
    const noRelease = film(10, ["Drama"], { releaseYear: 2026, releaseDate: null });
    const tooFewVotes = film(12, ["Drama"], { voteCount: 10 });
    const sameIdSeries = film(watched.tmdbId, ["Drama"], { mediaType: "TV" });
    const catalog = [watched, ...entries.map(choice => choice.movie), future, noRelease, tooFewVotes, different, different, sameIdSeries];
    const { items } = buildPostWatchNextUp({ watched, reaction: "liked", catalog, entries, day });
    expect(items.map(item => item.movie)).toEqual([sameIdSeries, different]);
  });

  it("falls back to taste for missing genres or non-watch reactions and handles empty results", () => {
    const catalog = [different, ...same];
    const input = { watched: { ...watched, genres: [] }, catalog, entries: [], day };
    expect(buildPostWatchNextUp({ ...input, reaction: "meh", limit: 1 }).items).toEqual([
      { movie: rankDiscoveryPicks(catalog, [entry(input.watched, "seen")], "For you", day)[0], reason: "A little outside your usual orbit" },
    ]);
    expect(buildPostWatchNextUp({ ...input, reaction: "skip" }).items.map(item => item.movie))
      .toEqual(rankDiscoveryPicks(catalog, [entry(input.watched, "pass")], "For you", day).slice(0, 3));
    expect(buildPostWatchNextUp({ ...input, reaction: "liked", catalog: [] }).items).toEqual([]);
    expect(buildPostWatchNextUp({ ...input, reaction: "liked", limit: -1 }).items).toEqual([]);
  });
});
