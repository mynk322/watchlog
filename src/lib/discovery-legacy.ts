import { getGhostItems, removeGhostItem } from "./ghost-watchlist";
import { getTasteSnapshot, recordTaste } from "./discovery-store";
import { movieKey, type DiscoveryMovie } from "./discovery-types";

/** Consume a legacy guest row only after the richer discovery store has it safely. */
export function importLegacyGuest(catalog: DiscoveryMovie[]) {
  for (const item of getGhostItems()) {
    if (!Number.isInteger(item.tmdbId) || !["MOVIE", "TV"].includes(item.mediaType) || typeof item.title !== "string") continue;
    if (!getTasteSnapshot().some(e => movieKey(e.movie) === movieKey(item))) {
      const movie = catalog.find(m => movieKey(m) === movieKey(item)) ?? {
        tmdbId: item.tmdbId, mediaType: item.mediaType, title: item.title, posterUrl: item.posterUrl,
        releaseYear: null, backdropUrl: null, overview: "", genres: [], runtime: null, voteAverage: 0,
      };
      recordTaste(movie, item.status === "WATCHED" ? "seen" : "save");
    }
    removeGhostItem(item.tmdbId, item.mediaType);
  }
}
