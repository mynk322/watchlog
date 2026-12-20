import type { NextRequest } from "next/server";
import { pollsConfigured } from "@/lib/app-mode";
import { isPollId, isPollToken, parsePollVote, POLL_LIFETIME_MS, POLL_VOTER_COOKIE } from "@/lib/movie-night-poll";
import { pollError, pollJson, pollLimited, pollMissing, pollResponse, pollUnavailable, samePollOrigin } from "@/lib/movie-night-poll-http";
import { deletePoll, newPollToken, readPoll, setPollVote } from "@/lib/movie-night-poll-store";

type Context = { params: Promise<{ id: string }> };

function voterCookie(request: NextRequest) {
  const value = request.cookies.get(POLL_VOTER_COOKIE)?.value;
  return value && isPollToken(value) ? value : undefined;
}

export async function GET(request: NextRequest, { params }: Context) {
  if (!pollsConfigured()) return pollUnavailable();
  const { id } = await params;
  if (!isPollId(id)) return pollMissing();
  try {
    const result = await readPoll(id, voterCookie(request));
    return result ? pollResponse(result) : pollMissing();
  } catch { return pollUnavailable(); }
}

export async function PUT(request: NextRequest, { params }: Context) {
  if (!pollsConfigured()) return pollUnavailable();
  if (!samePollOrigin(request)) return pollError("This request must come from Watchlog.", 403);
  const { id } = await params;
  if (!isPollId(id)) return pollMissing();
  const vote = parsePollVote(await pollJson(request));
  if (!vote) return pollError("Choose a valid film and vote.", 400);
  const cookie = voterCookie(request);
  const token = cookie ?? newPollToken();
  try {
    const status = await setPollVote(id, vote.tmdbId, token, vote.choice);
    if (status === "limited") return pollLimited();
    if (status === "missing") return pollMissing();
    if (status === "full") return pollError("This poll has reached its vote limit.", 409);
    const response = pollResponse({ saved: true });
    if (!cookie) response.cookies.set(POLL_VOTER_COOKIE, token, {
      httpOnly: true, sameSite: "strict", secure: process.env.VERCEL === "1" || request.nextUrl.protocol === "https:",
      maxAge: POLL_LIFETIME_MS / 1000, path: `/api/movie-night-polls/${id}`,
    });
    return response;
  } catch { return pollUnavailable(); }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  if (!pollsConfigured()) return pollUnavailable();
  if (!samePollOrigin(request)) return pollError("This request must come from Watchlog.", 403);
  const { id } = await params;
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!isPollId(id) || !isPollToken(token)) return pollMissing();
  try {
    const status = await deletePoll(id, token);
    if (status === "limited") return pollLimited();
    return status === "deleted" ? pollResponse({ deleted: true }) : pollMissing();
  } catch { return pollUnavailable(); }
}
