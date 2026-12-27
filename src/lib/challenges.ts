import { movieKey, type DiscoveryMovie, type TasteEntry } from "./discovery-types";
import { isDiscoveryDay } from "./discovery-day";
import { parseWatchLog } from "./watch-log";

/** A film someone has watched, with the diary details when it was logged. */
export interface ChallengeFilm {
  movie: DiscoveryMovie;
  loved: boolean;
  note: boolean;
  /** UTC timestamp of the first diary watch; undated for plain Watched/Loved choices. */
  watchedAt: number | null;
}

export interface ChallengeSquare {
  id: string;
  label: string;
  matches: (film: ChallengeFilm) => boolean;
}

export type BoardId = "monthly" | "seasonal" | "passport" | "time-machine";

export interface ChallengeBoard {
  id: BoardId;
  title: string;
  subtitle: string;
  /** Null boards count everything in Watched; dated boards only count diary watches inside [start, end). */
  window: { start: number; end: number } | null;
  squares: ChallengeSquare[];
}

export interface BoardProgress {
  board: ChallengeBoard;
  films: (ChallengeFilm | null)[];
  filled: number;
  /** Completed rows, columns and diagonals as square indexes. */
  lines: number[][];
  /** Squares still needed to finish the closest open line. */
  toNextLine: number;
}

export const BINGO_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

export function challengeFilms(entries: TasteEntry[]): ChallengeFilm[] {
  const films = new Map<string, ChallengeFilm>();
  for (const entry of entries) {
    if (entry.movie.mediaType !== "MOVIE" || !["love", "dislike", "seen"].includes(entry.action)) continue;
    const log = parseWatchLog(entry.watchLog);
    films.set(movieKey(entry.movie), {
      movie: entry.movie,
      loved: entry.action === "love",
      note: !!log && log.reaction !== "skip" && log.note.length > 0,
      watchedAt: log && log.reaction !== "skip" ? Date.parse(log.watchedAt ?? log.loggedAt) : null,
    });
  }
  return [...films.values()];
}

const square = (id: string, label: string, matches: ChallengeSquare["matches"]): ChallengeSquare => ({ id, label, matches });
const genre = (name: string, label = name) => square(`genre-${name}`, label, film => film.movie.genres.includes(name));
const released = (id: string, label: string, from: number, to: number) =>
  square(id, label, ({ movie }) => movie.releaseYear !== null && movie.releaseYear >= from && movie.releaseYear <= to);
const loved = square("loved", "A film you loved", film => film.loved);
const note = square("note", "Leave a diary note", film => film.note);
const acclaimed = square("acclaimed", "Rated 8+ on TMDB", film => film.movie.voteAverage >= 8);
const vintage = released("vintage", "Made before 1990", 1800, 1989);
const millennium = released("millennium", "A 2000s film", 2000, 2009);
const recent = released("recent", "A 2020s film", 2020, 2029);
const lovedGenre = (name: string, label: string) => square(`loved-${name}`, label, film => film.loved && film.movie.genres.includes(name));

const MONTHLY_POOL = [
  genre("Comedy"), genre("Thriller"), vintage, loved, genre("Animation"), genre("Science Fiction", "Sci-Fi"), note,
  genre("Romance"), recent, genre("Drama"), acclaimed, genre("Action"), genre("Crime"), millennium,
  genre("Adventure"), genre("Mystery"), genre("Fantasy"), genre("Horror"),
];

const SEASONS = [
  { title: "Cosy Winter", squares: [genre("Family"), genre("Fantasy"), genre("Romance"), genre("Animation"), loved, genre("Drama"), genre("Comedy"), note, vintage] },
  { title: "Spring Refresh", squares: [genre("Romance"), genre("Comedy"), recent, genre("Adventure"), loved, genre("Animation"), genre("Drama"), note, acclaimed] },
  { title: "Summer Blockbuster", squares: [genre("Action"), genre("Adventure"), genre("Science Fiction", "Sci-Fi"), genre("Comedy"), loved, millennium, genre("Fantasy"), vintage, recent] },
  { title: "Spooky Autumn", squares: [genre("Horror"), genre("Mystery"), genre("Thriller"), genre("Crime"), lovedGenre("Thriller", "A thriller you loved"), genre("Fantasy"), vintage, note, genre("Animation")] },
];

/** Boards for the UTC month and season containing `day`. */
export function challengeBoards(day: string): ChallengeBoard[] {
  if (!isDiscoveryDay(day)) throw new Error("A valid challenge day is required.");
  const date = new Date(day);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const monthName = date.toLocaleDateString("en", { month: "long", timeZone: "UTC" });
  const offset = ((year * 12 + month) * 5) % MONTHLY_POOL.length;
  // December belongs to the winter that runs into the following year.
  const season = Math.floor(((month + 1) % 12) / 3);
  const seasonYear = month === 11 ? year + 1 : year;
  const seasonStart = Date.UTC(seasonYear, season * 3 - 1, 1);
  const seasonEnd = Date.UTC(seasonYear, season * 3 + 2, 1);
  return [
    {
      id: "monthly", title: `${monthName} Marquee`, subtitle: `Diary watches in ${monthName} ${year}`,
      window: { start: Date.UTC(year, month, 1), end: Date.UTC(year, month + 1, 1) },
      squares: Array.from({ length: 9 }, (_, index) => MONTHLY_POOL[(offset + index) % MONTHLY_POOL.length]),
    },
    {
      id: "seasonal", title: SEASONS[season].title,
      subtitle: `Diary watches, ${season === 0 ? `December ${seasonYear - 1} – February ${seasonYear}` : `${["March – May", "June – August", "September – November"][season - 1]} ${year}`}`,
      window: { start: seasonStart, end: seasonEnd }, squares: SEASONS[season].squares,
    },
    {
      id: "passport", title: "Genre Passport", subtitle: "Everything you’ve watched, any time", window: null,
      squares: [genre("Action"), genre("Comedy"), genre("Drama"), genre("Horror"), genre("Animation"), genre("Romance"), genre("Science Fiction", "Sci-Fi"), genre("Crime"), genre("Fantasy")],
    },
    {
      id: "time-machine", title: "Time Machine", subtitle: "Everything you’ve watched, any time", window: null,
      squares: [
        released("classic", "Made before 1970", 1800, 1969), released("70s", "A 1970s film", 1970, 1979), released("80s", "A 1980s film", 1980, 1989),
        released("90s", "A 1990s film", 1990, 1999), square("loved-classic", "Loved a pre-2000 film", film => film.loved && film.movie.releaseYear !== null && film.movie.releaseYear < 2000),
        millennium, released("10s", "A 2010s film", 2010, 2019), recent, acclaimed,
      ],
    },
  ];
}

export const fitsWindow = (board: ChallengeBoard, film: ChallengeFilm) =>
  !board.window || film.watchedAt !== null && film.watchedAt >= board.window.start && film.watchedAt < board.window.end;

/** Give each square its own film, or return null when the chosen squares can't all be filled. */
function assign(squares: number[], candidates: number[][]) {
  const owner = new Map<number, number>();
  const place = (index: number, visited: Set<number>): boolean => candidates[index].some(film => {
    if (visited.has(film)) return false;
    visited.add(film);
    const current = owner.get(film);
    if (current !== undefined && !place(current, visited)) return false;
    owner.set(film, index);
    return true;
  });
  return squares.every(index => place(index, new Set())) ? owner : null;
}

const completedLines = (filled: (index: number) => boolean) => BINGO_LINES.filter(line => line.every(filled));

// Every way of stamping a 3x3 board, best first: most lines, then most squares.
const ARRANGEMENTS = Array.from({ length: 512 }, (_, mask) => {
  const squares = Array.from({ length: 9 }, (_, index) => index).filter(index => mask & (1 << index));
  return { squares, lines: completedLines(index => !!(mask & (1 << index))).length };
}).sort((a, b) => b.lines - a.lines || b.squares.length - a.squares.length);

/** One film fills at most one square per board, arranged in the player's favour. */
export function boardProgress(board: ChallengeBoard, films: ChallengeFilm[]): BoardProgress {
  const eligible = films.filter(film => fitsWindow(board, film))
    .sort((a, b) => (a.watchedAt ?? 0) - (b.watchedAt ?? 0) || movieKey(a.movie).localeCompare(movieKey(b.movie)));
  // Nine candidates always leave one spare after the other eight squares, so more are never needed.
  const candidates = board.squares.map(item => eligible.flatMap((film, index) => item.matches(film) ? [index] : []).slice(0, 9));
  let owner = new Map<number, number>();
  for (const arrangement of ARRANGEMENTS) {
    const result = assign(arrangement.squares, candidates);
    if (result) { owner = result; break; }
  }
  const placed: (ChallengeFilm | null)[] = Array(9).fill(null);
  for (const [film, index] of owner) placed[index] = eligible[film];
  const lines = completedLines(index => !!placed[index]);
  const open = BINGO_LINES.map(line => line.filter(index => !placed[index]).length).filter(Boolean);
  return { board, films: placed, filled: owner.size, lines, toNextLine: open.length ? Math.min(...open) : 0 };
}

/** Films that would stamp an open square, rather than be taken by another square, once watched on `day`. */
export function squareIdeas(board: ChallengeBoard, films: ChallengeFilm[], squareId: string, movies: DiscoveryMovie[], day: string, limit = 3): DiscoveryMovie[] {
  const index = board.squares.findIndex(item => item.id === squareId);
  const watched = new Set(films.map(film => movieKey(film.movie)));
  const watchedAt = Date.parse(`${day.slice(0, 10)}T23:59:59.999Z`);
  const ideas: DiscoveryMovie[] = [];
  for (const movie of movies) {
    if (ideas.length === limit) break;
    if (index < 0 || watched.has(movieKey(movie))) continue;
    // Assume no more than the square asks for, so a loved or note square elsewhere doesn't claim the film.
    const film = [[false, false], [true, false], [false, true]]
      .map(([loved, note]) => ({ movie, loved, note, watchedAt }))
      .find(board.squares[index].matches);
    if (film && boardProgress(board, [...films, film]).films[index]) ideas.push(movie);
  }
  return ideas;
}

export interface ChallengeBadge { id: string; label: string; goal: string; earned: boolean }

/** Derived from the library and diary on every visit, including past months and seasons. */
export function challengeBadges(films: ChallengeFilm[], day: string): ChallengeBadge[] {
  const months = new Set([day.slice(0, 7), ...films.flatMap(film => film.watchedAt === null ? [] : [new Date(film.watchedAt).toISOString().slice(0, 7)])]);
  const boards = new Map<string, ChallengeBoard>();
  for (const month of months) {
    for (const board of challengeBoards(`${month}-01`)) boards.set(`${board.id}:${board.window?.start ?? ""}`, board);
  }
  const results = [...boards.values()].map(board => boardProgress(board, films));
  const best = (value: (result: BoardProgress) => number) => Math.max(0, ...results.map(value));
  return [
    { id: "first-stamp", label: "First Stamp", goal: "Fill any square", earned: best(r => r.filled) >= 1 },
    { id: "bingo", label: "Bingo!", goal: "Complete a line of three", earned: best(r => r.lines.length) >= 1 },
    { id: "triple", label: "Triple Feature", goal: "Three lines on one board", earned: best(r => r.lines.length) >= 3 },
    { id: "full-house", label: "Full House", goal: "Fill all nine squares on a board", earned: best(r => r.filled) === 9 },
    { id: "regular", label: "Season Ticket", goal: "Bingo on three monthly boards", earned: results.filter(r => r.board.id === "monthly" && r.lines.length).length >= 3 },
  ];
}
