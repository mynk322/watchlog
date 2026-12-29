import { auth } from "@clerk/nextjs/server";
import { AdBanner } from "@/components/ad-banner";
import { CustomListsStudio } from "@/components/custom-lists-studio";
import { getAdBanners } from "@/lib/ad-banners";
import { authConfigured } from "@/lib/app-mode";
import { movieKey, type DiscoveryLibraryItem, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import { parseTasteEntry } from "@/lib/discovery-validation";
import { listPreview, previewMetadata } from "@/lib/share-preview";
import { STARTER_CATALOG } from "@/lib/starter-catalog";

export const dynamic = "force-dynamic";
export const metadata = previewMetadata(listPreview(null));

export default async function CustomListsPage() {
  const enabled = authConfigured();
  const { userId } = enabled ? await auth() : { userId: null };
  let catalog: DiscoveryMovie[] = STARTER_CATALOG;
  let library: DiscoveryLibraryItem[] = [];
  let initialTaste: TasteEntry[] = [];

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
      /* Local browser library remains available when database is unavailable. */
    }
  }

  if (process.env.TMDB_API_KEY) {
    try {
      const { getDiscoveryCandidates } = await import("@/lib/tmdb");
      const fresh = (await getDiscoveryCandidates()).map((movie) => ({ ...movie, mediaType: "MOVIE" as const }));
      if (fresh.length) {
        catalog = [...new Map([...STARTER_CATALOG, ...fresh].map((movie) => [movieKey(movie), movie])).values()];
      }
    } catch {
      /* Starter catalog remains available when TMDB is unavailable. */
    }
  }

  return (
    <>
      <CustomListsStudio
        catalog={catalog}
        storageScope={userId ?? undefined}
        authEnabled={enabled}
        library={library}
        initialTaste={initialTaste}
      />
      <AdBanner slot="leaderboard" ad={getAdBanners().leaderboard} />
    </>
  );
}
