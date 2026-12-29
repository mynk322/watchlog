import { isReleasedDiscoveryFilm } from "./discovery-filters";
import { recommendationReason } from "./discovery-ranking";
import type { DiscoveryMovie, TasteEntry } from "./discovery-types";
import { preferStreaming, type WatchAvailability, type WatchProvider } from "./watch-providers";

export type QuickPickRuntime = "short" | "medium" | "epic";
export type QuickPickCompany = "solo" | "date" | "friends" | "family";
export type QuickPickOptions = { runtime: QuickPickRuntime; company: QuickPickCompany; onMyServicesOnly: boolean };
export type QuickPickItem = { movie: DiscoveryMovie; explanation: string; trailerUrl: string };

const COMPANY_GENRES = {
  date: ["Romance", "Drama", "Comedy", "Mystery", "Music"],
  friends: ["Comedy", "Action", "Adventure", "Thriller", "Science Fiction", "Crime"],
  family: ["Family", "Animation", "Adventure", "Comedy"],
};
const FAMILY_EXCLUDED = ["Horror", "Crime", "War"];
const COMPANY_REASON: Record<QuickPickCompany, string> = {
  solo: "for a solo watch",
  date: "for date night",
  friends: "for a night with friends",
  family: "for family movie night",
};

function fitsRuntime({ runtime, shortRuntime }: DiscoveryMovie, budget: QuickPickRuntime) {
  if (runtime === null) return budget === "medium" && shortRuntime === true;
  if (budget === "short") return runtime > 0 && runtime < 95;
  if (budget === "medium") return runtime >= 95 && runtime <= 135;
  return runtime > 135;
}

function fitsCompany({ genres }: DiscoveryMovie, company: QuickPickCompany) {
  if (company === "solo") return true;
  if (company === "family" && genres.some(genre => FAMILY_EXCLUDED.includes(genre))) return false;
  return genres.some(genre => COMPANY_GENRES[company].includes(genre));
}

export function buildQuickPicks(
  ranked: DiscoveryMovie[], entries: TasteEntry[], day: string, options: QuickPickOptions,
  availability: Record<string, WatchAvailability> = {}, selectedServices: number[] = [], serviceCatalog?: WatchProvider[],
): { picks: QuickPickItem[]; fallbackNotice: string | null } {
  const { runtime, company, onMyServicesOnly } = options;
  const matching = ranked.filter(movie => isReleasedDiscoveryFilm(movie, day) && fitsRuntime(movie, runtime) && fitsCompany(movie, company));
  let pool = matching;
  let fallbackNotice: string | null = null;
  if (onMyServicesOnly) {
    if (!selectedServices.length) {
      fallbackNotice = "No services selected yet. Choose your services in Discover to filter these picks.";
    } else if (matching.length) {
      const streaming = preferStreaming(matching, availability, selectedServices, true, serviceCatalog);
      if (streaming.length) pool = streaming;
      else fallbackNotice = "No matches confirmed on your services. Showing picks without the service filter.";
    }
  }
  const hasLoves = entries.some(entry => entry.action === "love");
  return {
    picks: pool.slice(0, 3).map(movie => {
      const reason = hasLoves ? recommendationReason(movie, entries) : "An editorial quick pick";
      const length = movie.runtime === null ? "likely under two hours" : `${movie.runtime} minutes`;
      const query = [movie.title, movie.releaseYear, "official trailer"].filter(Boolean).join(" ");
      return {
        movie,
        explanation: `${reason} — ${length} ${COMPANY_REASON[company]}.`,
        trailerUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
      };
    }),
    fallbackNotice,
  };
}
