import { isIP } from "node:net";
import type { NextRequest } from "next/server";
import { pollsConfigured } from "@/lib/app-mode";
import { parseRoomCreate } from "@/lib/swipe-room";
import { roomError, roomJson, roomLimited, roomResponse, roomUnavailable, sameRoomOrigin } from "@/lib/swipe-room-http";
import { createRoom } from "@/lib/swipe-room-store";

export async function POST(request: NextRequest) {
  if (!pollsConfigured()) return roomUnavailable();
  if (!sameRoomOrigin(request)) return roomError("This request must come from Watchlog.", 403);
  const input = parseRoomCreate(await roomJson(request));
  if (!input) return roomError("Choose a supported country, a room title of up to 60 characters, and if seeding the room, three distinct films.", 400);
  const address = process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for")?.trim() : undefined;
  try {
    const result = await createRoom(input, address && isIP(address) ? address : undefined);
    if (result.status === "limited") return roomLimited();
    if (result.status === "not-enough") return roomError(input.seedIds
      ? "Couldn’t confirm all three picks for this room. Check availability again or try another country."
      : "Couldn’t confirm enough at-home films here. Try another country or come back later.", 422);
    return roomResponse({ id: result.id, deleteToken: result.deleteToken }, 201);
  } catch { return roomUnavailable(); }
}
