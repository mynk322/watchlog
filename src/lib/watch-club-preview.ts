import {
  emptyClubReactions, WATCH_CLUB_LIFETIME_MS, WATCH_CLUB_MAX_FILMS,
  type ClubAction, type ClubState,
} from "./watch-club";

export const clubPreviewKey = (id: string) => `watchlog:club-preview:${id}`;
export const WATCH_CLUB_PREVIEW_NOTE = "Local preview · Saved in this browser. Live sharing needs a database connection.";

export function makeClubPreview(name: string, displayName: string, now = Date.now()): ClubState {
  return { name, expiresAt: new Date(now + WATCH_CLUB_LIFETIME_MS).toISOString(), members: [{ id: 0, displayName }], me: 0, films: [] };
}

export function readClubPreview(id: string) {
  const raw = localStorage.getItem(clubPreviewKey(id));
  if (!raw) return null;
  const club = JSON.parse(raw) as ClubState;
  if (Date.parse(club.expiresAt) > Date.now()) return club;
  localStorage.removeItem(clubPreviewKey(id));
  return null;
}

export function applyClubPreviewAction(club: ClubState, action: ClubAction, now = Date.now()): ClubState {
  const member = club.members.find(member => member.id === club.me);
  if (!member) throw new Error("Join this club before changing the watchlist.");
  if (action.type === "add_film") {
    if (club.films.some(film => film.tmdbId === action.film.tmdbId)) return club;
    if (club.films.length >= WATCH_CLUB_MAX_FILMS) throw new Error(`The club watchlist is full (${WATCH_CLUB_MAX_FILMS} films).`);
    return { ...club, films: [...club.films, {
      ...action.film, addedBy: member.id, addedByName: member.displayName, watchedAt: null,
      reactions: emptyClubReactions(), myReaction: null,
    }] };
  }
  if (action.type === "remove_film") {
    return { ...club, films: club.films.filter(film => film.tmdbId !== action.tmdbId || film.watchedAt !== null) };
  }
  if (!club.films.some(film => film.tmdbId === action.tmdbId)) throw new Error("This film is no longer on the watchlist.");
  return { ...club, films: club.films.map(film => {
    if (film.tmdbId !== action.tmdbId) return film;
    if (action.type === "toggle_watched") return { ...film, watchedAt: action.watched ? film.watchedAt ?? new Date(now).toISOString() : null };
    if (!film.watchedAt) throw new Error("Mark this film as watched before reacting.");
    return { ...film, myReaction: action.kind, reactions: { ...emptyClubReactions(), [action.kind]: 1 } };
  }) };
}
