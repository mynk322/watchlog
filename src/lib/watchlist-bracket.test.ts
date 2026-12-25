import { describe, expect, it } from "vitest";
import { encodeCustomListToken } from "./custom-list-share";
import { bracketCalendar, bracketLineup, bracketMatch, bracketPath, decodeBracket, encodeBracket, readBracketLink } from "./watchlist-bracket";
import { STARTER_CATALOG } from "./starter-catalog";

const [a, b, c, d, e, f, g, h] = STARTER_CATALOG;

describe("watchlist bracket", () => {
  it("prioritizes distinct saved films and fills short watchlists with starters", () => {
    expect(bracketLineup([b, b, { ...e, mediaType: "TV" }], [a, b, c, d])).toEqual({
      films: [b, a, c, d], usesStarters: true,
    });
    expect(bracketLineup([a, b, c, d, e]).films).toEqual([a, b, c, d, e]);
    expect(bracketLineup([a, b, c, d, e]).usesStarters).toBe(false);
  });

  it("advances winners in order and chooses a winner in three taps", () => {
    const films = [a, b, c, d];
    expect(bracketMatch(films, [])).toEqual({ pair: [a, b], round: 4, winner: null });
    expect(bracketMatch(films, [1])).toEqual({ pair: [c, d], round: 4, winner: null });
    expect(bracketMatch(films, [1, 0])).toEqual({ pair: [b, c], round: 2, winner: null });
    expect(bracketMatch(films, [1, 0, 1]).winner).toBe(c);
  });

  it("plays eight films through seven head-to-head picks", () => {
    const films = [a, b, c, d, e, f, g, h];
    expect(bracketMatch(films, [1, 0, 0, 1]).pair).toEqual([b, c]);
    expect(bracketMatch(films, [1, 0, 0, 1, 0, 1]).pair).toEqual([b, h]);
    expect(bracketMatch(films, [1, 0, 0, 1, 0, 1, 1]).winner).toBe(h);
  });

  it("shares a validated lineup and indexes the winner without account data", () => {
    const outside = { ...d, tmdbId: 9_999_999_999, title: "映画 🎬", posterUrl: "https://example.org/not-shared.png" };
    const token = encodeBracket([d, outside, a, c])!;
    const query = new URL(bracketPath(token, 1), "https://watchlog.example").searchParams;
    const result = readBracketLink(query.get("b"), query.get("w"));
    expect(result?.films.map(movie => movie.tmdbId)).toEqual([d.tmdbId, outside.tmdbId, a.tmdbId, c.tmdbId]);
    expect(result?.winner).toMatchObject({ title: "映画 🎬", posterUrl: null });
    expect(readBracketLink(token, "4")?.winner).toBeNull();
    expect(bracketPath(token)).not.toContain("&w=");
    expect(decodeBracket("!".repeat(2401))).toBeNull();
    expect(encodeBracket([a, a, b, c])).toBeNull();
    expect(encodeBracket([a, b])).toBeNull();
  });

  it("exports a one-tap calendar reminder for the next local 7:30 pm", () => {
    const url = "https://watchlog.example/bracket?b=token&w=0";
    const now = new Date(2026, 9, 10, 20);
    const movie = { ...a, title: "Film, with; punctuation\nand a newline", runtime: 90 };
    const ics = bracketCalendar(movie, url, now);
    const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, "").replace(".000", "");
    expect(ics).toContain(`DTSTART:${stamp(new Date(2026, 9, 11, 19, 30))}\r\n`);
    expect(ics).toContain(`DTEND:${stamp(new Date(2026, 9, 11, 21))}\r\n`);
    expect(ics).toContain("SUMMARY:Movie night: Film\\, with\\; punctuation\\nand a newline\r\n");
    expect(ics).toContain(`URL:${url}\r\nBEGIN:VALARM\r\nTRIGGER:-PT30M`);
    expect(ics).toMatch(/^BEGIN:VCALENDAR\r\n[\s\S]*END:VCALENDAR\r\n$/);
  });

  it("distinguishes off-catalog films with the same title and reads older links", () => {
    const originals = [
      { ...a, tmdbId: 9_999_999_998, title: "Same title", releaseYear: 1982 },
      { ...b, tmdbId: 9_999_999_999, title: "Same title", releaseYear: 2011 },
      c, d,
    ];
    const legacy = encodeCustomListToken({ name: "Watchlist Bracket Showdown", movies: originals });
    const token = encodeBracket(originals);
    expect(decodeBracket(token)?.slice(0, 2)).toMatchObject([
      { title: "Same title", releaseYear: 1982 }, { title: "Same title", releaseYear: 2011 },
    ]);
    expect(decodeBracket(legacy)?.[0]).toMatchObject({ title: "Same title", releaseYear: null });
    expect(decodeBracket(`${legacy}~1982.2011.0`)).toBeNull();
    expect(decodeBracket(`${legacy}~1982.2011.00.0`)).toBeNull();
  });

  it.each([[18, 59, 10], [19, 0, 11], [19, 15, 11]])(
    "keeps the 7 pm alarm in the future when exporting at %i:%i",
    (hour, minute, day) => {
      const now = new Date(2026, 9, 10, hour, minute);
      const start = new Date(2026, 9, day, 19, 30).toISOString().replace(/[-:]/g, "").replace(".000", "");
      expect(bracketCalendar(a, "https://watchlog.example", now)).toContain(`DTSTART:${start}\r\n`);
    },
  );
});
