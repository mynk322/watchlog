import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { DoubleFeaturePageView } from "@/components/double-feature-page-view";
import { authConfigured } from "@/lib/app-mode";
import { parseDoubleFeatureParams, resolveDoubleFeaturePair } from "@/lib/double-feature";
import { movieKey, type DiscoveryMovie } from "@/lib/discovery-types";
import { doubleFeaturePreview, previewMetadata } from "@/lib/share-preview";
import { STARTER_CATALOG } from "@/lib/starter-catalog";

export const dynamic = "force-dynamic";

type RawSearchParams = Record<string, string | string[] | undefined>;

function toSearchParams(raw: RawSearchParams): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string") params.set(key, value);
    else if (Array.isArray(value) && typeof value[0] === "string") params.set(key, value[0]);
  }
  return params;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}): Promise<Metadata> {
  const params = toSearchParams(await searchParams);
  return previewMetadata(doubleFeaturePreview(params));
}

export default async function DoubleFeaturePage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = toSearchParams(await searchParams);
  const parsed = parseDoubleFeatureParams(params);

  let catalog: DiscoveryMovie[] = STARTER_CATALOG;
  if (process.env.TMDB_API_KEY) {
    try {
      const { getDiscoveryCandidates } = await import("@/lib/tmdb");
      const fresh = (await getDiscoveryCandidates()).map(movie => ({ ...movie, mediaType: "MOVIE" as const }));
      if (fresh.length) {
        const starterByKey = new Map(STARTER_CATALOG.map(movie => [movieKey(movie), movie]));
        const merged = fresh.map(movie => {
          const known = starterByKey.get(movieKey(movie));
          if (!known) return movie;
          return {
            ...movie,
            runtime: movie.runtime && movie.runtime > 0 ? movie.runtime : known.runtime,
            genres: movie.genres.length ? movie.genres : known.genres,
          };
        });
        catalog = [...new Map([...STARTER_CATALOG, ...merged].map(movie => [movieKey(movie), movie])).values()];
      }
    } catch {
      /* Starter catalog remains available offline. */
    }
  }

  const enabled = authConfigured();
  const { userId } = enabled ? await auth() : { userId: null };
  const initialPairing = parsed ? resolveDoubleFeaturePair(parsed, catalog) : null;

  return (
    <DoubleFeaturePageView
      initialPairing={initialPairing}
      catalog={catalog}
      day={new Date().toISOString().slice(0, 10)}
      storageScope={userId ?? undefined}
    />
  );
}
