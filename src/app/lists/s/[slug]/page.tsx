import type { Metadata } from "next";
import { headers } from "next/headers";
import { auth } from "@clerk/nextjs/server";
import { SharedListView } from "@/components/shared-list-view";
import { authConfigured } from "@/lib/app-mode";
import {
  decodeCustomListToken,
  listSlug,
  resolveSharedListMovies,
  type ResolvedSharedList,
  type SharedCustomListPayload,
} from "@/lib/custom-list-share";
import { movieKey, type DiscoveryLibraryItem, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import { parseTasteEntry } from "@/lib/discovery-validation";
import { WATCHLOG_SHARE_URL } from "@/lib/share-links";
import { listPreview, previewMetadata } from "@/lib/share-preview";
import { STARTER_CATALOG } from "@/lib/starter-catalog";

export const dynamic = "force-dynamic";

async function resolveSharedMoviesWithTmdb(
  payload: SharedCustomListPayload,
  signedIn: boolean
): Promise<DiscoveryMovie[]> {
  const catalogByKey = new Map(STARTER_CATALOG.map((m) => [movieKey(m), m]));
  const missing = payload.films.filter((ref) => !catalogByKey.has(`${ref.tmdbId}:${ref.mediaType}`));
  if (missing.length === 0 || !process.env.TMDB_API_KEY) {
    return resolveSharedListMovies(payload, STARTER_CATALOG);
  }

  try {
    const { getDiscoveryCandidates, getListItemDetails } = await import("@/lib/tmdb");
    const candidates = await getDiscoveryCandidates().catch(() => []);
    for (const candidate of candidates) {
      const movie: DiscoveryMovie = { ...candidate, mediaType: "MOVIE" };
      const key = movieKey(movie);
      if (!catalogByKey.has(key)) catalogByKey.set(key, movie);
    }

    const stillMissing = missing.filter((ref) => !catalogByKey.has(`${ref.tmdbId}:${ref.mediaType}`));
    if (stillMissing.length > 0) {
      let toFetch = stillMissing;
      if (!signedIn) {
        const incoming = await headers();
        const ip = incoming.get("x-forwarded-for")?.split(",")[0]?.trim() || incoming.get("x-real-ip") || "unknown";
        const { rateLimit } = await import("@/lib/rate-limit");
        const permitted: typeof stillMissing = [];
        for (const ref of stillMissing) {
          const { allowed } = await rateLimit(`search:${ip}`, 10, 10 * 60 * 1000);
          if (!allowed) break;
          permitted.push(ref);
        }
        toFetch = permitted;
      }
      if (toFetch.length > 0) {
        const fetched = await Promise.allSettled(
          toFetch.map(async (ref) => {
            const details = await getListItemDetails(ref.tmdbId, ref.mediaType === "TV" ? "tv" : "movie");
            if (details.tmdbId !== ref.tmdbId) return null;
            return { ...details, mediaType: ref.mediaType } satisfies DiscoveryMovie;
          })
        );
        for (const result of fetched) {
          if (result.status === "fulfilled" && result.value) {
            catalogByKey.set(movieKey(result.value), result.value);
          }
        }
      }
    }
  } catch {
    /* Fall back to starter catalog metadata when TMDB is unavailable. */
  }

  return resolveSharedListMovies(payload, [...catalogByKey.values()]);
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ d?: string | string[] }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const resolvedSearch = await searchParams;
  const token = typeof resolvedSearch.d === "string" ? resolvedSearch.d : null;
  return previewMetadata(listPreview(token, slug));
}

export default async function SharedCustomListPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ d?: string | string[] }>;
}) {
  const { slug } = await params;
  const resolvedSearch = await searchParams;
  const token = typeof resolvedSearch.d === "string" ? resolvedSearch.d : null;
  const payload = decodeCustomListToken(token);

  const enabled = authConfigured();
  const { userId } = enabled ? await auth() : { userId: null };

  let library: DiscoveryLibraryItem[] = [];
  let initialTaste: TasteEntry[] = [];
  let libraryUnavailable = !!userId && !process.env.DATABASE_URL;
  if (userId && process.env.DATABASE_URL) {
    try {
      const { prisma } = await import("@/lib/prisma");
      const [titles, signals] = await Promise.all([
        prisma.title.findMany({ where: { userId }, orderBy: { addedAt: "desc" } }),
        prisma.tasteSignal.findMany({ where: { userId }, orderBy: { updatedAt: "desc" } }),
      ]);
      library = titles.map((t) => ({
        ...t,
        releaseDate: t.releaseDate?.toISOString().slice(0, 10) ?? null,
        overview: t.overview ?? "",
        voteAverage: t.voteAverage ?? 0,
      }));
      initialTaste = signals
        .map((s) =>
          parseTasteEntry({
            movie: s.movie,
            action: s.action,
            watchLog: s.watchLog,
            updatedAt: s.updatedAt.toISOString(),
          })
        )
        .filter((e): e is TasteEntry => e !== null);
    } catch {
      libraryUnavailable = true;
    }
  }

  let resolved: ResolvedSharedList | null = null;
  if (payload && token) {
    const canonicalSlug = /^[a-z0-9-]+$/.test(slug) ? slug.slice(0, 48) : listSlug(payload.name);
    const shareUrl = new URL(`/lists/s/${canonicalSlug}`, WATCHLOG_SHARE_URL);
    shareUrl.searchParams.set("d", token);
    resolved = {
      slug: canonicalSlug,
      name: payload.name,
      description: payload.description,
      movies: await resolveSharedMoviesWithTmdb(payload, !!userId),
      token,
      shareUrl: shareUrl.toString(),
    };
  }

  return (
    <SharedListView
      list={resolved}
      storageScope={userId ?? undefined}
      signedIn={!!userId}
      library={library}
      initialTaste={initialTaste}
      libraryUnavailable={libraryUnavailable}
    />
  );
}
