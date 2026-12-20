import { auth } from "@clerk/nextjs/server";
import { CustomListsStudio } from "@/components/custom-lists-studio";
import { authConfigured } from "@/lib/app-mode";
import { movieKey, type DiscoveryMovie } from "@/lib/discovery-types";
import { listPreview, previewMetadata } from "@/lib/share-preview";
import { STARTER_CATALOG } from "@/lib/starter-catalog";

export const dynamic = "force-dynamic";
export const metadata = previewMetadata(listPreview(null));

export default async function CustomListsPage() {
  const enabled = authConfigured();
  const { userId } = enabled ? await auth() : { userId: null };
  let catalog: DiscoveryMovie[] = STARTER_CATALOG;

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

  return <CustomListsStudio catalog={catalog} storageScope={userId ?? undefined} authEnabled={enabled} />;
}
