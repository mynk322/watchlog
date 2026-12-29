import { describe, expect, it } from "vitest";
import {
  calibrationProgress,
  computeCinemaDna,
  explainTopPick,
  FIRST_SWIPES_GOAL,
} from "./cinema-dna";
import type { DiscoveryMovie, TasteAction, TasteEntry } from "./discovery-types";

function movie(id: number, title: string, genres: string[], runtime: number | null = 118, voteAverage = 8.1): DiscoveryMovie {
  return {
    tmdbId: id,
    mediaType: "MOVIE",
    title,
    releaseYear: 2020,
    posterUrl: null,
    backdropUrl: null,
    overview: "Overview",
    genres,
    runtime,
    voteAverage,
  };
}

function entry(m: DiscoveryMovie, action: TasteAction): TasteEntry {
  return { movie: m, action, updatedAt: "2026-12-25T00:00:00.000Z" };
}

describe("calibrationProgress", () => {
  it("tracks active swipes from 0 to 5 and ignores pass/skip", () => {
    expect(calibrationProgress([])).toMatchObject({
      count: 0,
      completed: 0,
      remaining: FIRST_SWIPES_GOAL,
      unlocked: false,
      percent: 0,
      label: "0/5 to unlock your Cinema DNA",
    });

    const threeSwipes: TasteEntry[] = [
      entry(movie(1, "Arrival", ["Science Fiction", "Drama"]), "love"),
      entry(movie(2, "Parasite", ["Thriller", "Drama"]), "save"),
      entry(movie(3, "Fast X", ["Action"]), "dislike"),
      entry(movie(4, "Unseen Film", ["Comedy"]), "pass"),
    ];
    expect(calibrationProgress(threeSwipes)).toMatchObject({
      count: 3,
      completed: 3,
      remaining: 2,
      unlocked: false,
      percent: 60,
      label: "3/5 to unlock your Cinema DNA",
    });
  });

  it("unlocks on swipe 5 and caps percentage at 100", () => {
    const sixSwipes: TasteEntry[] = [1, 2, 3, 4, 5, 6].map((id) =>
      entry(movie(id, `Film ${id}`, ["Drama"]), "love"),
    );
    expect(calibrationProgress(sixSwipes)).toMatchObject({
      count: 6,
      completed: 5,
      remaining: 0,
      unlocked: true,
      percent: 100,
      label: "5/5 · Cinema DNA unlocked",
    });
  });
});

describe("computeCinemaDna", () => {
  it("derives archetype, top genres, avoided genres, and tagline from mixed swipes", () => {
    const entries: TasteEntry[] = [
      entry(movie(1, "Arrival", ["Science Fiction", "Drama"], 116), "love"),
      entry(movie(2, "Blade Runner 2049", ["Science Fiction", "Thriller"], 164), "love"),
      entry(movie(3, "Prisoners", ["Thriller", "Drama"], 153), "save"),
      entry(movie(4, "Saw", ["Horror"], 103), "dislike"),
      entry(movie(5, "Insidious", ["Horror"], 103), "dislike"),
    ];
    const dna = computeCinemaDna(entries);
    expect(dna.archetype).toBe("The Cosmic Explorer");
    expect(dna.topGenres.slice(0, 2)).toEqual(["Science Fiction", "Drama"]);
    expect(dna.avoidedGenres).toEqual(["Horror"]);
    expect(dna.tagline).toContain("Science Fiction");
    expect(dna.tagline).toContain("steering clear of Horror");
    expect(dna.stats).toEqual({ total: 5, loves: 2, saves: 1, dislikes: 2, seen: 0 });
  });

  it("handles all-dislike calibration gracefully as The Discerning Critic", () => {
    const entries: TasteEntry[] = [
      entry(movie(1, "A", ["Action"]), "dislike"),
      entry(movie(2, "B", ["Action", "Comedy"]), "dislike"),
      entry(movie(3, "C", ["Comedy"]), "dislike"),
      entry(movie(4, "D", ["Action"]), "dislike"),
      entry(movie(5, "E", ["Horror"]), "dislike"),
    ];
    const dna = computeCinemaDna(entries);
    expect(dna.archetype).toBe("The Discerning Critic");
    expect(dna.topGenres).toEqual([]);
    expect(dna.avoidedGenres).toEqual(["Action", "Comedy"]);
    expect(dna.tagline).toContain("Action & Comedy");
  });
});

describe("explainTopPick", () => {
  it("explains multi-genre and single-genre love matches clearly", () => {
    const loved = entry(movie(1, "Arrival", ["Science Fiction", "Drama"]), "love");
    const doubleOverlap = movie(10, "Interstellar", ["Science Fiction", "Drama", "Adventure"]);
    const singleOverlap = movie(11, "Ex Machina", ["Science Fiction", "Thriller"]);

    expect(explainTopPick(doubleOverlap, [loved])).toBe(
      "Matches your love for Arrival (Science Fiction + Drama)",
    );
    expect(explainTopPick(singleOverlap, [loved])).toBe(
      "Shares science fiction DNA with Arrival",
    );
  });

  it("falls back to watchlist vibe or avoided-genre explanation when no loves overlap", () => {
    const saved = entry(movie(2, "Past Lives", ["Romance", "Drama"]), "save");
    const romCom = movie(12, "Before Sunrise", ["Romance"]);
    expect(explainTopPick(romCom, [saved])).toBe(
      "Fits your watchlist vibe with Past Lives (Romance)",
    );

    const disliked = entry(movie(3, "Saw", ["Horror"]), "dislike");
    const sciFi = movie(13, "Dune", ["Science Fiction"], 155, 8.3);
    expect(explainTopPick(sciFi, [disliked])).toBe(
      "Acclaimed science fiction (★ 8.3) · skips Horror",
    );
  });
});
