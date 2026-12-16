import "server-only";
import { movieKey, type DiscoveryMovie } from "./discovery-types";
import { sharedFilm } from "./share-links";

export async function resolveSharedFilm(key: string | undefined, catalog: DiscoveryMovie[]): Promise<DiscoveryMovie | null> {
  const shared = sharedFilm(new URLSearchParams({ film: key ?? "" }));
  if (!shared) return null;
  const known = catalog.find(movie => movieKey(movie) === shared.key);
  if (known) return known;
  if (!process.env.TMDB_API_KEY) return null;
  // A shared title can be the 21st search match. Resolve its identity, not its name.
  const [id, type] = shared.key.split(":");
  try {
    const { getListItemDetails } = await import("./tmdb");
    const movie = await getListItemDetails(Number(id), type === "TV" ? "tv" : "movie");
    if (movie.tmdbId !== Number(id)) return null;
    return { ...movie, mediaType: type === "TV" ? "TV" : "MOVIE" };
  } catch { return null; }
}
