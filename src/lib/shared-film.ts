import "server-only";
import { headers } from "next/headers";
import { movieKey, type DiscoveryMovie } from "./discovery-types";
import { sharedFilm } from "./share-links";

export async function resolveSharedFilm(key: string | undefined, catalog: DiscoveryMovie[], signedIn = false): Promise<DiscoveryMovie | null> {
  const shared = sharedFilm(new URLSearchParams({ film: key ?? "" }));
  if (!shared) return null;
  const known = catalog.find(movie => movieKey(movie) === shared.key);
  if (known) return known;
  if (!process.env.TMDB_API_KEY) return null;
  // A shared title can be the 21st search match. Resolve its identity, not its name.
  const [id, type] = shared.key.split(":");
  try {
    if (!signedIn) {
      const incoming = await headers();
      const ip = incoming.get("x-forwarded-for")?.split(",")[0]?.trim() || incoming.get("x-real-ip") || "unknown";
      const { rateLimit } = await import("./rate-limit");
      // Share search's guest budget: a deep link must not bypass its upstream limit.
      const { allowed } = await rateLimit(`search:${ip}`, 10, 10 * 60 * 1000);
      if (!allowed) return null;
    }
    const { getListItemDetails } = await import("./tmdb");
    const movie = await getListItemDetails(Number(id), type === "TV" ? "tv" : "movie");
    if (movie.tmdbId !== Number(id)) return null;
    return { ...movie, mediaType: type === "TV" ? "TV" : "MOVIE" };
  } catch { return null; }
}
