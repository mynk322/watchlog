import { auth } from "@clerk/nextjs/server";
import { authConfigured, pollsConfigured } from "@/lib/app-mode";
import { STARTER_CATALOG } from "@/lib/starter-catalog";
import { movieKey, type DiscoveryLibraryItem, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import { parseTasteEntry } from "@/lib/discovery-validation";
import { resolveSharedFilm } from "@/lib/shared-film";
import { discoveryDay } from "@/lib/discovery-day";
import { DiscoveryWorkspace, type DiscoveryView } from "./discovery-workspace";

export async function DiscoveryPage({ view = "discover", sharedKey }: { view?: DiscoveryView; sharedKey?: string }) {
  const rankingDay = discoveryDay().day;
  const enabled = authConfigured();
  const { userId } = enabled ? await auth() : { userId: null };
  let library: DiscoveryLibraryItem[] = [];
  const libraryWatchDates: Record<string, string> = {};
  let initialTaste: TasteEntry[] = [];
  let catalog = STARTER_CATALOG;
  let live = false;
  let libraryUnavailable = !!userId && !process.env.DATABASE_URL;
  if (userId && process.env.DATABASE_URL) {
    try {
      const { prisma } = await import("@/lib/prisma");
      const titles = await prisma.title.findMany({ where: { userId }, orderBy: { addedAt: "desc" } });
      library = titles.map(t => ({ ...t, releaseDate: t.releaseDate?.toISOString().slice(0, 10) ?? null, overview: t.overview ?? "", voteAverage: t.voteAverage ?? 0 }));
      if (view === "taste") {
        for (const t of titles) {
          if (t.status === "WATCHED" && t.mediaType === "MOVIE" && t.watchedAt) libraryWatchDates[movieKey(t)] = t.watchedAt.toISOString();
        }
      }
      const signals = await prisma.tasteSignal.findMany({ where: { userId }, orderBy: { updatedAt: "desc" } });
      initialTaste = signals.map(s => parseTasteEntry({ movie: s.movie, action: s.action, watchLog: s.watchLog, updatedAt: s.updatedAt.toISOString() })).filter((e): e is TasteEntry => e !== null);
    } catch { libraryUnavailable = true; }
  }
  if (process.env.TMDB_API_KEY) {
    try {
      const { getDiscoveryCandidates } = await import("@/lib/tmdb");
      const [primary, wider] = await Promise.all([
        (async () => {
          if (!process.env.DATABASE_URL) return [];
          try {
            if (userId) return (await (await import("@/lib/recommendations")).getRecommendationsForUser(userId)).items;
            return (await import("@/lib/trending")).getTrendingItems();
          } catch { return []; }
        })(),
        getDiscoveryCandidates(),
      ]);
      const broad = wider.map((movie) => ({ ...movie, dailyVoteAverage: movie.voteAverage, mediaType: "MOVIE" as const }));
      const starters = new Map(STARTER_CATALOG.map(m => [movieKey(m), m]));
      const additions = new Map(broad.map((movie) => [movieKey(movie), movie]));
      const genresOr = (genres: string[] | undefined, fallback: string[] = []) => genres?.length ? genres : fallback;
      const fresh: DiscoveryMovie[] = primary.map((m) => {
        const extra = additions.get(movieKey(m));
        const starter = starters.get(movieKey(m));
        return {
          ...m, shortRuntime: extra?.shortRuntime ?? starter?.shortRuntime,
          genres: genresOr(m.genres, genresOr(extra?.genres, starter?.genres)),
          runtime: m.runtime ?? extra?.runtime ?? starter?.runtime ?? null,
          overview: m.overview ?? "", voteAverage: m.voteAverage ?? 0,
          releaseDate: extra?.releaseDate ?? ("releaseDate" in m ? m.releaseDate : undefined),
          voteCount: extra?.voteCount ?? ("voteCount" in m ? m.voteCount : undefined),
          dailyVoteAverage: extra?.voteAverage ?? m.voteAverage ?? 0,
          popularity: extra?.popularity ?? ("popularity" in m ? m.popularity : undefined),
          livePopularity: extra?.livePopularity ?? ("livePopularity" in m ? m.livePopularity : undefined),
        };
      });
      const merged = new Map(fresh.map((movie) => [movieKey(movie), movie]));
      for (const movie of broad) {
        const key = movieKey(movie);
        if (merged.has(key)) continue;
        const starter = starters.get(key);
        merged.set(key, {
          ...movie,
          genres: genresOr(movie.genres, starter?.genres),
          runtime: movie.runtime ?? starter?.runtime ?? null,
          shortRuntime: movie.shortRuntime ?? starter?.shortRuntime,
        });
      }
      for (const movie of STARTER_CATALOG) {
        if (!merged.has(movieKey(movie))) merged.set(movieKey(movie), movie);
      }
      catalog = [...merged.values()];
      live = fresh.length > 0 || broad.length > 0;
    } catch { /* An editorial shelf remains useful during an upstream outage. */ }
  }
  const sharedMovie = await resolveSharedFilm(sharedKey, catalog, !!userId);
  return <DiscoveryWorkspace key={userId ?? "guest"} storageScope={userId ?? undefined} rankingDay={rankingDay} sharedMovie={sharedMovie} initialTaste={initialTaste} initialView={view} catalog={catalog} library={library} libraryWatchDates={libraryWatchDates} signedIn={!!userId} authEnabled={enabled} live={live} libraryUnavailable={libraryUnavailable} pollsEnabled={pollsConfigured()} />;
}
