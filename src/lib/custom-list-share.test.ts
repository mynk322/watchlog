import { describe, expect, it } from "vitest";
import {
  cleanListText,
  customListSharePath,
  customListShareUrl,
  customListSwipePath,
  decodeCustomListToken,
  encodeCustomListToken,
  listSlug,
  MAX_LIST_TOKEN_LENGTH,
  MAX_SHARED_LIST_MOVIES,
  resolveSharedListMovies,
} from "./custom-list-share";
import { STARTER_CATALOG } from "./starter-catalog";
import type { DiscoveryMovie } from "./discovery-types";

function encodeRaw(obj: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

const sampleExternalMovie: DiscoveryMovie = {
  tmdbId: 987654321,
  mediaType: "TV",
  title: "Severance",
  releaseYear: 2022,
  posterUrl: null,
  backdropUrl: null,
  overview: "",
  genres: ["Drama"],
  runtime: null,
  voteAverage: 8.4,
};

describe("custom-list-share", () => {
  it("generates clean URL slugs", () => {
    expect(listSlug("Rainy Sunday Thrillers")).toBe("rainy-sunday-thrillers");
    expect(listSlug("  Date Night!! — Café & Cinema  ")).toBe("date-night-cafe-cinema");
    expect(listSlug("!!!")).toBe("movie-list");
  });

  it("strips control characters and bounds text", () => {
    expect(cleanListText("Hello\u0000\n\tWorld", 60)).toBe("Hello World");
    expect(cleanListText("a".repeat(100), 60).length).toBe(60);
  });

  it("round-trips starter and non-catalog titles compactly", () => {
    const movies = [STARTER_CATALOG[0], STARTER_CATALOG[1], sampleExternalMovie];
    const token = encodeCustomListToken({
      name: "Rainy Sunday Thrillers",
      description: "Cozy tension for a grey afternoon.",
      movies,
    });
    expect(token).toBeTruthy();
    expect(token!.length).toBeLessThanOrEqual(MAX_LIST_TOKEN_LENGTH);

    const decoded = decodeCustomListToken(token);
    expect(decoded).toEqual({
      v: 1,
      name: "Rainy Sunday Thrillers",
      description: "Cozy tension for a grey afternoon.",
      films: [
        { tmdbId: STARTER_CATALOG[0].tmdbId, mediaType: STARTER_CATALOG[0].mediaType },
        { tmdbId: STARTER_CATALOG[1].tmdbId, mediaType: STARTER_CATALOG[1].mediaType },
        { tmdbId: 987654321, mediaType: "TV", title: "Severance" },
      ],
    });

    const resolved = resolveSharedListMovies(decoded!);
    expect(resolved).toHaveLength(3);
    expect(resolved[0].title).toBe(STARTER_CATALOG[0].title);
    expect(resolved[0].posterUrl).toBe(STARTER_CATALOG[0].posterUrl);
    expect(resolved[2].title).toBe("Severance");
    expect(resolved[2].posterUrl).toBeNull();
  });

  it("builds clean share URLs and swipe paths", () => {
    const url = customListShareUrl(
      { name: "Date Night", description: "Warm & witty", movies: STARTER_CATALOG.slice(0, 3) },
      "http://localhost:3000"
    );
    expect(url).toMatch(/^http:\/\/localhost:3000\/lists\/s\/date-night\?d=[A-Za-z0-9_-]+$/);

    const path = customListSharePath({ name: "Date Night", movies: STARTER_CATALOG.slice(0, 2) });
    expect(path).toMatch(/^\/lists\/s\/date-night\?d=[A-Za-z0-9_-]+$/);

    const token = encodeCustomListToken({ name: "Date Night", movies: STARTER_CATALOG.slice(0, 2) })!;
    expect(customListSwipePath(token, "date-night")).toBe(`/swipe?list=${token}&slug=date-night`);
  });

  it("bounds payloads to MAX_SHARED_LIST_MOVIES and MAX_LIST_TOKEN_LENGTH", () => {
    const manyExternal: DiscoveryMovie[] = Array.from({ length: 30 }, (_, i) => ({
      tmdbId: 9000000 + i,
      mediaType: "MOVIE",
      title: `An Extraordinarily Long Independent Film Title Number ${i} That Keeps Going On And On`,
      releaseYear: 2024,
      posterUrl: null,
      backdropUrl: null,
      overview: "",
      genres: [],
      runtime: null,
      voteAverage: 7.5,
    }));
    const token = encodeCustomListToken({ name: "Big List", description: "Lots of picks", movies: manyExternal });
    expect(token).toBeTruthy();
    expect(token!.length).toBeLessThanOrEqual(MAX_LIST_TOKEN_LENGTH);
    const decoded = decodeCustomListToken(token);
    expect(decoded).not.toBeNull();
    expect(decoded!.films).toHaveLength(MAX_SHARED_LIST_MOVIES);

    const multibyteExternal: DiscoveryMovie[] = Array.from({ length: MAX_SHARED_LIST_MOVIES }, (_, i) => ({
      tmdbId: 8000000 + i,
      mediaType: "MOVIE",
      title: `🎬`.repeat(40) + ` ${i}`,
      releaseYear: 2024,
      posterUrl: null,
      backdropUrl: null,
      overview: "",
      genres: [],
      runtime: null,
      voteAverage: 7.5,
    }));
    const multibyteToken = encodeCustomListToken({
      name: "🎬".repeat(60),
      description: "🍿".repeat(160),
      movies: multibyteExternal,
    });
    expect(multibyteToken).toBeTruthy();
    expect(multibyteToken!.length).toBeLessThanOrEqual(MAX_LIST_TOKEN_LENGTH);
    expect(decodeCustomListToken(multibyteToken)!.films).toHaveLength(MAX_SHARED_LIST_MOVIES);
  });

  it("rejects empty or invalid inputs when encoding", () => {
    expect(encodeCustomListToken({ name: "   ", movies: STARTER_CATALOG.slice(0, 1) })).toBeNull();
    expect(encodeCustomListToken({ name: "Empty", movies: [] })).toBeNull();
  });

  it("rejects tampered, malformed, duplicate, and oversized tokens", () => {
    expect(decodeCustomListToken(null)).toBeNull();
    expect(decodeCustomListToken("")).toBeNull();
    expect(decodeCustomListToken("not!valid$chars")).toBeNull();
    expect(decodeCustomListToken("a".repeat(MAX_LIST_TOKEN_LENGTH + 1))).toBeNull();
    expect(decodeCustomListToken("eyJ2Ijox")).toBeNull(); // truncated JSON
    expect(decodeCustomListToken(encodeRaw({ v: 2, n: "Bad version", m: [[496243, "M"]] }))).toBeNull();
    expect(decodeCustomListToken(encodeRaw({ v: 1, n: "Extra key", m: [[496243, "M"]], evil: "https://evil.test" }))).toBeNull();
    expect(decodeCustomListToken(encodeRaw({ v: 1, n: "   ", m: [[496243, "M"]] }))).toBeNull();
    expect(decodeCustomListToken(encodeRaw({ v: 1, n: "Empty films", m: [] }))).toBeNull();
    expect(decodeCustomListToken(encodeRaw({ v: 1, n: "Duplicates", m: [[496243, "M"], [496243, "M"]] }))).toBeNull();
    expect(decodeCustomListToken(encodeRaw({ v: 1, n: "Bad ID", m: [[-5, "M"]] }))).toBeNull();
    expect(decodeCustomListToken(encodeRaw({ v: 1, n: "Bad code", m: [[496243, "X"]] }))).toBeNull();
    expect(decodeCustomListToken(encodeRaw({ v: 1, n: "Empty title", m: [[999999, "M", "   "]] }))).toBeNull();
    const tooMany = Array.from({ length: MAX_SHARED_LIST_MOVIES + 1 }, (_, i) => [100 + i, "M"]);
    expect(decodeCustomListToken(encodeRaw({ v: 1, n: "Too many", m: tooMany }))).toBeNull();
  });
});
