import { auth } from "@clerk/nextjs/server";
import { authConfigured } from "@/lib/app-mode";
import { STARTER_CATALOG } from "@/lib/starter-catalog";
import { movieKey, type DiscoveryLibraryItem, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import { parseTasteEntry } from "@/lib/discovery-validation";
import { DiscoveryWorkspace, type DiscoveryView } from "./discovery-workspace";

export async function DiscoveryPage({ view = "discover" }: { view?: DiscoveryView }) {
  const enabled = authConfigured();
  const { userId } = enabled ? await auth() : { userId: null };
  let library: DiscoveryLibraryItem[] = [];
  let initialTaste: TasteEntry[] = [];
  let catalog = STARTER_CATALOG;
  let live = false;
  let libraryUnavailable = !!userId && !process.env.DATABASE_URL;
  if (userId && process.env.DATABASE_URL) {
    try {
      const { prisma } = await import("@/lib/prisma");
      const titles = await prisma.title.findMany({ where: { userId }, orderBy: { addedAt: "desc" } });
      library = titles.map(t => ({ ...t, overview: t.overview ?? "", voteAverage: t.voteAverage ?? 0 }));
      const signals = await prisma.tasteSignal.findMany({ where: { userId }, orderBy: { updatedAt: "desc" } });
      initialTaste = signals.map(s => parseTasteEntry({ movie: s.movie, action: s.action, updatedAt: s.updatedAt.toISOString() })).filter((e): e is TasteEntry => e !== null);
    } catch { libraryUnavailable = true; }
  }
  if (process.env.DATABASE_URL && process.env.TMDB_API_KEY) {
    try {
      const { getRecommendationsForUser } = await import("@/lib/recommendations");
      const { getTrendingItems } = await import("@/lib/trending");
      const result = userId ? (await getRecommendationsForUser(userId)).items : await getTrendingItems();
      const starters = new Map(STARTER_CATALOG.map(m => [movieKey(m), m]));
      const fresh: DiscoveryMovie[] = result.map(m => ({ ...m,
        genres: m.genres.length ? m.genres : starters.get(movieKey(m))?.genres ?? [], runtime: m.runtime ?? starters.get(movieKey(m))?.runtime ?? null,
        overview: m.overview ?? "", voteAverage: m.voteAverage ?? 0,
      }));
      catalog = [...fresh, ...STARTER_CATALOG.filter(m => !fresh.some(f => movieKey(f) === movieKey(m)))];
      live = fresh.length > 0;
    } catch { /* An editorial shelf remains useful during an upstream outage. */ }
  }
  return <DiscoveryWorkspace key={userId ?? "guest"} storageScope={userId ?? undefined} initialTaste={initialTaste} initialView={view} catalog={catalog} library={library} signedIn={!!userId} authEnabled={enabled} live={live} libraryUnavailable={libraryUnavailable} />;
}
