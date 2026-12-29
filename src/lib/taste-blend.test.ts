import { describe, expect, it } from "vitest";
import { STARTER_CATALOG } from "./starter-catalog";
import { movieKey, type DiscoveryMovie, type TasteEntry } from "./discovery-types";
import { hasTasteBlendParam, rankBlendCandidates, parseTasteBlend, tasteBlendUrl, tasteCompatibility } from "./taste-blend";

const movie = (id: number, genres = ["Drama"]): DiscoveryMovie => ({ ...STARTER_CATALOG[0], tmdbId: id, genres });
const entry = (movie: DiscoveryMovie, action: TasteEntry["action"] = "love"): TasteEntry => ({ movie, action, updatedAt: "" });
const token = (value: unknown) => `#taste=${btoa(JSON.stringify(value)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")}`;

describe("portable, isolated taste links", () => {
  it("round-trips Unicode and only whitelists six public favourites", () => {
    const secretMovie = { ...movie(1), title: "暗黒 · café 🌙", userId: "private", overview: "private review", watchUrl: "https://private.invalid" };
    const url = new URL(tasteBlendUrl([secretMovie, ...Array.from({ length: 8 }, (_, i) => movie(i + 2))]));
    expect(url.pathname).toBe("/taste/blend");
    expect(url.search).toBe("");
    const parsed = parseTasteBlend(url.hash)!;
    expect(parsed).toHaveLength(6);
    expect(parsed[0]).toMatchObject({ title: secretMovie.title, genres: ["Drama"], overview: "", posterUrl: null });
    expect(JSON.stringify(parsed)).not.toMatch(/private|userId/);
  });
  it("keeps worst-case Unicode links bounded and readable", () => {
    const url = new URL(tasteBlendUrl(Array.from({ length: 6 }, (_, index) => ({ ...movie(index + 1), title: "🌙".repeat(150), genres: Array.from({ length: 4 }, () => "🌙".repeat(60)) }))));
    expect(url.hash.length).toBeLessThan(6007);
    expect(parseTasteBlend(url.hash)).toHaveLength(6);
  });
  it.each(["", "#taste=%%%", `#taste=${"a".repeat(6001)}`, token({ v: 2, favourites: [[1, "MOVIE", "Film", []]] }), token({ v: 1, favourites: [] }), token({ v: 1, favourites: [[0, "MOVIE", "Film", []]] }), token({ v: 1, favourites: [[1, "PERSON", "Film", []]] }), token({ v: 1, favourites: [[1, "MOVIE", "Film", [3]]] }), token({ v: 1, favourites: [[1, "MOVIE", "Film", []], [1, "MOVIE", "Film", []]] })])("rejects invalid or unsupported payloads: %s", hash => {
    expect(parseTasteBlend(hash)).toBeNull();
  });
  it("distinguishes taste hashes from in-page anchor fragments and tolerates trailing copy whitespace", () => {
    const url = new URL(tasteBlendUrl([movie(1)]));
    expect(hasTasteBlendParam(url.hash)).toBe(true);
    expect(hasTasteBlendParam("#main-content")).toBe(false);
    expect(hasTasteBlendParam("")).toBe(false);
    expect(parseTasteBlend(`${url.hash}   `)).toHaveLength(1);
  });
});

describe("honest early compatibility", () => {
  const sender = [movie(1), movie(2), movie(3)];
  it("needs three meaningful ratings; skips and watch intentions are not ratings", () => {
    expect(tasteCompatibility(sender, [entry(movie(1)), entry(movie(2))])).toBeNull();
    expect(tasteCompatibility(sender, [entry(movie(1)), entry(movie(2)), entry(movie(3), "pass"), entry(movie(4), "save")])).toBeNull();
    expect(tasteCompatibility(sender, [entry(movie(10, [])), entry(movie(11, [])), entry(movie(12, []))])).toBeNull();
  });
  it("shows direct agreement and disagreement without a fake minimum", () => {
    expect(tasteCompatibility(sender, sender.map(item => entry(item)))).toBe(100);
    expect(tasteCompatibility(sender, sender.map(item => entry(item, "dislike")))).toBe(0);
    expect(tasteCompatibility(sender, [entry(movie(1)), entry(movie(2)), entry(movie(3), "dislike")])).toBe(67);
  });
  it("uses genre overlap when the two people rate different films", () => {
    expect(tasteCompatibility(sender, [entry(movie(10)), entry(movie(11)), entry(movie(12, ["Horror"]))])).toBe(67);
  });
});

describe("a balanced shortlist", () => {
  it("rejects unreleased and unrated candidates even when they match both viewers", () => {
    const favourite = movie(1);
    const released = { ...movie(2), releaseDate: "2020-01-01", releaseYear: 2020, voteCount: 2000 };
    const future = { ...released, tmdbId: 3, releaseDate: "2027-01-01", releaseYear: 2027, popularity: 350 };
    const unrated = { ...released, tmdbId: 4, voteAverage: 0, popularity: 350 };
    expect(rankBlendCandidates([future, unrated, released], [favourite], [entry(favourite)], "2026-12-16")).toEqual([released]);
  });
  it("excludes either person’s rated films, allows unseen skips and stays deterministic", () => {
    const sender = STARTER_CATALOG.slice(0, 3);
    const recipient = [entry(STARTER_CATALOG[3]), entry(STARTER_CATALOG[4], "dislike"), entry(STARTER_CATALOG[5], "pass")];
    const before = JSON.stringify({ sender, recipient, catalog: STARTER_CATALOG });
    const picks = rankBlendCandidates(STARTER_CATALOG, sender, recipient, "2026-12-16");
    const excluded = [...sender, ...recipient.slice(0, 2).map(item => item.movie)].map(movieKey);
    expect(picks.length).toBeGreaterThan(6);
    expect(new Set(picks.map(movieKey)).size).toBe(picks.length);
    expect(picks.every(item => !excluded.includes(movieKey(item)))).toBe(true);
    expect(rankBlendCandidates(STARTER_CATALOG, sender, recipient, "2026-12-16")).toEqual(picks);
    expect(JSON.stringify({ sender, recipient, catalog: STARTER_CATALOG })).toBe(before);
  });
  it("returns no invented films when the collection is exhausted", () => {
    const catalog = [movie(1), movie(2)];
    expect(rankBlendCandidates(catalog, [movie(1)], [entry(movie(2))], "2026-12-16")).toEqual([]);
  });
});
