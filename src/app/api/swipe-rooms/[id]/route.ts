import type { NextRequest } from "next/server";
import { pollsConfigured } from "@/lib/app-mode";
import { isRoomId, isRoomToken, parseRoomSwipe, ROOM_COOKIE, ROOM_LIFETIME_MS } from "@/lib/swipe-room";
import { roomError, roomJson, roomLimited, roomMissing, roomResponse, roomUnavailable, sameRoomOrigin } from "@/lib/swipe-room-http";
import { deleteRoom, joinRoom, newRoomToken, readRoom, swipeRoom } from "@/lib/swipe-room-store";

type Context = { params: Promise<{ id: string }> };
function participantCookie(request: NextRequest) {
  const token = request.cookies.get(ROOM_COOKIE)?.value;
  return token && isRoomToken(token) ? token : undefined;
}

export async function GET(request: NextRequest, { params }: Context) {
  if (!pollsConfigured()) return roomUnavailable();
  const { id } = await params;
  if (!isRoomId(id)) return roomMissing();
  try {
    const result = await readRoom(id, participantCookie(request));
    if (result === "limited") return roomLimited();
    const response = result ? roomResponse(result) : roomMissing();
    response.headers.set("Vary", "Cookie");
    return response;
  } catch { return roomUnavailable(); }
}

export async function POST(request: NextRequest, { params }: Context) {
  if (!pollsConfigured()) return roomUnavailable();
  if (!sameRoomOrigin(request)) return roomError("This request must come from Watchlog.", 403);
  const { id } = await params;
  if (!isRoomId(id)) return roomMissing();
  const cookie = participantCookie(request);
  const token = cookie ?? newRoomToken();
  try {
    const status = await joinRoom(id, token);
    if (status === "missing") return roomMissing();
    if (status === "limited") return roomLimited();
    if (status === "full") return roomError("This room already has 20 people. Ask a friend to start a new room.", 409);
    const response = roomResponse({ joined: true });
    if (!cookie) response.cookies.set(ROOM_COOKIE, token, {
      httpOnly: true, sameSite: "strict", secure: process.env.VERCEL === "1" || request.nextUrl.protocol === "https:",
      maxAge: ROOM_LIFETIME_MS / 1000, path: `/api/swipe-rooms/${id}`,
    });
    return response;
  } catch { return roomUnavailable(); }
}

export async function PUT(request: NextRequest, { params }: Context) {
  if (!pollsConfigured()) return roomUnavailable();
  if (!sameRoomOrigin(request)) return roomError("This request must come from Watchlog.", 403);
  const { id } = await params;
  if (!isRoomId(id)) return roomMissing();
  const swipe = parseRoomSwipe(await roomJson(request));
  if (!swipe) return roomError("Choose a valid film and swipe direction.", 400);
  const token = participantCookie(request);
  if (!token) return roomError("Join this room before swiping. Please allow cookies for Watchlog.", 403);
  try {
    const status = await swipeRoom(id, swipe.tmdbId, token, swipe.liked);
    if (status === "limited") return roomLimited();
    if (status === "missing") return roomMissing();
    if (status === "join") return roomError("Join this room before swiping.", 403);
    return roomResponse({ saved: true });
  } catch { return roomUnavailable(); }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  if (!pollsConfigured()) return roomUnavailable();
  if (!sameRoomOrigin(request)) return roomError("This request must come from Watchlog.", 403);
  const { id } = await params;
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!isRoomId(id) || !isRoomToken(token)) return roomMissing();
  try {
    const status = await deleteRoom(id, token);
    if (status === "limited") return roomLimited();
    return status === "deleted" ? roomResponse({ deleted: true }) : roomMissing();
  } catch { return roomUnavailable(); }
}
