import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { SharedListView } from "@/components/shared-list-view";
import { authConfigured } from "@/lib/app-mode";
import {
  decodeCustomListToken,
  listSlug,
  resolveSharedListMovies,
  type ResolvedSharedList,
} from "@/lib/custom-list-share";
import type { DiscoveryLibraryItem, TasteEntry } from "@/lib/discovery-types";
import { parseTasteEntry } from "@/lib/discovery-validation";
import { WATCHLOG_SHARE_URL } from "@/lib/share-links";
import { listPreview, previewMetadata } from "@/lib/share-preview";

export const dynamic = "force-dynamic";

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
      movies: resolveSharedListMovies(payload),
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
