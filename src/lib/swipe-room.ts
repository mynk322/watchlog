import { isWatchCountry, type WatchCountry } from "./watch-providers";
import { isPollFilmId, isPollId, isPollToken } from "./movie-night-poll";

export { isPollId as isRoomId, isPollToken as isRoomToken };
export const ROOM_LIFETIME_MS = 24 * 60 * 60 * 1000;
export const ROOM_COOKIE = "watchlog-swipe-participant";
export const ROOM_TITLE_LIMIT = 60;
export const ROOM_MAX_PEOPLE = 20;
export const ROOM_DECK_SIZE = 12;
export const ROOM_SEED_SIZE = 3;

export type RoomFilm = {
  tmdbId: number; title: string; posterUrl: string | null; overview: string;
  releaseYear: number | null; rating: number; watchUrl: string; offers: string;
};
export type RoomState = {
  title: string | null; country: WatchCountry; expiresAt: string; people: number; joined: boolean;
  films: RoomFilm[]; choices: { tmdbId: number; liked: boolean }[]; matchId: number | null;
};

export function parseRoomCreate(body: unknown) {
  if (!body || typeof body !== "object" || !("country" in body) || !isWatchCountry(body.country)) return null;
  const title = "title" in body ? body.title : "";
  if (typeof title !== "string" || title.length > ROOM_TITLE_LIMIT || /[\u0000-\u001f]/.test(title)) return null;
  const seedIds = "seedIds" in body ? body.seedIds : undefined;
  if (seedIds !== undefined && (!Array.isArray(seedIds) || seedIds.length !== ROOM_SEED_SIZE ||
    !seedIds.every(isPollFilmId) || new Set(seedIds).size !== seedIds.length)) return null;
  return { country: body.country, title: title.trim() || null, ...(seedIds ? { seedIds: seedIds as number[] } : {}) };
}

export function parseRoomSwipe(body: unknown) {
  if (!body || typeof body !== "object" || !("tmdbId" in body) || !("liked" in body) ||
    !isPollFilmId(body.tmdbId) || typeof body.liked !== "boolean") return null;
  return { tmdbId: body.tmdbId, liked: body.liked };
}
