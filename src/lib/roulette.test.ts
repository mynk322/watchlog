import { describe, expect, it } from "vitest";
import { addEntries, customEntry, EMPTY_ROULETTE, filmEntry, filmHref, isTonight, lockCalendar, parseRoulette, watchlistEntries, randomIndex, randomSample, resultShareUrl, ROULETTE_LIMIT, sharedResult, spinRotation, tonightStart, wedgePath } from "./roulette";
import { roulettePreview } from "./share-preview";
import { STARTER_CATALOG } from "./starter-catalog";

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

  it("stops at eight finalists", () => {
    expect(ROULETTE_LIMIT).toBe(8);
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
    expect(parseRoulette(JSON.stringify({ entries: [film], mode: "elimination" }))).toEqual({ entries: [film], mode: "elimination" });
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

describe("tonight's lock", () => {
  const lock = { id: "abc-1", startsAt: "2026-12-20T19:30:00.000Z", pick: film, mode: "elimination" as const, finalists: 5 };

  it("restores a complete lock and drops a broken one", () => {
    expect(parseRoulette(JSON.stringify({ entries: [], mode: "single", lock })).lock).toEqual(lock);
    for (const broken of [{ ...lock, finalists: 2 }, { ...lock, id: "a\nb" }, { ...lock, startsAt: "later" }, { ...lock, pick: null }]) {
      expect(parseRoulette(JSON.stringify({ lock: broken })).lock).toBeUndefined();
    }
  });

  it("starts at 7:30pm, or later the same evening once that has passed", () => {
    expect(tonightStart(new Date(2026, 11, 20, 12, 0))).toEqual(new Date(2026, 11, 20, 19, 30));
    expect(tonightStart(new Date(2026, 11, 20, 21, 0))).toEqual(new Date(2026, 11, 20, 21, 45));
    expect(tonightStart(new Date(2026, 11, 20, 19, 0))).toEqual(new Date(2026, 11, 20, 19, 30));
    expect(tonightStart(new Date(2026, 11, 20, 19, 10))).toEqual(new Date(2026, 11, 20, 19, 55));
    expect(tonightStart(new Date(2026, 11, 20, 23, 40))).toEqual(new Date(2026, 11, 21, 0, 25));
  });

  it("keeps a lock that starts just past midnight until 4am", () => {
    const start = new Date(2026, 11, 21, 0, 25).toISOString();
    expect(isTonight(start, new Date(2026, 11, 20, 23, 40))).toBe(true);
    expect(isTonight(start, new Date(2026, 11, 21, 3, 59))).toBe(true);
    expect(isTonight(start, new Date(2026, 11, 21, 4, 0))).toBe(false);
  });

  it("links the calendar reminder to the locked result", () => {
    const ics = lockCalendar(lock).replace(/\r\n /g, "");
    expect(ics).toContain(`URL:${resultShareUrl(lock)}`);
    expect(ics).toContain("mode=elimination&n=5");
  });

  it("offers a watch link only for catalog ids, using the TV path for series", () => {
    const calendar = (id: string) => lockCalendar({ ...lock, pick: { ...film, id } }).replace(/\r\n /g, "");
    expect(calendar("1396:TV")).toContain("themoviedb.org/tv/1396/watch");
    expect(calendar("custom:home video")).not.toContain("Where to watch");
  });

  it("expires at the end of the local day", () => {
    const start = new Date(2026, 11, 20, 19, 30).toISOString();
    expect(isTonight(start, new Date(2026, 11, 20, 23, 59))).toBe(true);
    expect(isTonight(start, new Date(2026, 11, 21, 0, 0))).toBe(false);
  });
});

describe("shared results", () => {
  const query = (url: string) => new URL(url).searchParams;

  it("round-trips the pick, mode and finalist count", () => {
    const url = resultShareUrl({ pick: film, mode: "elimination", finalists: 5 });
    expect(url).toContain("/roulette?");
    expect(sharedResult(query(url))).toEqual({ pick: { ...film, year: null, posterUrl: null }, mode: "elimination", finalists: 5 });
    expect(sharedResult(query(resultShareUrl({ pick: typed("Home video"), mode: "single", finalists: 3 })))!.pick.id).toBe("custom:home video");
  });

  it("ignores incomplete or out-of-range links", () => {
    for (const search of ["", "pick=A&mode=single", "pick=A&mode=other&n=3", "pick=A&mode=single&n=2", "pick=A&mode=single&n=9", "pick=%20&mode=single&n=3"]) {
      expect(sharedResult(new URLSearchParams(search))).toBeNull();
    }
  });

  it("previews the winner, preferring catalog facts over the link's text", () => {
    const preview = roulettePreview(new URLSearchParams("pick=Spoofed&film=27205:MOVIE&mode=elimination&n=4"));
    expect(preview).toMatchObject({ heading: "Inception", detail: "Elimination Mode · 4 finalists" });
    expect(preview.posterUrl).toContain("image.tmdb.org");
    expect(new URL(preview.image).pathname).toBe("/roulette/opengraph-image");
    expect(query(preview.image).get("pick")).toBe("Inception");
    expect(roulettePreview(new URLSearchParams("pick=Home%20video&mode=single&n=3"))).toMatchObject({ heading: "Home video", posterUrl: null });
    expect(roulettePreview(new URLSearchParams()).url).toMatch(/\/roulette$/);
  });
});

describe("guest watchlist", () => {
  const saved = (tmdbId: number, status: "WATCHLIST" | "WATCHED" = "WATCHLIST") => ({ tmdbId, mediaType: "MOVIE" as const, status, title: `Guest ${tmdbId}`, posterUrl: null, addedAt: "2026-12-01T00:00:00Z" });

  it("includes watchlist-button saves once, leaving later taste choices in charge", () => {
    const [a, b] = STARTER_CATALOG;
    const taste = [{ movie: a, action: "save" as const, updatedAt: "2026-12-01T00:00:00Z" }, { movie: b, action: "dislike" as const, updatedAt: "2026-12-01T00:00:00Z" }];
    const guest = [saved(a.tmdbId), saved(b.tmdbId), saved(5), saved(6, "WATCHED")];
    expect(watchlistEntries(taste, guest, []).map(e => e.id)).toEqual([filmEntry(a).id, "5:MOVIE"]);
  });
});
