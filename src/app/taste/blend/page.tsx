import type { Metadata } from "next";
import { TasteBlend } from "@/components/taste-blend";
import { STARTER_CATALOG } from "@/lib/starter-catalog";
import { movieKey, type DiscoveryMovie } from "@/lib/discovery-types";

export const metadata: Metadata = { title: "Your taste, together · Watchlog", description: "A few quick ratings. A taste match. Something you’ll both want to watch. No signup needed.", robots: { index: false, follow: false } };

export default async function TasteBlendPage() {
  let catalog: DiscoveryMovie[] = STARTER_CATALOG;
  let live = false;
  if (process.env.TMDB_API_KEY) {
    try {
      const { getDiscoveryCandidates } = await import("@/lib/tmdb");
      const fresh = (await getDiscoveryCandidates()).map(movie => ({ ...movie, mediaType: "MOVIE" as const }));
      if (fresh.length) {
        catalog = [...new Map([...STARTER_CATALOG, ...fresh].map(movie => [movieKey(movie), movie])).values()];
        live = true;
      }
    } catch { /* The labelled starter collection remains available. */ }
  }
  return <TasteBlend catalog={catalog} day={new Date().toISOString().slice(0, 10)} live={live}/>;
}
