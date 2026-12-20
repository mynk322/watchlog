import { isWatchCountry, type WatchCountry } from "./watch-providers";

export const POLL_TITLE_LIMIT = 60;
export const POLL_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
export const POLL_VOTER_COOKIE = "watchlog-poll-voter";
export const isPollId = (value: string) => /^[a-f0-9]{32}$/.test(value);
export const isPollToken = (value: string) => /^[a-f0-9]{64}$/.test(value);
export const isPollFilmId = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 2147483647;

export type PollChoice = "UPVOTE" | "VETO";
export type PollCandidate = {
  tmdbId: number;
  title: string;
  watchUrl: string;
  upvotes: number;
  vetoes: number;
  choice: PollChoice | null;
};
export type PollResult = {
  title: string | null;
  country: WatchCountry;
  expiresAt: string;
  candidates: PollCandidate[];
};

export function parsePollCreate(body: unknown) {
  if (!body || typeof body !== "object" || !("filmIds" in body) || !("country" in body)) return null;
  const { filmIds, country } = body;
  if (!Array.isArray(filmIds) || filmIds.length < 3 || filmIds.length > 5 ||
    !filmIds.every(isPollFilmId) || new Set(filmIds).size !== filmIds.length || !isWatchCountry(country)) return null;
  const title = "title" in body ? body.title : "";
  if (typeof title !== "string" || title.length > POLL_TITLE_LIMIT || title.includes("\0")) return null;
  return { filmIds: filmIds as number[], country, title: title.trim() || null };
}

export function parsePollVote(body: unknown): { tmdbId: number; choice: PollChoice | null } | null {
  if (!body || typeof body !== "object" || !("tmdbId" in body) || !("choice" in body)) return null;
  const { tmdbId, choice } = body;
  if (!isPollFilmId(tmdbId) || (choice !== "UPVOTE" && choice !== "VETO" && choice !== null)) return null;
  return { tmdbId, choice };
}

export function pollWinner(candidates: PollCandidate[]) {
  const score = (candidate: PollCandidate) => candidate.upvotes - candidate.vetoes;
  return candidates.some(candidate => candidate.upvotes || candidate.vetoes)
    ? candidates.reduce((best, candidate) => score(candidate) > score(best) ? candidate : best)
    : null;
}
