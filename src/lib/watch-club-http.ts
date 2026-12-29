import "server-only";
import type { NextRequest, NextResponse } from "next/server";
import { pollError } from "./movie-night-poll-http";
import { isClubToken, WATCH_CLUB_COOKIE, WATCH_CLUB_LIFETIME_MS } from "./watch-club";

export { pollError as clubError, pollJson as clubJson, pollResponse as clubResponse, samePollOrigin as sameClubOrigin } from "./movie-night-poll-http";

export const clubUnavailable = () => pollError("Live Watch Clubs are temporarily unavailable.", 503);
export const clubMissing = () => pollError("This club has expired, was deleted, or doesn’t exist.", 404);
export const clubLimited = () => pollError("Too many club requests. Please wait a minute and try again.", 429);

export function clubCookie(request: NextRequest) {
  const token = request.cookies.get(WATCH_CLUB_COOKIE)?.value;
  return token && isClubToken(token) ? token : undefined;
}

export function setClubCookie(response: NextResponse, request: NextRequest, id: string, token: string) {
  response.cookies.set(WATCH_CLUB_COOKIE, token, {
    httpOnly: true, sameSite: "strict", secure: process.env.VERCEL === "1" || request.nextUrl.protocol === "https:",
    maxAge: WATCH_CLUB_LIFETIME_MS / 1000, path: `/api/watch-clubs/${id}`,
  });
}
