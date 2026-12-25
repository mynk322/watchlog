import { describe, expect, it } from "vitest";
import snapshot from "./filmography-snapshot.json";
import type { TasteEntry } from "./discovery-types";
import { FILMOGRAPHY_LIMIT, filmographyProgress, filmStatus, selectFilmography, type FilmCredit } from "./filmography";
import { STARTER_CATALOG } from "./starter-catalog";

const credit = (tmdbId: number, overrides: Partial<FilmCredit> = {}): FilmCredit => ({
  tmdbId, title: `Film ${tmdbId}`, releaseDate: "2020-01-01", posterUrl: "https://image.tmdb.org/t/p/original/p.jpg",
  backdropUrl: null, overview: "", genres: ["Drama"], voteAverage: 7, voteCount: 500, popularity: 1,
  job: "Director", order: 0, character: "Lead", ...overrides,
});
const ids = (result: ReturnType<typeof selectFilmography>) => result.films.map(film => film.tmdbId);
const movie = STARTER_CATALOG[0];
const entry = (action: TasteEntry["action"], watchedAt?: string): TasteEntry =>
  ({ movie, action, updatedAt: "2026-01-01T00:00:00Z", ...(watchedAt ? { watchLog: { watchedAt } } as Partial<TasteEntry> : {}) });

describe("selectFilmography", () => {
  it("keeps released, rated feature films once each, newest first", () => {
    const result = selectFilmography([
      credit(1, { releaseDate: "2001-05-05" }), credit(2), credit(2),
      credit(3, { releaseDate: "2030-01-01" }), credit(4, { releaseDate: null }), credit(5, { voteCount: 49 }),
      credit(6, { genres: ["Documentary"] }), credit(7, { genres: ["TV Movie"] }), credit(8, { job: "Producer" }),
    ], "director", "2026-01-01");
    expect(ids(result)).toEqual([2, 1]);
    expect(result.films[0]).toMatchObject({ mediaType: "MOVIE", releaseYear: 2020, runtime: null, posterUrl: "https://image.tmdb.org/t/p/w500/p.jpg" });
    expect(result.capped).toBe(false);
  });

  it("counts only leading acting roles, not cameos as themselves", () => {
    expect(ids(selectFilmography([
      credit(1), credit(2, { order: 10 }), credit(3, { order: undefined }), credit(4, { character: "Himself" }),
      credit(5, { character: "Narrator (uncredited)" }),
    ], "actor", "2026-01-01"))).toEqual([1]);
  });

  it("caps long careers at the most-rated films", () => {
    const result = selectFilmography(Array.from({ length: FILMOGRAPHY_LIMIT + 1 }, (_, i) => credit(i + 1, { voteCount: 100 + i })), "director", "2026-01-01");
    expect(result.capped).toBe(true);
    expect(result.films).toHaveLength(FILMOGRAPHY_LIMIT);
    expect(ids(result)).not.toContain(1);
  });
});

describe("filmography progress", () => {
  it("maps each choice to a status without losing a logged watch", () => {
    expect([undefined, entry("love"), entry("seen"), entry("dislike"), entry("save"), entry("pass"), entry("pass", "2026-01-01")].map(filmStatus))
      .toEqual(["unseen", "loved", "seen", "seen", "saved", "hidden", "seen"]);
  });

  it("counts watched films and offers only untouched ones to add", () => {
    const films = [1, 2, 3, 4, 5].map(tmdbId => ({ ...movie, tmdbId }));
    const progress = filmographyProgress(films, (["love", "seen", "save", "pass"] as const).map((action, i) => ({ ...entry(action), movie: films[i] })));
    expect(progress).toMatchObject({ total: 5, watched: 2, loved: 1, seen: 1, saved: 1, hidden: 1, unseen: 1, percent: 40, complete: false });
    expect(progress.remaining.map(film => film.tmdbId)).toEqual([5]);
  });

  it("is complete only when every film in a non-empty list was watched", () => {
    expect(filmographyProgress([movie], [entry("seen")])).toMatchObject({ percent: 100, complete: true });
    expect(filmographyProgress([], [])).toMatchObject({ percent: 0, complete: false });
  });
});

it("ships a consistent bundled snapshot", () => {
  const films = snapshot.films as Record<string, { tmdbId: number; mediaType: string; runtime: number | null }>;
  for (const person of snapshot.people) {
    expect(person.films.length).toBeGreaterThan(0);
    expect(person.films.length).toBeLessThanOrEqual(FILMOGRAPHY_LIMIT);
    for (const id of person.films) expect(films[id]).toMatchObject({ tmdbId: id, mediaType: "MOVIE" });
  }
});
