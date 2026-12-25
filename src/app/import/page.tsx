import { auth } from "@clerk/nextjs/server";
import { TasteImportStudio } from "@/components/taste-import-studio";
import { authConfigured } from "@/lib/app-mode";
import { discoveryDay } from "@/lib/discovery-day";
import { movieKey } from "@/lib/discovery-types";
import { STARTER_CATALOG } from "@/lib/starter-catalog";

export const dynamic = "force-dynamic";
export const metadata = { title: "Taste Import | Watchlog" };

export default async function TasteImportPage() {
  const { userId } = authConfigured() ? await auth() : { userId: null };
  const tmdbLookupAvailable = Boolean(process.env.TMDB_API_KEY);
  const catalog = new Map(STARTER_CATALOG.map(movie => [movieKey(movie), movie]));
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
    day={discoveryDay().day} tmdbLookupAvailable={tmdbLookupAvailable}/>;
}
