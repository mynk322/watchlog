import { afterEach, describe, expect, it, vi } from "vitest";
import { ensureDailyDrop } from "./daily-drop";
import type { DiscoveryMovie } from "./discovery-types";
import {
  buildMysteryClues, buildMysteryShareText, createMysteryMatch, ensureMysteryMatch, getMysteryMatch,
  mysteryMatchShareUrl, mysteryMatchStreak, parseMysteryChallenge, playMysteryMatch, subscribeMysteryMatch,
} from "./mystery-match";

const day = "2026-12-16";
const yesterday = "2026-12-15";
const tomorrow = "2026-12-17";
const key = "watchlog:mystery-match:v1";
const film = (id: number, title = `Secret Example ${id}`): DiscoveryMovie => ({
  tmdbId: id, mediaType: "MOVIE", title, releaseYear: 2014, releaseDate: "2014-06-03",
  posterUrl: null, backdropUrl: null, overview: `${title} investigates a disappearance.`,
  genres: ["Crime", "Thriller"], runtime: 122, voteAverage: 8.3, voteCount: 4500,
});
const ranked = [film(101), film(102), film(103), film(104), film(105)];

function storage() {
  const values = new Map<string, string>();
  const window = new EventTarget();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  vi.stubGlobal("window", window);
  return values;
}

afterEach(() => vi.unstubAllGlobals());

describe("daily Mystery Match", () => {
  it("uses the highest eligible film outside today's actual Daily Drop", () => {
    storage();
    ensureDailyDrop(day, [ranked[0], ranked[2], ranked[4]]);
    const ineligible = { ...film(106), voteCount: 25 };
    expect(ensureMysteryMatch(day, [ineligible, ...ranked])?.movie).toEqual(ranked[1]);
  });

  it("falls back to the best eligible film for a small pool and never invents a pick", () => {
    const drop = { day, picks: ranked.slice(0, 2), days: [day] };
    const ineligible = { ...film(106), mediaType: "TV" as const };
    expect(createMysteryMatch(null, day, [ineligible, ...drop.picks], drop)?.movie).toBe(ranked[0]);
    expect(createMysteryMatch(null, day, [ineligible], drop)).toBeNull();
    expect(createMysteryMatch(null, day, ranked, { ...drop, day: yesterday })?.movie).toBe(ranked[0]);
  });

  it("freezes a pick across ranking changes and refuses to replace or play a newer edition on a stale remount", () => {
    const values = storage();
    const original = ensureMysteryMatch(day, ranked);
    expect(original?.movie).toBe(ranked[3]);
    expect(ensureMysteryMatch(day, [ranked[0]])).toBe(original);
    const saved = values.get(key);
    expect(ensureMysteryMatch(yesterday, [ranked[0]])).toBe(original);
    playMysteryMatch(yesterday, "reveal");
    expect(values.get(key)).toBe(saved);
    expect(ensureMysteryMatch(tomorrow, [ranked[0]])?.movie).toBe(ranked[0]);
  });

  it("records the exact clue count once and carries only reveal days into its streak", () => {
    storage();
    const changed = vi.fn();
    const unsubscribe = subscribeMysteryMatch(changed);
    expect(ensureMysteryMatch(yesterday, ranked)).toMatchObject({ cluesUnlocked: 1, days: [] });
    playMysteryMatch(yesterday, "reveal");
    expect(getMysteryMatch()).toMatchObject({ cluesUsedToReveal: 1, days: [yesterday] });
    expect(ensureMysteryMatch(day, [])).toBeNull();
    expect(getMysteryMatch()?.days).toEqual([yesterday]);
    expect(ensureMysteryMatch(day, ranked)).toMatchObject({ cluesUsedToReveal: null, days: [yesterday] });
    playMysteryMatch(day, "clue");
    playMysteryMatch(day, "clue");
    playMysteryMatch(day, "clue");
    expect(getMysteryMatch()).toMatchObject({ cluesUnlocked: 3, revealed: false });
    playMysteryMatch(day, "reveal");
    playMysteryMatch(day, "clue");
    playMysteryMatch(day, "reveal");
    expect(getMysteryMatch()).toMatchObject({ cluesUnlocked: 3, revealed: true, cluesUsedToReveal: 3, days: [yesterday, day] });
    expect(mysteryMatchStreak(getMysteryMatch(), day)).toEqual({ current: 2, best: 2, total: 2 });
    expect(changed).toHaveBeenCalledTimes(6);
    unsubscribe();
    ensureMysteryMatch(tomorrow, ranked);
    expect(changed).toHaveBeenCalledTimes(6);
  });

  it("keeps device and account snapshots independent and validates reloaded storage", () => {
    const values = storage();
    ensureMysteryMatch(day, ranked);
    ensureMysteryMatch(day, [{ ...ranked[0], director: "Jane Director" }], "abc");
    playMysteryMatch(day, "clue", "abc");
    playMysteryMatch(day, "reveal", "abc");
    const accountKey = `${key}:account:abc`;
    const snapshot = values.get(accountKey)!;
    expect(JSON.parse(snapshot)).toMatchObject({ day, revealed: true, cluesUsedToReveal: 2, days: [day] });
    values.set(accountKey, "{not json");
    expect(getMysteryMatch("abc")).toBeNull();
    values.set(accountKey, snapshot);
    expect(getMysteryMatch("abc")?.movie.director).toBe("Jane Director");
    expect(getMysteryMatch()).toMatchObject({ revealed: false, cluesUnlocked: 1, movie: ranked[3] });
    expect(getMysteryMatch("other")).toBeNull();
  });

  it("stays playable when storage reads and writes are blocked", () => {
    vi.stubGlobal("localStorage", {
      getItem() { throw new Error("blocked"); },
      setItem() { throw new Error("blocked"); },
    });
    vi.stubGlobal("window", new EventTarget());
    const scope = "blocked-storage";
    expect(getMysteryMatch(scope)).toBeNull();
    expect(ensureMysteryMatch(day, ranked, scope)?.movie).toBe(ranked[3]);
    playMysteryMatch(day, "clue", scope);
    playMysteryMatch(day, "reveal", scope);
    expect(ensureMysteryMatch(day, [ranked[0]], scope)).toMatchObject({ revealed: true, cluesUsedToReveal: 2, movie: ranked[3] });
  });
});

describe("spoiler-free clues and sharing", () => {
  it("provides three clues without quoting the title or synopsis", () => {
    const movie = film(101);
    const clues = buildMysteryClues(movie);
    expect(clues).toEqual({
      vibe: { tags: ["Crime", "Thriller"], mood: "Shady dealings" },
      era: { decade: "2010s", runtime: "122 min" },
      acclaim: { rating: "★ 8.3 / 10", hint: "Critically acclaimed" },
    });
    expect(JSON.stringify(clues)).not.toContain(movie.title);
    expect(buildMysteryClues({ ...movie, director: "Jane Director" }).acclaim.hint).toBe("Directed by Jane Director");
    const titleOverlap = { ...movie, title: "Crime", director: "Crime Name" };
    expect(JSON.stringify(buildMysteryClues(titleOverlap))).not.toContain("Crime");
  });

  it("supplies fallback clues when year, runtime and genres are missing", () => {
    const clues = buildMysteryClues({ ...film(101), releaseYear: null, releaseDate: null, runtime: null, genres: [] });
    expect(clues.vibe).toEqual({ tags: [], mood: "Mood under wraps" });
    expect(clues.era).toEqual({ decade: "Decade unknown", runtime: "Feature length" });
  });

  it("shares only the edition, clue count and optional reaction", () => {
    const shareUrl = mysteryMatchShareUrl(day, 2, "https://watchlog.example/other?film=secret#spoiler");
    expect(shareUrl).toBe("https://watchlog.example/?mystery=2026-12-16&clues=2#mystery-match");
    expect(buildMysteryShareText({ day, cluesUsed: 2, outcome: "love", shareUrl })).toBe(
      `Watchlog Mystery Match · ${day}\n🟩 🟩 ⬜\nRevealed in 2/3 clues · Loved\n${shareUrl}`,
    );
    expect(buildMysteryShareText({ day, cluesUsed: 1, shareUrl: mysteryMatchShareUrl(day, 1) })).toContain("🟩 ⬜ ⬜\nRevealed in 1/3 clues · Unmasked");
    expect(buildMysteryShareText({ day, cluesUsed: 3, outcome: "save", shareUrl: mysteryMatchShareUrl(day, 3) })).toContain("🟩 🟩 🟩\nRevealed in 3/3 clues · Saved to watchlist");
  });

  it("validates the day and optional clue count from an incoming friend link", () => {
    expect(parseMysteryChallenge(new URL(mysteryMatchShareUrl(day, 2)).searchParams)).toEqual({ day, cluesUsed: 2 });
    expect(parseMysteryChallenge(new URLSearchParams({ mystery: day }))).toEqual({ day, cluesUsed: null });
    for (const query of ["", "clues=2", "mystery=2026-02-30", "mystery=2026-1-01", `mystery=${day}&clues=0`, `mystery=${day}&clues=04`, `mystery=${day}&clues=`]) {
      expect(parseMysteryChallenge(new URLSearchParams(query))).toBeNull();
    }
  });
});
