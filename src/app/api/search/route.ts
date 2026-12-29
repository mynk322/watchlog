import type { NextRequest } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { prisma } from "@/lib/prisma";
import { searchTitles } from "@/lib/tmdb";
import { parseYear } from "@/lib/tmdb-shared";
import { rateLimit } from "@/lib/rate-limit";
import type { SearchResultDTO } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Guests can browse-search, but not unlimited — signed-in users are unthrottled.
const GUEST_SEARCH_LIMIT = 10;
const GUEST_SEARCH_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PREVIEW_IPS = 10_000;
const previewCounts = new Map<string, number>();
let previewWindow = -1;

function allowGuestPreviewSearch(ip: string) {
  const window = Math.floor(Date.now() / GUEST_SEARCH_WINDOW_MS);
  if (window !== previewWindow) {
    previewCounts.clear();
    previewWindow = window;
  }
  const count = previewCounts.get(ip);
  if (count === undefined && previewCounts.size >= MAX_PREVIEW_IPS || (count ?? 0) >= GUEST_SEARCH_LIMIT) return false;
  previewCounts.set(ip, (count ?? 0) + 1);
  return true;
}

function clientIp(request: NextRequest): string {
  const fwd = request.headers.get("x-forwarded-for");
  return fwd?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}

export async function GET(request: NextRequest) {
  const importLookup = request.nextUrl.searchParams.get("import") === "1";
  const q = request.nextUrl.searchParams.get("q") ?? "";
  if (importLookup && (!q.trim() || q.length > 300)) return Response.json({ error: "Invalid title query." }, { status: 400 });
  // Public: logged-out visitors can search too. When signed in we also annotate which results are
  // already in their collection; for a guest there's nothing to annotate (the browser ghost store
  // tracks that client-side instead).
  const { userId } = importLookup ? { userId: null } : await auth();

  if (!userId) {
    const ip = clientIp(request);
    const allowed = process.env.DATABASE_URL
      ? (await rateLimit(`search:${ip}`, GUEST_SEARCH_LIMIT, GUEST_SEARCH_WINDOW_MS)).allowed
      : allowGuestPreviewSearch(ip);
    if (!allowed) {
      return Response.json(
        { error: "Search limit reached. Sign up free to keep searching.", limited: true },
        { status: 429 }
      );
    }
  }

  if (!q.trim()) {
    return Response.json({ results: [] });
  }

  const year = parseYear(request.nextUrl.searchParams.get("year"));

  const found = importLookup
    ? await searchTitles(q, { year, cache: Boolean(process.env.DATABASE_URL) }).catch(() => null)
    : await searchTitles(q, { year });
  if (!found) return Response.json({ error: "Title lookup is unavailable." }, { status: 503 });
  const results = found.slice(0, 20);
  if (results.length === 0) {
    return Response.json({ results: [] });
  }

  const existing = userId
    ? await prisma.title.findMany({
        where: {
          userId,
          OR: results.map((r) => ({
            tmdbId: r.tmdbId,
            mediaType: r.mediaType === "tv" ? "TV" : "MOVIE",
          })),
        },
        select: { tmdbId: true, mediaType: true, status: true },
      })
    : [];
  const existingMap = new Map(existing.map((e) => [`${e.tmdbId}-${e.mediaType}`, e.status]));

  const dto: SearchResultDTO[] = results.map((r) => {
    const mediaType = r.mediaType === "tv" ? "TV" : "MOVIE";
    return {
      tmdbId: r.tmdbId,
      mediaType,
      title: r.title,
      releaseYear: r.releaseYear,
      releaseDate: r.releaseDate,
      posterUrl: r.posterUrl,
      backdropUrl: r.backdropUrl,
      overview: r.overview,
      voteAverage: r.voteAverage,
      popularity: r.popularity,
      genres: r.genres ?? [],
      runtime: r.runtime ?? null,
      originalLanguage: r.originalLanguage,
      alreadyAdded: existingMap.get(`${r.tmdbId}-${mediaType}`) ?? null,
    };
  });

  return Response.json({ results: dto });
}
