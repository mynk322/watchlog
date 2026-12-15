import { auth } from "@clerk/nextjs/server";
import { authConfigured } from "@/lib/app-mode";
import { STARTER_CATALOG } from "@/lib/starter-catalog";
import { movieKey, type DiscoveryLibraryItem, type DiscoveryMovie } from "@/lib/discovery-types";
import { DiscoveryWorkspace, type DiscoveryView } from "./discovery-workspace";

export async function DiscoveryPage({ view = "discover" }: { view?: DiscoveryView }) {
  const enabled = authConfigured();
  const { userId } = enabled ? await auth() : { userId: null };
  let library: DiscoveryLibraryItem[] = [];
  let catalog = STARTER_CATALOG;
  let live = false;
  let libraryUnavailable = false;
  if (userId && process.env.DATABASE_URL) {
    try {
      const { prisma } = await import("@/lib/prisma");
      const titles = await prisma.title.findMany({ where: { userId }, orderBy: { addedAt: "desc" } });
      library = titles.map(t => ({ ...t, overview: t.overview ?? "", voteAverage: t.voteAverage ?? 0 }));
    } catch { libraryUnavailable = true; }
  }
  if (process.env.DATABASE_URL && process.env.TMDB_API_KEY) {
    try {
      const { getRecommendationsForUser } = await import("@/lib/recommendations");
      const { getTrendingItems } = await import("@/lib/trending");
      const result = userId ? (await getRecommendationsForUser(userId)).items : await getTrendingItems();
      const starters = new Map(STARTER_CATALOG.map(m => [movieKey(m), m]));
      const fresh: DiscoveryMovie[] = result.map(m => ({ ...m,
        genres: starters.get(movieKey(m))?.genres ?? [], runtime: starters.get(movieKey(m))?.runtime ?? null,
        overview: m.overview ?? "", voteAverage: m.voteAverage ?? 0,
      }));
      catalog = [...fresh, ...STARTER_CATALOG.filter(m => !fresh.some(f => movieKey(f) === movieKey(m)))];
      live = fresh.length > 0;
    } catch { /* An editorial shelf remains useful during an upstream outage. */ }
  }
  return <DiscoveryWorkspace key={userId ?? "guest"} storageScope={userId ?? undefined} initialView={view} catalog={catalog} library={library} signedIn={!!userId} authEnabled={enabled} live={live} libraryUnavailable={libraryUnavailable} />;
}
