import type { NextRequest } from "next/server";
import { watchClubsConfigured } from "@/lib/app-mode";
import { isClubId, isClubToken, parseClubAction, parseClubJoin, WATCH_CLUB_MAX_FILMS, WATCH_CLUB_MAX_MEMBERS } from "@/lib/watch-club";
import {
  clubCookie, clubError, clubJson, clubLimited, clubMissing, clubResponse, clubUnavailable, sameClubOrigin, setClubCookie,
} from "@/lib/watch-club-http";
import { deleteClub, joinClub, mutateClub, newClubToken, readClub } from "@/lib/watch-club-store";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  async function getClub() {
    if (!watchClubsConfigured()) return clubUnavailable();
    const { id } = await params;
    if (!isClubId(id)) return clubMissing();
    try {
      const result = await readClub(id, clubCookie(request));
      if (result === "limited") return clubLimited();
      return result ? clubResponse(result) : clubMissing();
    } catch { return clubUnavailable(); }
  }
  const response = await getClub();
  response.headers.set("Vary", "Cookie");
  return response;
}

export async function POST(request: NextRequest, { params }: Context) {
  if (!watchClubsConfigured()) return clubUnavailable();
  if (!sameClubOrigin(request)) return clubError("This request must come from Watchlog.", 403);
  const { id } = await params;
  if (!isClubId(id)) return clubMissing();
  const input = parseClubJoin(await clubJson(request));
  if (!input) return clubError("Enter a display name.", 400);
  const cookie = clubCookie(request);
  const token = cookie ?? newClubToken();
  try {
    const status = await joinClub(id, token, input.displayName);
    if (status === "missing") return clubMissing();
    if (status === "limited") return clubLimited();
    if (status === "full") return clubError(`This club already has ${WATCH_CLUB_MAX_MEMBERS} members.`, 409);
    const response = clubResponse({ joined: true });
    if (!cookie) setClubCookie(response, request, id, token);
    return response;
  } catch { return clubUnavailable(); }
}

export async function PUT(request: NextRequest, { params }: Context) {
  if (!watchClubsConfigured()) return clubUnavailable();
  if (!sameClubOrigin(request)) return clubError("This request must come from Watchlog.", 403);
  const { id } = await params;
  if (!isClubId(id)) return clubMissing();
  const action = parseClubAction(await clubJson(request));
  if (!action) return clubError("Choose a valid film and action.", 400);
  const token = clubCookie(request);
  const join = () => clubError("Join this club before changing the watchlist. Please allow cookies for Watchlog.", 403);
  if (!token) return join();
  try {
    const status = await mutateClub(id, token, action);
    if (status === "limited") return clubLimited();
    if (status === "missing") return clubMissing();
    if (status === "join") return join();
    if (status === "film-missing") return clubError("This film is no longer on the watchlist.", 404);
    if (status === "full") return clubError(`The club watchlist is full (${WATCH_CLUB_MAX_FILMS} films).`, 409);
    if (status === "unwatched") return clubError("Mark this film as watched before reacting.", 409);
    return clubResponse({ saved: true });
  } catch { return clubUnavailable(); }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  if (!watchClubsConfigured()) return clubUnavailable();
  if (!sameClubOrigin(request)) return clubError("This request must come from Watchlog.", 403);
  const { id } = await params;
  const token = request.headers.get("authorization")?.match(/^Bearer ([a-f0-9]+)$/)?.[1] ?? "";
  if (!isClubId(id) || !isClubToken(token)) return clubMissing();
  try {
    const status = await deleteClub(id, token);
    if (status === "limited") return clubLimited();
    return status === "deleted" ? clubResponse({ deleted: true }) : clubMissing();
  } catch { return clubUnavailable(); }
}
