import { auth } from "@clerk/nextjs/server";
import { TasteImportStudio } from "@/components/taste-import-studio";
import { authConfigured } from "@/lib/app-mode";
import { discoveryDay } from "@/lib/discovery-day";
import { movieKey, type TasteEntry } from "@/lib/discovery-types";
import { parseTasteEntry } from "@/lib/discovery-validation";
import { STARTER_CATALOG } from "@/lib/starter-catalog";
import { protectedWatchedKeys } from "@/lib/taste-import";

export const dynamic = "force-dynamic";
export const metadata = { title: "Taste Import | Watchlog" };

export default async function TasteImportPage() {
  const { userId } = authConfigured() ? await auth() : { userId: null };
  const tmdbLookupAvailable = Boolean(process.env.TMDB_API_KEY);
  const catalog = new Map(STARTER_CATALOG.map(movie => [movieKey(movie), movie]));
  let accountWatchedKeys: string[] = [];
  if (userId && process.env.DATABASE_URL) {
    try {
      const { prisma } = await import("@/lib/prisma");
      const [library, signals] = await Promise.all([
        prisma.title.findMany({ where: { userId, status: "WATCHED" }, select: { tmdbId: true, mediaType: true, status: true } }),
        prisma.tasteSignal.findMany({ where: { userId }, select: { movie: true, action: true, watchLog: true, updatedAt: true } }),
      ]);
      const initialTaste = signals.map(signal => parseTasteEntry({ ...signal, updatedAt: signal.updatedAt.toISOString() }))
        .filter((entry): entry is TasteEntry => entry !== null);
      accountWatchedKeys = protectedWatchedKeys(library, initialTaste);
    } catch { /* Local taste remains available when the account library is unavailable. */ }
  }
  if (tmdbLookupAvailable) {
    try {
      const { getDiscoveryCandidates } = await import("@/lib/tmdb");
      for (const candidate of await getDiscoveryCandidates()) {
        const movie = { ...candidate, mediaType: "MOVIE" as const };
        const key = movieKey(movie);
        if (!catalog.has(key)) catalog.set(key, movie);
      }
    } catch { /* The starter catalog works without live metadata. */ }
  }
  return <TasteImportStudio key={userId ?? "guest"} catalog={[...catalog.values()]} storageScope={userId ?? undefined}
    day={discoveryDay().day} tmdbLookupAvailable={tmdbLookupAvailable} accountWatchedKeys={accountWatchedKeys}/>;
}
