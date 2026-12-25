import { describe, expect, it } from "vitest";
import { createCinemaPassport, decodeCinemaPassport, encodeCinemaPassport, passportStamps, weeklyWatchStreak } from "./cinema-passport";
import type { TasteEntry } from "./discovery-types";
import { parseTasteBlend, tasteBlendUrl } from "./taste-blend";
import { posterUrl } from "./tmdb-shared";

function entry(tmdbId: number, releaseYear: number, action: TasteEntry["action"] = "love"): TasteEntry {
  return { movie: { tmdbId, releaseYear, title: "À la recherche 🎬", mediaType: "MOVIE", genres: ["Drama"],
    posterUrl: "https://image.tmdb.org/t/p/w342/abc123.jpg", backdropUrl: null, runtime: null, voteAverage: 0, overview: "" },
    action, updatedAt: "2026-01-06T11:00:00Z" };
}

describe("Cinema Passport", () => {
  it("round-trips the four latest favourites and only public summary fields", () => {
    const entries = [
      { ...entry(157336, 2014), updatedAt: "2026-01-01", watchLog: { reaction: "loved" as const, note: "Private note", loggedAt: "2026-01-01" } },
      entry(496243, 2019), entry(129, 2001), entry(1124, 2006), entry(27205, 2010),
      { ...entry(360814, 2016), updatedAt: "2026-01-07" }, entry(78, 1982, "dislike"),
    ];
    const token = encodeCinemaPassport(createCinemaPassport(entries, "2026-01-07"));
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    const contents = atob(token.replaceAll("-", "+").replaceAll("_", "/"));
    expect(contents).not.toMatch(/Private note|2026-01-01|https?:/);
    const decoded = decodeCinemaPassport(token)!;
    expect(decoded.picks.map(pick => pick.tmdbId)).toEqual([360814, 496243, 129, 1124]);
    expect(decoded.picks[0]).toMatchObject({ title: "À la recherche 🎬", releaseYear: 2016, genres: ["Drama"],
      posterUrl: "https://image.tmdb.org/t/p/w500/abc123.jpg" });
    expect(decoded.streak).toBe(1);
    expect(parseTasteBlend(new URL(tasteBlendUrl(decoded.picks)).hash)?.map(pick => pick.tmdbId)).toEqual([360814, 496243, 129, 1124]);
  });

  it("rejects malformed, oversized and unsafe payloads and discards external artwork", () => {
    const row = [157336, "MOVIE", "Interstellar", ["Drama"], 2014, null];
    const pack = (value: unknown) => btoa(JSON.stringify(value)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
    for (const value of [
      "", "not valid", "a".repeat(4201), pack([2, [row], [null, null, null], 0]),
      pack([1, [row, row], [null, null, null], 0]), pack([1, [row], [null, null, null], -1]),
      pack([1, [[...row.slice(0, -1), "../art.png"]], [null, null, null], 0]),
    ]) expect(decodeCinemaPassport(value)).toBeNull();
    const pick = { ...entry(1, 2020).movie, posterUrl: "https://example.com/art.png" };
    expect(decodeCinemaPassport(encodeCinemaPassport({ picks: [pick], stamps: [null, null, null], streak: 0 }))?.picks[0].posterUrl).toBeNull();
  });

  it("keeps full-resolution TMDB artwork from live search and normalizes the shared size", () => {
    const movie = { ...entry(1, 2020).movie, posterUrl: posterUrl("/abc123.jpg") };
    expect(movie.posterUrl).toBe("https://image.tmdb.org/t/p/original/abc123.jpg");
    const token = encodeCinemaPassport({ picks: [movie], stamps: [null, null, null], streak: 0 });
    expect(decodeCinemaPassport(token)?.picks[0].posterUrl).toBe(posterUrl("/abc123.jpg", "w500"));
  });

  it("computes stamps from distinct watched films and available public credits only", () => {
    expect(passportStamps([entry(157336, 2014), entry(27205, 2010, "seen"), entry(1124, 2006, "dislike"),
      entry(496243, 2019, "save"), entry(129, 2001, "pass"),
      { ...entry(496243, 2019), movie: { ...entry(496243, 2019).movie, mediaType: "TV" } }]))
      .toEqual(["2010s", "United Kingdom", "Christopher Nolan"]);
    expect(passportStamps([entry(42, 1999), entry(42, 1999), entry(43, 1982)])).toEqual(["1980s", null, null]);
    expect(passportStamps([])).toEqual([null, null, null]);
  });

  it("counts consecutive UTC watch weeks across New Year without rating, skip or future false positives", () => {
    const watch = (tmdbId: number, loggedAt: string, reaction: "liked" | "skip" = "liked", watchedAt?: string): TasteEntry => ({
      ...entry(tmdbId, 2016), watchLog: { loggedAt, reaction, note: "", watchedAt },
    });
    const films = [watch(1, "2025-12-28T23:59:59Z"), watch(2, "2026-01-01T01:00:00Z"),
      watch(3, "2026-01-03T01:00:00Z"), watch(4, "2026-01-06T01:00:00Z", "skip", "2026-01-05T00:00:00Z"),
      watch(5, "2026-01-07T01:00:00Z", "skip"), watch(6, "2026-01-19T01:00:00Z"), entry(7, 2024)];
    expect(weeklyWatchStreak(films, "2026-01-05")).toBe(3);
    expect(weeklyWatchStreak(films, "2026-01-12")).toBe(3);
    expect(weeklyWatchStreak(films, "2026-01-18")).toBe(3);
    expect(weeklyWatchStreak(films, "2026-01-19")).toBe(1);
    expect(weeklyWatchStreak(films.slice(4), "2026-01-07")).toBe(0);
    expect(weeklyWatchStreak(films, "2026-01-04")).toBe(2);
  });

  it("counts dated library watches alone and deduplicates their weeks with diary watches", () => {
    const library = { "1:MOVIE": "2026-01-06T12:00:00Z", "2:MOVIE": "2025-12-30T12:00:00Z", "3:MOVIE": "2026-01-06T12:00:00Z",
      "4:MOVIE": "2026-01-14T12:00:00Z", "5:MOVIE": "invalid" };
    const diary = { ...entry(1, 2016), watchLog: { reaction: "loved" as const, note: "", loggedAt: library["1:MOVIE"] } };
    expect(createCinemaPassport([entry(1, 2016)], "2026-01-12", library).streak).toBe(2);
    expect(createCinemaPassport([diary], "2026-01-12", library).streak).toBe(2);
    expect(createCinemaPassport([diary], "2026-01-14", library).streak).toBe(3);
  });

  it("uses the library date when a later diary note describes the same film", () => {
    const library = { "1:MOVIE": "2026-01-06T12:00:00Z", "2:MOVIE": "2025-12-30T12:00:00Z" };
    const diary = { ...entry(1, 2016), watchLog: { reaction: "loved" as const, note: "Recalled it later", loggedAt: "2026-01-12T12:00:00Z" } };
    expect(createCinemaPassport([diary], "2026-01-12", library).streak).toBe(2);
  });
});
