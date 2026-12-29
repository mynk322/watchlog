import { describe, expect, it } from "vitest";
import { STARTER_CATALOG } from "./starter-catalog";
import { buildVersusRounds, decodeVersusWinners, encodeVersusWinners, summarizeVersusWinners } from "./versus";

describe("Versus rounds", () => {
  it("builds five seeded, distinct pairs of unrated films and rerolls with a new seed", () => {
    const entries = STARTER_CATALOG.slice(0, 12).map(movie => ({ movie, action: "love" as const, updatedAt: "" }));
    const rounds = buildVersusRounds(STARTER_CATALOG, entries, 42);
    const films = rounds.flat();
    expect(rounds).toHaveLength(5);
    expect(new Set(films.map(movie => movie.tmdbId)).size).toBe(10);
    expect(films.some(movie => entries.some(entry => entry.movie === movie))).toBe(false);
    expect(buildVersusRounds(STARTER_CATALOG, entries, 42)).toEqual(rounds);
    expect(buildVersusRounds(STARTER_CATALOG, entries, 43)).not.toEqual(rounds);
  });

  it("prefers genre and era contrasts, falling back to known films when necessary", () => {
    const catalog = [1, 2, 3, 4].map((tmdbId, index) => ({
      ...STARTER_CATALOG[0], tmdbId, genres: [index < 2 ? "Drama" : "Horror"], releaseYear: index < 2 ? 1960 : 2020,
    }));
    const entries = catalog.slice(2).map(movie => ({ movie, action: "seen" as const, updatedAt: "" }));
    expect(buildVersusRounds(catalog, entries, 42)[0].every(movie => movie.genres[0] === "Drama")).toBe(true);
    for (const [a, b] of buildVersusRounds(catalog, [], 42)) {
      expect(a.genres).not.toEqual(b.genres);
      expect(Math.abs(a.releaseYear! - b.releaseYear!)).toBe(60);
    }
  });

  it("does not repeat films to make a pair in a small or empty catalog", () => {
    const [movie] = STARTER_CATALOG;
    expect(buildVersusRounds([], [], 1)).toEqual([]);
    expect(buildVersusRounds([movie, movie, { ...movie, mediaType: "TV" }], [], 1)).toEqual([]);
  });
});

describe("shared Versus winners", () => {
  it("round-trips up to five distinct winner IDs in order", () => {
    const movies = STARTER_CATALOG.slice(0, 6);
    expect(decodeVersusWinners(encodeVersusWinners([movies[0], ...movies]), STARTER_CATALOG)).toEqual(movies.slice(0, 5));
  });

  it("rejects empty, malformed, unknown, duplicate, and oversize shares", () => {
    const [known] = STARTER_CATALOG;
    const id = encodeVersusWinners([known]);
    expect(encodeVersusWinners([])).toBe("");
    for (const param of [undefined, "", "!!!", `0${id}`, `${id}.zzz`, `${id}.${id}`, "1.2.3.4.5.6"]) {
      expect(decodeVersusWinners(param, [known])).toEqual([]);
    }
  });
});

describe("Versus taste vibe", () => {
  it("ranks genres by the number of winners and describes the dominant genre", () => {
    const [first, second, third] = STARTER_CATALOG;
    expect(summarizeVersusWinners([
      { ...first, genres: ["Horror", "Horror", "Comedy"] },
      { ...second, genres: ["Horror", "Drama"] },
      { ...third, genres: ["Horror", "Drama", "Comedy"] },
    ])).toEqual({ genres: ["Horror", "Comedy", "Drama"], vibe: "Midnight Moviegoer" });
  });

  it("has a neutral vibe for empty winners or when no genre repeats", () => {
    expect(summarizeVersusWinners([])).toEqual({ genres: [], vibe: "Eclectic Explorer" });
    expect(summarizeVersusWinners([STARTER_CATALOG[0]]).vibe).toBe("Eclectic Explorer");
  });
});
