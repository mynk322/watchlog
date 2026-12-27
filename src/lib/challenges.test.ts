import { describe, expect, it } from "vitest";
import { boardProgress, challengeBadges, challengeBoards, challengeFilms, squareIdeas, type ChallengeBoard } from "./challenges";
import type { TasteEntry, WatchReaction } from "./discovery-types";
import { watchAction } from "./watch-log";

let id = 0;
function entry(genres: string[], options: { releaseYear?: number; action?: TasteEntry["action"]; reaction?: WatchReaction; watchedAt?: string; note?: string } = {}): TasteEntry {
  id++;
  const { releaseYear = 2015, reaction, watchedAt = "2026-12-05T12:00:00.000Z", note = "" } = options;
  return {
    movie: { tmdbId: id, mediaType: "MOVIE", title: `Film ${id}`, releaseYear, posterUrl: null, backdropUrl: null, overview: "", genres, runtime: null, voteAverage: 7 },
    action: reaction ? watchAction(reaction) : options.action ?? "seen", updatedAt: watchedAt,
    ...(reaction ? { watchLog: { reaction, note, loggedAt: watchedAt } } : {}),
  };
}
const board = (boardId: ChallengeBoard["id"], day = "2026-12-20") => challengeBoards(day).find(item => item.id === boardId)!;

describe("challengeBoards", () => {
  it("builds four distinct 3x3 boards and rotates the monthly squares", () => {
    const boards = challengeBoards("2026-12-20");
    expect(boards.map(item => item.id)).toEqual(["monthly", "seasonal", "passport", "time-machine"]);
    for (const item of boards) expect(new Set(item.squares.map(square => square.id)).size).toBe(9);
    expect(board("monthly").title).toBe("December Marquee");
    expect(board("monthly").squares.map(square => square.id)).not.toEqual(board("monthly", "2027-01-20").squares.map(square => square.id));
  });
  it("keeps one winter across the new year", () => {
    const window = { start: Date.UTC(2026, 11, 1), end: Date.UTC(2027, 2, 1) };
    for (const day of ["2026-12-01", "2027-01-15", "2027-02-28"]) expect(board("seasonal", day).window).toEqual(window);
    expect(board("seasonal", "2027-03-01")).toMatchObject({ title: "Spring Refresh", window: { start: Date.UTC(2027, 2, 1), end: Date.UTC(2027, 5, 1) } });
    expect(board("seasonal", "2027-11-30")).toMatchObject({ title: "Spooky Autumn", window: { start: Date.UTC(2027, 8, 1), end: Date.UTC(2027, 11, 1) } });
  });
});

describe("challengeFilms", () => {
  it("counts Watched, Loved and Diary films only", () => {
    const series = entry(["Drama"]);
    series.movie.mediaType = "TV";
    const films = challengeFilms([
      entry(["Drama"], { action: "seen" }), entry(["Drama"], { action: "love" }), entry(["Drama"], { action: "dislike" }),
      entry(["Drama"], { action: "save" }), entry(["Drama"], { action: "pass" }), entry(["Drama"], { reaction: "skip" }), series,
      entry(["Drama"], { reaction: "liked", note: "Lovely" }),
    ]);
    expect(films).toHaveLength(4);
    expect(films.filter(film => film.loved)).toHaveLength(2);
    expect(films.filter(film => film.watchedAt !== null)).toHaveLength(1);
    expect(films.filter(film => film.note)).toHaveLength(1);
  });
});

describe("boardProgress", () => {
  it("lets one film stamp only one square", () => {
    const films = challengeFilms([entry(["Action", "Comedy", "Drama"])]);
    expect(boardProgress(board("passport"), films)).toMatchObject({ filled: 1, lines: [], toNextLine: 2 });
  });
  it("arranges films to complete a line regardless of logging order", () => {
    // The first film could take Action or Romance; only Action finishes the top row.
    const films = challengeFilms([entry(["Action", "Romance"]), entry(["Comedy"]), entry(["Drama"])]);
    const result = boardProgress(board("passport"), films);
    expect(result.lines).toEqual([[0, 1, 2]]);
    expect(result.films.slice(0, 3).map(film => film?.movie.genres[0])).toEqual(["Action", "Comedy", "Drama"]);
  });
  it("fills the whole board", () => {
    const films = challengeFilms(["Action", "Comedy", "Drama", "Horror", "Animation", "Romance", "Science Fiction", "Crime", "Fantasy"].map(name => entry([name])));
    expect(boardProgress(board("passport"), films)).toMatchObject({ filled: 9, toNextLine: 0, lines: { length: 8 } });
  });
  it("only counts diary watches inside a dated board's window, but any watch on themed boards", () => {
    const films = challengeFilms([
      entry(["Comedy"], { action: "seen" }),
      entry(["Family"], { reaction: "loved", watchedAt: "2026-11-30T23:59:59.999Z" }),
      entry(["Fantasy"], { reaction: "meh", watchedAt: "2026-12-01T00:00:00.000Z" }),
    ]);
    expect(boardProgress(board("seasonal"), films).films.flatMap(film => film ? film.movie.genres : [])).toEqual(["Fantasy"]);
    expect(boardProgress(board("passport"), films).filled).toBe(2);
  });
  it("keeps the first watch date when a diary entry is edited later", () => {
    const edited = entry(["Family"], { reaction: "liked", watchedAt: "2026-10-02T00:00:00.000Z" });
    edited.watchLog!.watchedAt = edited.watchLog!.loggedAt;
    edited.watchLog!.loggedAt = "2026-12-10T00:00:00.000Z";
    expect(boardProgress(board("seasonal"), challengeFilms([edited])).filled).toBe(0);
  });
});

describe("squareIdeas", () => {
  const movie = (...genres: string[]) => entry(genres).movie;
  it("skips films an earlier open square would take", () => {
    const both = movie("Action", "Science Fiction");
    const sciFi = movie("Science Fiction");
    expect(squareIdeas(board("passport"), [], "genre-Science Fiction", [both, sciFi], "2026-12-20")).toEqual([sciFi]);
  });
  it("offers a multi-genre film once the earlier square is stamped", () => {
    const films = challengeFilms([entry(["Action"])]);
    const both = movie("Action", "Science Fiction");
    const ideas = squareIdeas(board("passport"), films, "genre-Science Fiction", [films[0].movie, both], "2026-12-20");
    expect(ideas).toEqual([both]);
    expect(boardProgress(board("passport"), [...films, ...challengeFilms([{ movie: both, action: "seen", updatedAt: "2026-12-20T00:00:00.000Z" }])]).films[6]?.movie).toBe(both);
  });
  it("suggests for loved squares on dated boards and caps the list", () => {
    const movies = Array.from({ length: 5 }, () => movie("Western"));
    expect(squareIdeas(board("seasonal"), [], "loved", movies, "2026-12-20")).toEqual(movies.slice(0, 3));
  });
});

describe("challengeBadges", () => {
  const earned = (entries: TasteEntry[], day: string) => challengeBadges(challengeFilms(entries), day).filter(badge => badge.earned).map(badge => badge.id);
  it("starts locked", () => expect(earned([], "2026-12-20")).toEqual([]));
  it("keeps badges from earlier periods", () => {
    const winter = [["Family"], ["Fantasy"], ["Romance"]].map(genres => entry(genres, { reaction: "liked" }));
    expect(earned(winter, "2027-06-15")).toEqual(expect.arrayContaining(["first-stamp", "bingo"]));
  });
  it("awards a full house and triple feature", () => {
    const films = ["Action", "Comedy", "Drama", "Horror", "Animation", "Romance", "Science Fiction", "Crime", "Fantasy"].map(name => entry([name]));
    expect(earned(films, "2026-12-20")).toEqual(["first-stamp", "bingo", "triple", "full-house"]);
  });
});
