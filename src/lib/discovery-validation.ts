import type { DiscoveryMovie, TasteAction, TasteEntry } from "./discovery-types";
import { isDiscoveryDay } from "./discovery-day";
import { parseWatchLog, watchAction } from "./watch-log";

const ACTIONS: TasteAction[] = ["love", "dislike", "save", "seen", "pass"];
export const isTasteAction = (value: unknown): value is TasteAction => ACTIONS.includes(value as TasteAction);
const artUrl = (value: unknown) => typeof value === "string" && /^https:\/\/image\.tmdb\.org\/t\/p\/[a-zA-Z0-9/_\-.]+$/.test(value) ? value : null;
const personIds = (value: unknown, limit: number) => Array.isArray(value)
  ? [...new Set(value.slice(0, limit).filter((id): id is number => Number.isSafeInteger(id) && id > 0))] : undefined;
const keywords = (value: unknown) => Array.isArray(value)
  ? [...new Set(value.slice(0, 100).flatMap(term => typeof term === "string" && term.length <= 120 && term.trim() ? [term.trim().toLowerCase()] : []))] : undefined;

export function parseDiscoveryMovie(value: unknown): DiscoveryMovie | null {
  if (!value || typeof value !== "object") return null;
  const m = value as Record<string, unknown>;
  if (!Number.isSafeInteger(m.tmdbId) || Number(m.tmdbId) < 1 || !["MOVIE", "TV"].includes(String(m.mediaType)) || typeof m.title !== "string" || !m.title.trim() || m.title.length > 300) return null;
  return {
    tmdbId: Number(m.tmdbId), mediaType: m.mediaType as DiscoveryMovie["mediaType"], title: m.title.trim(),
    releaseYear: Number.isInteger(m.releaseYear) && Number(m.releaseYear) > 1800 && Number(m.releaseYear) < 2200 ? Number(m.releaseYear) : null,
    ...(isDiscoveryDay(m.releaseDate) ? { releaseDate: m.releaseDate } : {}),
    ...(Number.isSafeInteger(m.voteCount) && Number(m.voteCount) >= 0 ? { voteCount: Number(m.voteCount) } : {}),
    ...(typeof m.dailyVoteAverage === "number" && Number.isFinite(m.dailyVoteAverage) && m.dailyVoteAverage >= 0 && m.dailyVoteAverage <= 10 ? { dailyVoteAverage: m.dailyVoteAverage } : {}),
    posterUrl: artUrl(m.posterUrl), backdropUrl: artUrl(m.backdropUrl),
    overview: typeof m.overview === "string" ? m.overview.slice(0, 6000) : "",
    genres: Array.isArray(m.genres) ? m.genres.filter((g): g is string => typeof g === "string" && g.length < 60).slice(0, 20) : [],
    runtime: Number.isInteger(m.runtime) && Number(m.runtime) > 0 && Number(m.runtime) < 1500 ? Number(m.runtime) : null,
    ...(m.shortRuntime === true ? { shortRuntime: true } : {}),
    voteAverage: typeof m.voteAverage === "number" && Number.isFinite(m.voteAverage) ? Math.min(10, Math.max(0, m.voteAverage)) : 0,
    ...(Array.isArray(m.directorIds) ? { directorIds: personIds(m.directorIds, 3) } : {}),
    ...(Array.isArray(m.castIds) ? { castIds: personIds(m.castIds, 8) } : {}),
    ...(Array.isArray(m.keywords) ? { keywords: keywords(m.keywords) } : {}),
    ...(m.originalLanguage === null || (typeof m.originalLanguage === "string" && /^[a-z]{2,3}$/.test(m.originalLanguage))
      ? { originalLanguage: m.originalLanguage } : {}),
  };
}

export function parseTasteEntry(value: unknown): TasteEntry | null {
  if (!value || typeof value !== "object") return null;
  const e = value as Record<string, unknown>;
  const movie = parseDiscoveryMovie(e.movie);
  const watchLog = parseWatchLog(e.watchLog);
  return movie && isTasteAction(e.action) ? { movie, action: e.action, updatedAt: typeof e.updatedAt === "string" ? e.updatedAt : "", ...(watchLog && watchAction(watchLog.reaction) === e.action ? { watchLog } : {}) } : null;
}
