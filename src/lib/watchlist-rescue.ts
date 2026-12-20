import { movieKey, type DiscoveryMovie, type TasteEntry } from "./discovery-types";
import { matchesServices, type WatchAvailability, type WatchProvider } from "./watch-providers";

export interface RescuedWatchlistItem {
  movie: DiscoveryMovie;
  onServices: boolean;
  quickWatch: boolean;
  cue: string;
}

export function watchlistRescuePicks(saved: TasteEntry[], availability: Record<string, WatchAvailability>,
  selectedServices: number[], services: WatchProvider[], limit = 6, onlyMyServices = false) {
  const requireServiceMatch = onlyMyServices && selectedServices.length > 0;
  const ranked = saved.filter(({ action }) => action === "save").map(({ movie, updatedAt }) => {
    const onServices = selectedServices.length > 0 && matchesServices(availability[movieKey(movie)], selectedServices, services);
    const quickWatch = movie.mediaType === "MOVIE" &&
      (movie.runtime === null ? movie.shortRuntime === true : movie.runtime > 0 && movie.runtime < 120);
    const duration = movie.runtime === null ? "Under 2h" : `${movie.runtime}m`;
    const cue = onServices ? quickWatch ? `On your services · ${duration}` : "On your services"
      : quickWatch ? `Quick watch · ${duration}` : "Saved for tonight";
    const item: RescuedWatchlistItem = { movie, onServices, quickWatch, cue };
    return { item, tier: Number(onServices) * 2 + Number(quickWatch), updatedAt: Date.parse(updatedAt) };
  }).filter(({ item }) => !requireServiceMatch || item.onServices).sort((a, b) => b.tier - a.tier ||
    (Number.isFinite(b.updatedAt) ? b.updatedAt : -Infinity) - (Number.isFinite(a.updatedAt) ? a.updatedAt : -Infinity));
  return {
    items: ranked.slice(0, Math.max(0, limit)).map(({ item }) => item),
    hasStreamingMatches: ranked.some(({ item }) => item.onServices),
    hasQuickMatches: ranked.some(({ item }) => item.quickWatch),
  };
}
