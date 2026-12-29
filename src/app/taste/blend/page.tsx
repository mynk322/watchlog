import { TasteBlend } from "@/components/taste-blend";
import { pollsConfigured } from "@/lib/app-mode";
import { STARTER_CATALOG } from "@/lib/starter-catalog";
import { movieKey, type DiscoveryMovie } from "@/lib/discovery-types";
import { previewMetadata, TASTE_PREVIEW } from "@/lib/share-preview";
import { enrichDiscoveryMetadata, withStarterMetadata } from "@/lib/tmdb-metadata";

// Favourites stay in the fragment: crawlers get an invite, never the sender's taste payload.
export const metadata = previewMetadata(TASTE_PREVIEW);

export default async function TasteBlendPage() {
  let catalog: DiscoveryMovie[] = STARTER_CATALOG;
  let live = false;
  if (process.env.TMDB_API_KEY) {
    try {
      const { getDiscoveryCandidates } = await import("@/lib/tmdb");
      const fresh = (await getDiscoveryCandidates()).map(movie => ({ ...movie, mediaType: "MOVIE" as const }));
      if (fresh.length) {
        const enriched = await enrichDiscoveryMetadata(fresh.map(withStarterMetadata));
        catalog = [...new Map([...STARTER_CATALOG, ...enriched].map(movie => [movieKey(movie), movie])).values()];
        live = true;
      }
    } catch { /* The labelled starter collection remains available. */ }
  }
  return <TasteBlend catalog={catalog} day={new Date().toISOString().slice(0, 10)} live={live} pollsEnabled={pollsConfigured()}/>;
}
