import { describe, expect, it } from "vitest";
import { buildMovieNightIcs, movieNightFilename, resolveMovieNightSlot, type MovieNightPreset } from "./movie-night-calendar";

const movie = { tmdbId: 1, mediaType: "MOVIE" as const, title: "The Film", runtime: 115 };
const event = {
  movie, appUrl: "https://watchlog.example/?film=1%3AMOVIE",
  watchUrl: "https://www.themoviedb.org/movie/1/watch?locale=IN",
  startsAt: new Date("2026-12-25T20:00:00+05:30"), now: new Date("2026-12-25T07:45:15-08:00"), uid: "movie-night@example.com",
};
const unfold = (ics: string) => ics.replace(/\r\n /g, "");

describe("movie night presets", () => {
  it.each<[MovieNightPreset, number, number, number, number]>([
    ["tonight", 25, 19, 59, 25], ["tonight", 25, 20, 0, 26], ["tonight", 27, 23, 59, 28],
    ["friday", 24, 21, 0, 25], ["friday", 25, 19, 59, 25], ["friday", 25, 20, 0, 32], ["friday", 26, 9, 0, 32],
    ["weekend", 25, 21, 0, 26], ["weekend", 26, 19, 59, 26], ["weekend", 26, 20, 0, 33], ["weekend", 27, 9, 0, 33],
  ])("%s on December %i at %i:%i chooses local 20:00 on day %i", (preset, day, hour, minute, expectedDay) => {
    const now = new Date(2026, 11, day, hour, minute);
    const slot = resolveMovieNightSlot(preset, now);
    expect(slot).toEqual(new Date(2026, 11, expectedDay, 20));
    expect(slot.getTime()).toBeGreaterThan(now.getTime());
  });
});

describe("movie night calendar", () => {
  it("writes UTC stamps, runtime, watch and app links, and a 30-minute display reminder", () => {
    const ics = unfold(buildMovieNightIcs(event));
    expect(ics).toContain("UID:movie-night@example.com\r\nDTSTAMP:20261225T154515Z\r\nDTSTART:20261225T143000Z\r\nDTEND:20261225T162500Z");
    expect(ics).toContain(`SUMMARY:Movie night: The Film\r\nDESCRIPTION:Runtime: 1h 55m\\nWhere to watch: ${event.watchUrl}\r\nURL:${event.appUrl}\r\n`);
    expect(ics).toContain("BEGIN:VALARM\r\nTRIGGER:-PT30M\r\nACTION:DISPLAY\r\nDESCRIPTION:Movie night: The Film\r\nEND:VALARM");
    expect(ics.endsWith("END:VEVENT\r\nEND:VCALENDAR\r\n")).toBe(true);
  });

  it.each([null, 0, -1])("uses a labeled 120-minute estimate for runtime %s", runtime => {
    const ics = buildMovieNightIcs({ ...event, movie: { ...movie, runtime } });
    expect(ics).toContain("DTEND:20261225T163000Z\r\n");
    expect(ics).toContain("DESCRIPTION:Runtime: 2h (estimated)\\n");
  });

  it("folds at 75 UTF-8 octets and escapes text without adding injected calendar fields", () => {
    const title = `${"映画🎬".repeat(18)}, semi; slash\\\r\nEND:VEVENT\rATTENDEE:bad\nBEGIN:VEVENT`;
    const ics = buildMovieNightIcs({ ...event, movie: { ...movie, title }, uid: "safe\r\nATTENDEE:bad",
      appUrl: `${event.appUrl}\r\nATTENDEE:bad`, watchUrl: `${event.watchUrl}\nBEGIN:VEVENT` });
    expect(ics.split("\r\n").every(line => !/[\r\n]/.test(line) && new TextEncoder().encode(line).length <= 75)).toBe(true);
    expect(ics.split("\r\n").some(line => line.startsWith(" "))).toBe(true);
    const unfolded = unfold(ics);
    expect(unfolded).toContain(`${"映画🎬".repeat(18)}\\, semi\\; slash\\\\\\nEND:VEVENT\\nATTENDEE:bad\\nBEGIN:VEVENT`);
    expect(unfolded).toContain(`Where to watch: ${event.watchUrl}\\nBEGIN:VEVENT\r\n`);
    expect(unfolded.match(/^BEGIN:VEVENT\r$/gm)).toHaveLength(1);
    expect(unfolded.match(/^END:VEVENT\r$/gm)).toHaveLength(1);
    expect(unfolded).not.toMatch(/^ATTENDEE:/m);
  });

  it("rejects unsafe app links and uses a safe downloadable filename", () => {
    expect(() => buildMovieNightIcs({ ...event, appUrl: "javascript:alert(1)" })).toThrow("Invalid Watchlog link");
    expect(movieNightFilename("../映画: The Film!")).toBe("watchlog-映画-The-Film.ics");
    expect(movieNightFilename("")).toBe("watchlog-movie-night.ics");
  });
});
