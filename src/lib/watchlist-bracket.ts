import { cleanListText, decodeCustomListToken, encodeCustomListToken, MAX_LIST_TOKEN_LENGTH, resolveSharedListMovies } from "./custom-list-share";
import { movieKey, type DiscoveryMovie } from "./discovery-types";
import { STARTER_CATALOG } from "./starter-catalog";
import { movieNightCalendar, nextMovieNight } from "./tonight-plan";

const BRACKET_PATH = "/bracket";
const BRACKET_NAME = "Watchlist Bracket Showdown";
export type BracketSize = 4 | 8;

const isFilm = (movie: DiscoveryMovie) => movie.mediaType === "MOVIE"
  && Number.isSafeInteger(movie.tmdbId) && movie.tmdbId > 0 && movie.tmdbId <= 9_999_999_999
  && Boolean(cleanListText(movie.title, 60));

function uniqueFilms(movies: DiscoveryMovie[]) {
  const films = new Map<number, DiscoveryMovie>();
  for (const movie of movies) if (isFilm(movie) && !films.has(movie.tmdbId)) films.set(movie.tmdbId, movie);
  return [...films.values()];
}

export function bracketLineup(saved: DiscoveryMovie[], starters = STARTER_CATALOG) {
  const films = uniqueFilms(saved);
  return {
    films: (films.length < 4 ? uniqueFilms([...films, ...starters]) : films).slice(0, 8),
    usesStarters: films.length < 4,
  };
}

export function bracketMatch<T>(films: readonly T[], picks: readonly (0 | 1)[]) {
  let round = films;
  let played = 0;
  while (round.length > 1) {
    const winners: T[] = [];
    for (let index = 0; index < round.length; index += 2) {
      const pair: [T, T] = [round[index], round[index + 1]];
      if (played === picks.length) return { pair, round: round.length as BracketSize | 2, winner: null };
      winners.push(pair[picks[played++]]);
    }
    round = winners;
  }
  return { pair: null, round: null, winner: round[0] };
}

export function encodeBracket(films: DiscoveryMovie[]) {
  if ((films.length !== 4 && films.length !== 8) || uniqueFilms(films).length !== films.length) return null;
  const token = encodeCustomListToken({ name: BRACKET_NAME, movies: films.map(film => ({ ...film, title: cleanListText(film.title, 60) })) });
  if (!token) return null;
  const years = films.map(({ releaseYear }) => releaseYear && Number.isInteger(releaseYear) && releaseYear >= 1000 && releaseYear <= 9999 ? releaseYear : 0);
  return years.some(Boolean) ? `${token}~${years.join(".")}` : token;
}

export function decodeBracket(token: string | null) {
  if (!token || token.length > MAX_LIST_TOKEN_LENGTH + 40) return null;
  const [listToken, yearSuffix, extra] = token.split("~");
  if (extra !== undefined) return null;
  const payload = decodeCustomListToken(listToken);
  if (!payload || payload.name !== BRACKET_NAME || payload.description
    || (payload.films.length !== 4 && payload.films.length !== 8)
    || payload.films.some(film => film.mediaType !== "MOVIE")) return null;
  const films = resolveSharedListMovies(payload);
  if (yearSuffix === undefined) return films;
  const years = yearSuffix.split(".");
  if (years.length !== films.length || years.some(year => !/^(?:0|[1-9]\d{3})$/.test(year))) return null;
  return films.map((film, index) => ({ ...film, releaseYear: film.releaseYear ?? (Number(years[index]) || null) }));
}

export function bracketPath(token: string, winnerIndex?: number) {
  const query = new URLSearchParams({ b: token });
  if (winnerIndex !== undefined) query.set("w", String(winnerIndex));
  return `${BRACKET_PATH}?${query}`;
}

export function readBracketLink(token: string | null, winner: string | null) {
  const films = decodeBracket(token);
  if (!token || !films) return null;
  const winnerIndex = winner !== null && /^[0-7]$/.test(winner) ? Number(winner) : -1;
  return { token, films, winner: films[winnerIndex] ?? null, winnerIndex };
}

export function bracketCalendar(movie: DiscoveryMovie, winnerUrl: string, now = new Date()) {
  const startsAt = nextMovieNight(new Date(now.getTime() + 30 * 60_000));
  return movieNightCalendar({
    id: `bracket-${movie.tmdbId}-${new Date(startsAt).getTime()}`,
    movieKey: movieKey(movie),
    startsAt,
  }, movie, winnerUrl, now);
}
