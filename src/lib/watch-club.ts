export const WATCH_CLUB_MAX_MEMBERS = 6;
export const WATCH_CLUB_MAX_FILMS = 50;
export const WATCH_CLUB_NAME_LIMIT = 60;
export const WATCH_CLUB_MEMBER_NAME_LIMIT = 30;
export const WATCH_CLUB_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
export const WATCH_CLUB_COOKIE = "wl_club";
export const clubCreatorKey = (id: string) => `watchlog:club-creator:${id}`;

export const CLUB_REACTIONS = { LOVED: "Loved", LIKED: "Liked", MEH: "Meh" } as const;
export type ClubReaction = keyof typeof CLUB_REACTIONS;
export const CLUB_REACTION_KINDS = Object.keys(CLUB_REACTIONS) as ClubReaction[];

export type ClubFilmInput = {
  tmdbId: number;
  title: string;
  posterUrl: string | null;
  releaseYear: number | null;
  rating: number | null;
  genres: string[];
};

export type ClubFilm = ClubFilmInput & {
  addedBy: number;
  addedByName: string;
  watchedAt: string | null;
  reactions: Record<ClubReaction, number>;
  myReaction: ClubReaction | null;
};

export type ClubState = {
  name: string;
  expiresAt: string;
  members: { id: number; displayName: string }[];
  me: number | null;
  films: ClubFilm[];
};

export type ClubAction =
  | { type: "add_film"; film: ClubFilmInput }
  | { type: "remove_film"; tmdbId: number }
  | { type: "toggle_watched"; tmdbId: number; watched: boolean }
  | { type: "react"; tmdbId: number; kind: ClubReaction };

export const isClubId = (value: string) => /^[a-f0-9]{32}$/.test(value);
export const isClubToken = (value: string) => /^[a-f0-9]{64}$/.test(value);
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown, limit: number) =>
  typeof value === "string" && !value.includes("\0") && value.trim().length <= limit ? value.trim() : "";
const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
const isTmdbId = (value: unknown): value is number => integer(value, 1, 2_147_483_647);
export const normalizeClubRating = (rating: number | null | undefined) => rating != null && rating > 0 ? rating : null;

export function parseClubCreate(value: unknown) {
  if (!record(value)) return null;
  const name = text(value.name, WATCH_CLUB_NAME_LIMIT);
  const displayName = text(value.displayName, WATCH_CLUB_MEMBER_NAME_LIMIT);
  return name && displayName ? { name, displayName } : null;
}

export function parseClubJoin(value: unknown) {
  const displayName = record(value) && text(value.displayName, WATCH_CLUB_MEMBER_NAME_LIMIT);
  return displayName ? { displayName } : null;
}

export function parseClubAction(value: unknown): ClubAction | null {
  if (!record(value)) return null;
  if (value.type === "add_film") {
    if (!record(value.film) || !isTmdbId(value.film.tmdbId)) return null;
    const { tmdbId, title, posterUrl, releaseYear, rating, genres } = value.film;
    const cleanTitle = text(title, 150);
    if (!cleanTitle || (posterUrl != null && (typeof posterUrl !== "string" || posterUrl.length > 500 ||
      !/^https:\/\/image\.tmdb\.org\/t\/p\/[a-z0-9]+\/[\w.-]+$/.test(posterUrl))) ||
      (releaseYear != null && !integer(releaseYear, 1870, 2200)) ||
      (rating != null && (typeof rating !== "number" || !Number.isFinite(rating) || rating > 10)) ||
      (genres !== undefined && (!Array.isArray(genres) || genres.length > 20 || genres.some(genre => !text(genre, 30))))) return null;
    return { type: "add_film", film: {
      tmdbId, title: cleanTitle, posterUrl: posterUrl ?? null, releaseYear: releaseYear ?? null, rating: normalizeClubRating(rating),
      genres: Array.isArray(genres) ? [...new Set(genres.map(genre => text(genre, 30)))] : [],
    } };
  }
  if (!isTmdbId(value.tmdbId)) return null;
  if (value.type === "remove_film") return { type: value.type, tmdbId: value.tmdbId };
  if (value.type === "toggle_watched" && typeof value.watched === "boolean") {
    return { type: value.type, tmdbId: value.tmdbId, watched: value.watched };
  }
  if (value.type === "react" && CLUB_REACTION_KINDS.includes(value.kind as ClubReaction)) {
    return { type: value.type, tmdbId: value.tmdbId, kind: value.kind as ClubReaction };
  }
  return null;
}

export const emptyClubReactions = (): ClubFilm["reactions"] => ({ LOVED: 0, LIKED: 0, MEH: 0 });
const genreKeys = (film: ClubFilm) => [...new Set(film.genres.map(genre => genre.toLowerCase()))];

export function pickBestUnwatchedFilm(club: Pick<ClubState, "films">): { film: ClubFilm; reason: string } | null {
  const affinity = new Map<string, { points: number; votes: number }>();
  const lastPick = new Map<number, string>();
  for (const film of club.films) {
    if (!film.watchedAt) continue;
    if (film.watchedAt > (lastPick.get(film.addedBy) ?? "")) lastPick.set(film.addedBy, film.watchedAt);
    const { LOVED, LIKED, MEH } = film.reactions;
    for (const genre of genreKeys(film)) {
      const previous = affinity.get(genre) ?? { points: 0, votes: 0 };
      affinity.set(genre, { points: previous.points + LOVED * 3 + LIKED * 1.5 - MEH, votes: previous.votes + LOVED + LIKED + MEH });
    }
  }
  const latest = [...lastPick.values()].sort().at(-1);
  let best: { film: ClubFilm; reason: string; score: number } | null = null;
  for (const film of club.films) {
    if (film.watchedAt) continue;
    const genres = genreKeys(film);
    const affinities = genres.map(genre => {
      const evidence = affinity.get(genre);
      return evidence ? evidence.points / (evidence.votes + 2) : 0;
    });
    const taste = affinities.reduce((sum, points) => sum + points, 0) / Math.max(1, genres.length);
    const fair = latest !== undefined && (lastPick.get(film.addedBy) ?? "") < latest;
    const rating = normalizeClubRating(film.rating);
    const score = (rating ?? 5) / 5 + taste + (fair ? .2 : 0);
    if (best && best.score >= score) continue;
    const reason = taste > 0
      ? `The club reacted well to ${film.genres.find(genre => genre.toLowerCase() === genres[affinities.indexOf(Math.max(...affinities))])} films.`
      : fair ? `It’s a chance to watch one of ${film.addedByName}’s picks.`
      : rating !== null ? `Rated ${rating.toFixed(1)}/10 on TMDB.`
      : "An unwatched pick from your club’s queue.";
    best = { film, reason, score };
  }
  return best && { film: best.film, reason: best.reason };
}
