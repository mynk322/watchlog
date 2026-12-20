import { isDiscoveryDay } from "./discovery-day";
import type { DiscoveryMovie } from "./discovery-types";
import { preferStreaming, type WatchAvailability, type WatchProvider } from "./watch-providers";

export const DISCOVERY_MOODS = ["For you", "Comfort watch", "Mind-bending", "On the edge", "Hidden gems"] as const;
export const DISCOVERY_LENGTHS = ["Any length", "Under 95 minutes", "Under 2 hours"] as const;
export interface DiscoveryFilters {
  mood: typeof DISCOVERY_MOODS[number];
  length: typeof DISCOVERY_LENGTHS[number];
  reach: "balanced" | "gems" | "mainstream";
  tone: "any" | "lighter" | "darker";
}
export const DEFAULT_DISCOVERY_FILTERS: DiscoveryFilters = { mood: "For you", length: "Any length", reach: "balanced", tone: "any" };
export type DiscoveryFallback = "filters" | "services" | "services-and-filters" | null;

/** Unknown dates in the current year are not evidence that a film is out. */
export function isReleasedDiscoveryTitle(movie: DiscoveryMovie, day: string) {
  if (movie.releaseDate) return isDiscoveryDay(movie.releaseDate) && movie.releaseDate <= day;
  return movie.releaseYear !== null && movie.releaseYear > 1800 && movie.releaseYear < Number(day.slice(0, 4));
}

export const isReleasedDiscoveryFilm = (movie: DiscoveryMovie, day: string) => movie.mediaType === "MOVIE" && isReleasedDiscoveryTitle(movie, day);

const dark = (movie: DiscoveryMovie) => movie.genres.some(genre => ["Horror", "Thriller", "Crime", "War"].includes(genre));
const light = (movie: DiscoveryMovie) => !dark(movie) && movie.genres.some(genre => ["Comedy", "Family", "Animation", "Romance", "Music"].includes(genre));
const knownPopularity = (movie: DiscoveryMovie) => typeof movie.popularity === "number" && Number.isFinite(movie.popularity) && movie.popularity >= 0;
// Popularity changes daily; a low value alone must not turn a blockbuster into a gem.
export const MIN_GEM_VOTES = 100;
export const isDiscoveryGem = (movie: DiscoveryMovie) => knownPopularity(movie) && movie.popularity! < 15 && (movie.dailyVoteAverage ?? movie.voteAverage) >= 7
  && typeof movie.voteCount === "number" && movie.voteCount >= MIN_GEM_VOTES && movie.voteCount <= 1500;

export function fitsDiscoveryFilters(movie: DiscoveryMovie, filters: DiscoveryFilters) {
  if (filters.length !== "Any length") {
    const limit = filters.length === "Under 95 minutes" ? 95 : 120;
    // The upstream shortRuntime flag only proves <120, not <95.
    if (movie.runtime === null ? !(limit === 120 && movie.shortRuntime) : !(movie.runtime > 0 && movie.runtime < limit)) return false;
  }
  switch (filters.mood) {
    case "Comfort watch": return light(movie);
    case "Mind-bending": return !movie.genres.includes("Family") && movie.genres.some(genre => ["Science Fiction", "Mystery"].includes(genre));
    case "On the edge": return dark(movie) || movie.genres.includes("Action");
    case "Hidden gems": return isDiscoveryGem(movie);
    default: return true;
  }
}

/** Explicit session-only preferences, applied AFTER the shipped taste ranking. */
function tune(movies: DiscoveryMovie[], filters: DiscoveryFilters) {
  if (filters.reach === "balanced" && filters.tone === "any") return movies;
  const toneMatch = filters.tone === "lighter" ? light : filters.tone === "darker" ? dark : () => false;
  return [...movies].sort((a, b) => {
    const tone = Number(toneMatch(b)) - Number(toneMatch(a));
    if (tone || filters.reach === "balanced") return tone;
    if (filters.reach === "gems" && isDiscoveryGem(a) !== isDiscoveryGem(b)) return Number(isDiscoveryGem(b)) - Number(isDiscoveryGem(a));
    // Unknown popularity never masquerades as a hidden gem.
    const known = Number(knownPopularity(b)) - Number(knownPopularity(a));
    return known || (filters.reach === "gems" ? a.popularity! - b.popularity! : b.popularity! - a.popularity!) || 0;
  });
}

export function discoveryShelf(ranked: DiscoveryMovie[], filters: DiscoveryFilters, day: string,
  availability: Record<string, WatchAvailability> = {}, services: number[] = [], only = false, serviceCatalog?: WatchProvider[]) {
  const released = ranked.filter(movie => isReleasedDiscoveryFilm(movie, day));
  const onServices = preferStreaming(released, availability, services, only, serviceCatalog);
  const matches = onServices.filter(movie => fitsDiscoveryFilters(movie, filters));
  const elsewhere = released.filter(movie => fitsDiscoveryFilters(movie, filters));
  const fallback: DiscoveryFallback = matches.length ? null : onServices.length ? "filters" : elsewhere.length ? "services" : released.length ? "services-and-filters" : null;
  const pool = matches.length ? matches : onServices.length ? onServices : elsewhere.length ? elsewhere : released;
  // Keep service matches first even when tuning reorders the pool. In the explicit
  // no-service fallback these are alternatives, never claimed as included streams.
  const items = preferStreaming(tune(pool, filters), availability, services, fallback?.startsWith("services") ? false : only, serviceCatalog);
  return { items, fallback, matchingCount: matches.length };
}
