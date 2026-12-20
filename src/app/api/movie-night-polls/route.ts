import { isIP } from "node:net";
import type { NextRequest } from "next/server";
import { pollsConfigured } from "@/lib/app-mode";
import { parsePollCreate } from "@/lib/movie-night-poll";
import { pollError, pollJson, pollLimited, pollResponse, pollUnavailable, samePollOrigin } from "@/lib/movie-night-poll-http";
import { createPoll } from "@/lib/movie-night-poll-store";

export async function POST(request: NextRequest) {
  if (!pollsConfigured()) return pollUnavailable();
  if (!samePollOrigin(request)) return pollError("This request must come from Watchlog.", 403);
  const input = parsePollCreate(await pollJson(request));
  if (!input) return pollError("Choose 3 to 5 different films and a supported country. The title is optional.", 400);
  const address = process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for")?.trim() : undefined;
  try {
    const result = await createPoll(input, address && isIP(address) ? address : "unknown");
    if (result.status === "limited") return pollLimited();
    if (result.status === "not-enough") return pollError("Fewer than three films have confirmed at-home offers. Try a different country or shortlist.", 422);
    return pollResponse({ id: result.id, deleteToken: result.deleteToken }, 201);
  } catch { return pollUnavailable(); }
}
