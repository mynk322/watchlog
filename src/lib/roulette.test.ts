import { describe, expect, it } from "vitest";
import { addEntries, customEntry, EMPTY_ROULETTE, filmEntry, filmHref, parseRoulette, randomIndex, randomSample, ROULETTE_LIMIT, spinRotation, wedgePath } from "./roulette";

const film = filmEntry({ tmdbId: 27205, mediaType: "MOVIE", title: "Inception", releaseYear: 2010, posterUrl: "https://image.tmdb.org/t/p/w500/a.jpg" });
const typed = (title: string) => customEntry(title)!;

describe("roulette entries", () => {
  it("normalises typed suggestions and rejects blank ones", () => {
    expect(customEntry("  The   Room ")).toMatchObject({ id: "custom:the room", title: "The Room" });
    expect(customEntry("   ")).toBeNull();
    expect(customEntry("x".repeat(200))!.title).toHaveLength(80);
  });

  it("skips duplicates, including a typed copy of a film", () => {
    expect(addEntries([film], [film, typed("inception")])).toEqual([film]);
    expect(addEntries([typed("Inception")], [film])).toHaveLength(1);
  });

  it("keeps distinct films that share a title", () => {
    expect(addEntries([film], [{ ...film, id: "1:MOVIE" }])).toHaveLength(2);
  });

  it("stops at the wheel limit", () => {
    expect(addEntries([], Array.from({ length: 20 }, (_, i) => typed(`Film ${i}`)))).toHaveLength(ROULETTE_LIMIT);
  });

  it("keeps a saved film with missing or foreign artwork and year", () => {
    const sparse = filmEntry({ tmdbId: 603, mediaType: "MOVIE", title: "The Matrix", releaseYear: undefined as unknown as null, posterUrl: "https://example.com/a.jpg" });
    expect(parseRoulette(JSON.stringify({ entries: [sparse] })).entries).toEqual([{ id: "603:MOVIE", title: "The Matrix", year: null, posterUrl: null }]);
  });

  it("links catalog films to their details only", () => {
    expect(filmHref(film)).toBe("/?film=27205%3AMOVIE&q=Inception");
    expect(filmHref(typed("Home video"))).toBeNull();
  });

  it("restores a saved wheel and drops unsafe or broken data", () => {
    expect(parseRoulette(JSON.stringify({ entries: [film], mode: "knockout" }))).toEqual({ entries: [film], mode: "knockout" });
    expect(parseRoulette(JSON.stringify({ entries: [{ ...film, posterUrl: "javascript:alert(1)" }, null, { id: "nope", title: "x" }], mode: "other" }))).toEqual(EMPTY_ROULETTE);
    for (const raw of [null, "", "{", "null", "[]"]) expect(parseRoulette(raw)).toEqual(EMPTY_ROULETTE);
  });
});

describe("roulette spin", () => {
  it("rejects values that would bias the pick", () => {
    const values = [2 ** 32 - 1, 7];
    expect(randomIndex(3, () => values.shift()!)).toBe(1);
  });

  it("samples without repeats", () => {
    expect(new Set(randomSample([1, 2, 3, 4], 9)).size).toBe(4);
  });

  it("rests the chosen wedge under the pointer after at least five turns", () => {
    let rotation = 0;
    for (let count = 2; count <= ROULETTE_LIMIT; count++) {
      for (let index = 0; index < count; index++) {
        for (const offset of [0.1, 0.5, 0.9]) {
          const next = spinRotation(rotation, index, count, offset);
          expect(next - rotation).toBeGreaterThanOrEqual(1800);
          const underPointer = (360 - (next % 360)) % 360;
          expect(Math.floor(underPointer / (360 / count))).toBe(index);
          rotation = next;
        }
      }
    }
  });

  it("draws the first wedge clockwise from the top", () => {
    expect(wedgePath(0, 4, 100)).toBe("M0 0 L0.000 -100.000 A100 100 0 0 1 100.000 -0.000 Z");
  });
});
