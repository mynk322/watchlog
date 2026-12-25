import { describe, expect, it } from "vitest";
import type { DiscoveryMovie, TasteAction, TasteEntry, WatchReaction } from "./discovery-types";
import { mergeTasteEntries } from "./discovery-store";
import { previewMetadata, wrappedPreview } from "./share-preview";
import { buildWrapped, completeStoredDirectors, decodeWrappedToken, encodeWrappedToken, MAX_WRAPPED_TOKEN_LENGTH, wrappedDirectorLookups, withKnownRuntimes, withStoredDirectors, wrappedMonths, wrappedStats } from "./wrapped";

const movie = (tmdbId: number, extra: Partial<DiscoveryMovie> = {}): DiscoveryMovie => ({ tmdbId, mediaType: "MOVIE", title: `Film ${tmdbId}`, releaseYear: 2020, posterUrl: null, backdropUrl: null, overview: "", genres: ["Drama"], runtime: 120, voteAverage: 7, ...extra });
const logged = (tmdbId: number, reaction: WatchReaction, date: string, extra?: Partial<DiscoveryMovie>): TasteEntry => ({ movie: movie(tmdbId, extra), action: reaction === "skip" ? "pass" : "love", updatedAt: date, watchLog: { reaction, note: "private note", loggedAt: date } });
const rated = (tmdbId: number, action: TasteAction): TasteEntry => ({ movie: movie(tmdbId), action, updatedAt: "" });

const entries = [
  logged(1, "loved", "2026-12-01T00:00:00Z", { genres: ["Horror"] }),
  logged(2, "meh", "2026-12-31T23:59:59Z", { genres: ["Horror", "Drama"], runtime: null }),
  logged(3, "liked", "2026-11-30T23:59:59Z"),
  logged(4, "skip", "2026-12-05T00:00:00Z"),
  logged(5, "loved", "2026-12-05T00:00:00Z", { mediaType: "TV" }),
  rated(6, "love"), rated(7, "dislike"), rated(8, "save"), rated(9, "pass"),
];

describe("cinema wrapped", () => {
  it("counts only films diaried inside the UTC month", () => {
    const story = buildWrapped(entries, "2026-12");
    expect(story).toMatchObject({ count: 2, minutes: 120, timed: 1, loved: 1, genres: [{ name: "Horror", count: 2 }, { name: "Drama", count: 1 }] });
    expect(story.films.map(film => film.tmdbId)).toEqual([1, 2]);
    expect(wrappedStats(story)).toBe("2 films · 2+ hours · 1 loved or liked");
    expect(wrappedMonths(entries, "2027-01-02")).toEqual(["2027-01", "2026-12", "2026-11"]);
  });

  it("never rounds a partial runtime total up", () => {
    const partial = (runtime: number) => buildWrapped([logged(1, "loved", "2026-12-01T00:00:00Z", { runtime }), logged(2, "loved", "2026-12-01T00:00:00Z", { runtime: null })], "all");
    expect(wrappedStats(partial(90))).toBe("2 films · 1+ hours · 2 loved or liked");
    expect(wrappedStats(partial(45))).toBe("2 films · 2 loved or liked");
  });

  it("includes undated watched ratings all-time, without listing dislikes as standouts", () => {
    const story = buildWrapped(entries, "all");
    expect(story.count).toBe(5);
    expect(story.films.map(film => film.tmdbId)).toEqual([1, 3, 6]);
    expect(buildWrapped([rated(7, "dislike")], "all")).toMatchObject({ count: 1, films: [] });
  });

  it("finds the decade and most-loved director and carries them in the link", () => {
    const history = [
      logged(157336, "loved", "2026-12-02T00:00:00Z", { releaseYear: 2014 }),
      logged(27205, "liked", "2026-12-03T00:00:00Z", { releaseYear: 2010 }),
      logged(900001, "loved", "2026-12-04T00:00:00Z", { releaseYear: 1999 }),
      logged(900002, "meh", "2026-12-04T00:00:00Z", { releaseYear: 1999 }),
      rated(900003, "pass"),
    ];
    expect(wrappedDirectorLookups(history, "all", {})).toEqual([900001]);
    expect(wrappedDirectorLookups(history, "all", { 900001: null })).toEqual([]);
    const story = buildWrapped(history, "all", { 900001: ["Someone Else"] });
    expect(story).toMatchObject({ count: 4, swiped: 5, decade: { start: 2010, count: 2 }, director: { name: "Christopher Nolan", count: 2 } });
    expect(decodeWrappedToken(encodeWrappedToken(story))).toMatchObject({ swiped: 5, decade: story.decade, director: story.director });
    expect(wrappedPreview(encodeWrappedToken(story)).description).toContain("Christopher Nolan");
    expect(buildWrapped([logged(900001, "meh", "2026-12-04T00:00:00Z")], "all", { 900001: ["Someone Else"] }).director).toBeNull();
  });

  it("gives every co-director of a bundled film a vote", () => {
    for (const [id, name] of [[809, "Andrew Adamson"], [324857, "Rodney Rothman"]] as const) {
      const solo = logged(900001, "liked", "2026-12-01T00:00:00Z");
      const history = [logged(id, "loved", "2026-12-02T00:00:00Z"), solo, logged(900002, "loved", "2026-12-02T00:00:00Z")];
      expect(buildWrapped(history, "all", { 900001: [name], 900002: ["Zed"] }).director).toEqual({ name, count: 2 });
    }
  });

  it("falls back to a stored pair of directors when the lookup finds none", () => {
    const stored = { 900001: ["Ann", "Bea"], 900002: ["Cal"] };
    const history = [logged(900001, "loved", "2026-12-02T00:00:00Z")];
    expect(wrappedDirectorLookups(history, "all", completeStoredDirectors(stored))).toEqual([900001]);
    for (const failed of [null, []]) {
      expect(buildWrapped(history, "all", withStoredDirectors({ 900001: failed }, stored)).director).toEqual({ name: "Ann", count: 1 });
    }
    expect(withStoredDirectors({ 900001: ["Ann", "Bea", "Dee"], 900003: null }, stored)).toEqual({ 900001: ["Ann", "Bea", "Dee"], 900002: ["Cal"], 900003: null });
  });

  it("counts a month of swipes with nothing watched", () => {
    const swipe: TasteEntry = { movie: movie(10), action: "pass", updatedAt: "2026-10-03T00:00:00Z" };
    expect(wrappedMonths([swipe], "2026-12-01")).toEqual(["2026-12", "2026-10"]);
    const story = buildWrapped([swipe], "2026-10");
    expect(story).toMatchObject({ count: 0, swiped: 1, director: null, decade: null });
    expect(decodeWrappedToken(encodeWrappedToken(story))).toMatchObject({ count: 0, swiped: 1 });
  });

  it("keeps a swipe in its first month when its diary note is edited later", () => {
    const edited: TasteEntry = { ...logged(10, "loved", "2026-11-03T00:00:00Z"), updatedAt: "2026-12-03T00:00:00Z" };
    expect(buildWrapped([edited], "2026-12").swiped).toBe(0);
    expect(buildWrapped([edited], "2026-11").swiped).toBe(1);
  });

  it("keeps a library runtime when a diary entry replaces the film without one", () => {
    const library = [rated(10, "seen")];
    const diary = logged(10, "loved", "2026-12-01T00:00:00Z", { runtime: null });
    const merged = withKnownRuntimes(mergeTasteEntries(library, [diary], []), library);
    expect(buildWrapped(merged, "2026-12")).toMatchObject({ minutes: 120, timed: 1 });
    expect(merged[0].watchLog).toEqual(diary.watchLog);
  });

  it("round-trips a link without notes and renders its own preview", () => {
    const story = buildWrapped([...entries, logged(27205, "loved", "2026-12-10T00:00:00Z")], "2026-12");
    const token = encodeWrappedToken(story)!;
    expect(atob(token.replaceAll("-", "+").replaceAll("_", "/"))).not.toMatch(/private note|loggedAt/);
    const decoded = decodeWrappedToken(token)!;
    expect(decoded).toMatchObject({ period: "2026-12", count: 3, genres: story.genres });
    expect(decoded.films.find(film => film.tmdbId === 27205)).toMatchObject({ title: "Inception", posterUrl: expect.stringMatching(/image\.tmdb\.org/) });
    const preview = wrappedPreview(token);
    expect(preview.title).toBe("December 2026 Cinema Wrapped · Watchlog");
    expect(new URL(preview.url).searchParams.get("story")).toBe(token);
    expect(previewMetadata(preview).openGraph).toMatchObject({ images: [{ width: 1200, height: 630 }] });
  });

  it("keeps long non-Latin titles within the link limit", () => {
    const long = [1, 2, 3].map(id => logged(id, "loved", "2026-12-01T00:00:00Z", { title: "映".repeat(200) }));
    const token = encodeWrappedToken(buildWrapped(long, "all"))!;
    expect(token.length).toBeLessThanOrEqual(MAX_WRAPPED_TOKEN_LENGTH);
    expect(decodeWrappedToken(token)?.films).toHaveLength(3);
  });

  it("rejects empty, forged or malformed links and falls back to the generic preview", () => {
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const valid = { v: 1, p: "all", n: 1, s: 1, e: null, d: null, m: 0, t: 0, l: 0, g: [], f: [] };
    expect(decodeWrappedToken(encode(valid))).not.toBeNull();
    for (const bad of [{ p: "2026-13" }, { s: 0 }, { n: 2 }, { e: [1995, 1] }, { e: [1990, 2] }, { d: ["Someone", 1] }, { d: ["", 0] }, { n: 1.5 }, { l: 2 }, { m: 5 }, { g: [["<b>", 1]] }, { g: [null] }, { f: [[1]], n: 0 }, { f: [[424242]] }]) {
      expect(decodeWrappedToken(encode({ ...valid, ...bad }))).toBeNull();
    }
    expect(decodeWrappedToken("not*base64")).toBeNull();
    expect(encodeWrappedToken(buildWrapped([], "all"))).toBeNull();
    expect(wrappedPreview("junk").title).toBe("Cinema Wrapped · Watchlog");
  });
});
