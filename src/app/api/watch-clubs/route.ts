import { isIP } from "node:net";
import type { NextRequest } from "next/server";
import { watchClubsConfigured } from "@/lib/app-mode";
import { parseClubCreate } from "@/lib/watch-club";
import { clubError, clubJson, clubLimited, clubResponse, clubUnavailable, sameClubOrigin, setClubCookie } from "@/lib/watch-club-http";
import { createClub, newClubToken } from "@/lib/watch-club-store";

export async function POST(request: NextRequest) {
  if (!watchClubsConfigured()) return clubUnavailable();
  if (!sameClubOrigin(request)) return clubError("This request must come from Watchlog.", 403);
  const input = parseClubCreate(await clubJson(request));
  if (!input) return clubError("Enter a club name and your display name.", 400);
  const address = process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for")?.trim() : undefined;
  try {
    const token = newClubToken();
    const result = await createClub(input, token, address && isIP(address) ? address : undefined);
    if (!result) return clubLimited();
    const response = clubResponse(result, 201);
    setClubCookie(response, request, result.id, token);
    return response;
  } catch { return clubUnavailable(); }
}
