import "server-only";
import { randomInt } from "node:crypto";
import { homeWatchOffers } from "./blend-watchability";
import { buildSwipeDeck } from "./discovery-picks";
import { isRecommendationEligible } from "./pick-eligibility";
import { STARTER_CATALOG } from "./starter-catalog";
import { ROOM_DECK_SIZE, type RoomFilm } from "./swipe-room";
import { getListItemDetails } from "./tmdb";
import { getWatchAvailability } from "./tmdb-watch-providers";
import type { WatchCountry } from "./watch-providers";

// Only the default pool is cached, keyed by the allowlisted country.
const cache = new Map<WatchCountry, { until: number; deck: Promise<RoomFilm[]> }>();
async function confirmRoomFilm(tmdbId: number, country: WatchCountry, today: string) {
  try {
    const [film, availability] = await Promise.all([
      getListItemDetails(tmdbId, "movie"), getWatchAvailability(tmdbId, "MOVIE", country),
    ]);
    const offers = homeWatchOffers(availability);
    if (film.tmdbId !== tmdbId || !film.title.trim() ||
      !isRecommendationEligible({ ...film, mediaType: "MOVIE" }, today) || !offers.length ||
      !availability.link || availability.link.length > 500) return null;
    return {
      tmdbId: film.tmdbId, title: [...film.title].slice(0, 150).join(""),
      posterUrl: film.posterUrl?.startsWith("https://image.tmdb.org/") ? film.posterUrl.slice(0, 500) : null,
      overview: [...film.overview].slice(0, 600).join(""), releaseYear: film.releaseYear,
      rating: film.voteAverage, watchUrl: availability.link,
      offers: offers.map(group => `${group.label}: ${group.providers.map(provider => provider.name).join(", ")}`).join(" · ").slice(0, 500),
    } satisfies RoomFilm;
  } catch { return null; } // Unknown release/quality/availability never enters a room.
}

async function buildDeck(country: WatchCountry) {
  const today = new Date().toISOString().slice(0, 10);
  const candidates = buildSwipeDeck(STARTER_CATALOG, today).slice(0, 32);
  const deck: RoomFilm[] = [];
  for (let offset = 0; offset < candidates.length && deck.length < ROOM_DECK_SIZE * 2; offset += 4) {
    const films = await Promise.all(candidates.slice(offset, offset + 4).map(({ tmdbId }) => confirmRoomFilm(tmdbId, country, today)));
    deck.push(...films.filter((film): film is RoomFilm => film !== null));
  }
  return deck;
}

export function sampleRoomDeck(pool: RoomFilm[], nextIndex: (maximum: number) => number = randomInt) {
  const films = [...pool];
  for (let index = films.length - 1; index > 0; index--) {
    const other = nextIndex(index + 1);
    [films[index], films[other]] = [films[other], films[index]];
  }
  return films.slice(0, ROOM_DECK_SIZE);
}

export async function loadRoomDeck(country: WatchCountry, seedIds?: number[]) {
  if (seedIds) {
    const today = new Date().toISOString().slice(0, 10);
    const seeds = await Promise.all(seedIds.map(id => confirmRoomFilm(id, country, today)));
    return seeds.filter((seed): seed is RoomFilm => seed !== null);
  }
  const existing = cache.get(country);
  if (existing && existing.until > Date.now()) return sampleRoomDeck(await existing.deck);
  const entry = { until: Date.now() + 60 * 60_000, deck: buildDeck(country) };
  cache.set(country, entry);
  try {
    const deck = await entry.deck;
    if (deck.length < 3 && cache.get(country) === entry) cache.delete(country);
    // Cache the confirmed pool, not a room's choices: restarts get a fresh subset/order.
    // The chosen deck is then frozen in Postgres so every friend sees exactly the same films.
    return sampleRoomDeck(deck);
  } catch (error) {
    if (cache.get(country) === entry) cache.delete(country);
    throw error;
  }
}
