import "server-only";
import { prisma } from "./prisma";
import { getListItemDetails, getRecommendations as tmdbRecommendations, getTrending, type TmdbListItem } from "./tmdb";
import { toTmdbMediaType } from "./dto";
import { getCoLikeIndex } from "./co-likes";
import { discoveryDay } from "./discovery-day";
import { isRecommendationEligible } from "./pick-eligibility";
import { STARTER_CATALOG } from "./starter-catalog";
import type { MediaType, ProfileRecommendationDTO, TrendingDTO } from "./types";

// Widen the candidate pool for a long, browsable list: more seed titles, several TMDB pages per
// seed. Results are cached (per seed signature) so the extra calls only happen on a cold cache.
const MAX_SEEDS = 12;
const MAX_COLLABORATIVE_SEEDS = 40;
const MIN_COLLABORATIVE_RESULTS = 20;
const PAGES_PER_SEED = 3;
const MAX_RESULTS = 320;
const MAX_CACHE_USERS = 2000;
const CACHE_TTL_MS = 30 * 60 * 1000;

export interface RecommendationResult {
  items: TrendingDTO[];
  /** True when tailored to the user's ratings; false when we fell back to trending. */
  personalized: boolean;
}

const cache = new Map<string, { signature: string; candidates: TrendingDTO[]; expiresAt: number }>();

function remember(userId: string, signature: string, candidates: TrendingDTO[]) {
  cache.delete(userId);
  cache.set(userId, { signature, candidates, expiresAt: Date.now() + CACHE_TTL_MS });
  if (cache.size > MAX_CACHE_USERS) cache.delete(cache.keys().next().value!);
}

function ownedKey(tmdbId: number, mediaType: MediaType): string {
  return `${tmdbId}:${mediaType}`;
}

const PROFILE_REC_LIMIT = 30;
const PROFILE_REC_LOOKUPS_IN_FLIGHT = 8;

/**
 * Recommendations surfaced on someone's profile: titles the owner has RATED (their whole watched
 * collection — not just the ones they wrote a review for), that the viewer hasn't added, in one
 * ranked list. Score = 60% the owner's own rating + 40% how well the title matches the viewer's
 * taste (their watched titles' genre affinity, weighted by rating). Logged-out / taste-less viewers
 * fall back to purely the owner's rating. The owner's rating is used ONLY to rank — it is never
 * returned to the client or displayed, so the profile surfaces *what* the owner liked without
 * exposing their private rating values. Returns [] for your own profile or when the owner has
 * rated nothing the viewer doesn't already have.
 */
export async function getProfileRecommendations(
  profileUserId: string,
  viewerId: string | null
): Promise<ProfileRecommendationDTO[]> {
  if (viewerId && viewerId === profileUserId) return []; // don't recommend a profile to itself

  // The owner's taste = their rated, watched titles. Their own Title rows carry the display
  // metadata (poster/genres/id) directly, so no cross-user resolution is needed.
  const ownerTitles = await prisma.title.findMany({
    where: { userId: profileUserId, status: "WATCHED", rating: { not: null } },
    select: {
      id: true,
      tmdbId: true,
      mediaType: true,
      title: true,
      posterUrl: true,
      releaseYear: true,
      releaseDate: true,
      voteAverage: true,
      genres: true,
      rating: true,
    },
    orderBy: { rating: "desc" },
  });
  if (ownerTitles.length === 0) return [];

  // Viewer taste: exclude what they already have, and build a genre-affinity map from their titles.
  const viewerOwnedKeys = new Set<string>();
  const genreAffinity = new Map<string, number>();
  if (viewerId) {
    const viewerTitles = await prisma.title.findMany({
      where: { userId: viewerId },
      select: { tmdbId: true, mediaType: true, status: true, rating: true, genres: true },
    });
    for (const t of viewerTitles) {
      viewerOwnedKeys.add(ownedKey(t.tmdbId, t.mediaType));
      const weight = t.status === "WATCHED" ? (t.rating ?? 3) / 5 : 0.3;
      for (const g of t.genres) genreAffinity.set(g, (genreAffinity.get(g) ?? 0) + weight);
    }
  }

  const candidates = ownerTitles.filter((t) => !viewerOwnedKeys.has(ownedKey(t.tmdbId, t.mediaType)));
  if (candidates.length === 0) return [];

  const rawGenre = candidates.map((t) => t.genres.reduce((sum, g) => sum + (genreAffinity.get(g) ?? 0), 0));
  const maxGenre = Math.max(0, ...rawGenre);

  const ranked = candidates
    .map((t, i) => {
      const ownerScore = (t.rating ?? 0) / 5;
      const genreBoost = maxGenre > 0 ? rawGenre[i] / maxGenre : 0;
      // 60% the owner's rating, 40% the viewer's taste match. No viewer taste → purely their rating.
      const score = maxGenre > 0 ? ownerScore * 0.6 + genreBoost * 0.4 : ownerScore;
      return { t, score };
    })
    .sort((a, b) => b.score - a.score || (b.t.rating ?? 0) - (a.t.rating ?? 0));
  const day = discoveryDay().day;
  const vet = async ({ t }: (typeof ranked)[number]) => {
    const known = STARTER_CATALOG.find(movie => movie.tmdbId === t.tmdbId && movie.mediaType === t.mediaType);
    const saved = { ...t, voteAverage: t.voteAverage ?? known?.voteAverage ?? 0, releaseDate: t.releaseDate?.toISOString().slice(0, 10) };
    if (isRecommendationEligible(saved, day)) return t;
    const item = await getListItemDetails(t.tmdbId, toTmdbMediaType(t.mediaType)).catch(() => null);
    return item && isRecommendationEligible({ ...item, mediaType: t.mediaType }, day) ? t : null;
  };
  const vetted: (typeof candidates)[number][] = [];
  for (let start = 0; start < ranked.length && vetted.length < PROFILE_REC_LIMIT;) {
    const size = Math.min(PROFILE_REC_LOOKUPS_IN_FLIGHT, PROFILE_REC_LIMIT - vetted.length);
    const batch = await Promise.all(ranked.slice(start, start + size).map(vet));
    for (const item of batch) if (item) vetted.push(item);
    start += size;
  }
  return vetted
    .map(t => ({
      tmdbId: t.tmdbId,
      mediaType: t.mediaType,
      title: t.title,
      posterUrl: t.posterUrl,
      releaseYear: t.releaseYear,
      titleId: t.id,
    }));
}

function toDTO(item: TmdbListItem): TrendingDTO {
  return {
    tmdbId: item.tmdbId,
    mediaType: item.mediaType === "tv" ? "TV" : "MOVIE",
    title: item.title,
    releaseYear: item.releaseYear,
    releaseDate: item.releaseDate,
    voteCount: item.voteCount,
    posterUrl: item.posterUrl,
    backdropUrl: item.backdropUrl,
    overview: item.overview,
    voteAverage: item.voteAverage,
    popularity: item.popularity,
    livePopularity: true,
    genres: item.genres,
    runtime: item.runtime,
    alreadyAdded: null,
  };
}

async function trendingFallback(ownedKeys: Set<string>, day: string): Promise<TrendingDTO[]> {
  const items = await getTrending("week", 5).catch(() => []);
  return items.map(toDTO)
    .filter((item) => !ownedKeys.has(ownedKey(item.tmdbId, item.mediaType)) && isRecommendationEligible(item, day))
    .sort((a, b) => b.voteAverage - a.voteAverage)
    .slice(0, MAX_RESULTS)
    .map((item) => ({ ...item, popularity: 0, livePopularity: undefined }));
}

async function forCurrentLibrary(candidates: TrendingDTO[], ownedKeys: Set<string>): Promise<RecommendationResult> {
  const day = discoveryDay().day;
  const items = candidates.filter((item) => !ownedKeys.has(ownedKey(item.tmdbId, item.mediaType)) && isRecommendationEligible(item, day)).slice(0, MAX_RESULTS);
  const personalized = items.length > 0;
  if (items.length < MAX_RESULTS) {
    const seen = new Set(items.map((item) => ownedKey(item.tmdbId, item.mediaType)));
    for (const item of await trendingFallback(ownedKeys, day)) {
      if (items.length === MAX_RESULTS) break;
      if (!seen.has(ownedKey(item.tmdbId, item.mediaType))) items.push(item);
    }
  }
  return { items, personalized };
}

/**
 * Personalized recommendations. We seed from the user's highest-rated watched titles, pull TMDB's
 * recommendations for each, and aggregate: a candidate's score is the sum, over every seed that
 * recommended it, of (seed rating) × (that seed's rank weight) × (the candidate's position weight).
 * So titles that show up across several of your favourites — and higher up each list — rise to the
 * top. Titles you already have are excluded; ties break on TMDB rating. New users get trending.
 */
export async function getRecommendationsForUser(userId: string): Promise<RecommendationResult> {
  const [owned, feedback] = await Promise.all([prisma.title.findMany({
    where: { userId },
    select: { tmdbId: true, mediaType: true, status: true, rating: true, watchedAt: true },
  }), prisma.tasteSignal.findMany({
    where: { userId },
    select: { tmdbId: true, mediaType: true, action: true, updatedAt: true },
  })]);
  const ownedKeys = new Set([...owned, ...feedback].map((t) => ownedKey(t.tmdbId, t.mediaType)));

  const seedsByTitle = new Map(owned.filter((t) => t.status === "WATCHED" && (t.rating ?? 3) > 2)
    .map((t) => [ownedKey(t.tmdbId, t.mediaType), { ...t, watchedAt: t.watchedAt ?? new Date(0) }]));
  for (const { tmdbId, mediaType, action, updatedAt } of feedback) {
    const key = ownedKey(tmdbId, mediaType);
    if (action !== "love") {
      seedsByTitle.delete(key);
    } else if ((seedsByTitle.get(key)?.rating ?? 0) < 4) {
      seedsByTitle.set(key, { tmdbId, mediaType, status: "WATCHED", rating: 4, watchedAt: updatedAt });
    }
  }
  const watched = [...seedsByTitle.values()].sort((a, b) =>
    (b.rating ?? 0) - (a.rating ?? 0) || b.watchedAt.getTime() - a.watchedAt.getTime());
  const seeds = watched.slice(0, MAX_SEEDS);

  if (seeds.length === 0) {
    return { items: await trendingFallback(ownedKeys, discoveryDay().day), personalized: false };
  }

  const collaborativeSeeds = watched.filter((item) => (item.rating ?? 0) >= 4).slice(0, MAX_COLLABORATIVE_SEEDS);
  const coLikes = collaborativeSeeds.length ? await getCoLikeIndex() : null;
  const seedSignature = watched.slice(0, MAX_COLLABORATIVE_SEEDS).map((s) => `${s.tmdbId}:${s.mediaType}:${s.rating ?? ""}`).join(",");
  const feedbackExclusions = coLikes?.peerCount
    ? feedback.map((item) => ownedKey(item.tmdbId, item.mediaType)).sort().join(",")
    : "";
  const signature = `${coLikes?.version ?? ""}|${seedSignature}|${feedbackExclusions}`;
  const hit = cache.get(userId);
  if (hit?.signature === signature && hit.expiresAt > Date.now()) return forCurrentLibrary(hit.candidates, ownedKeys);

  const collaborative = await coLikes?.candidates(userId, collaborativeSeeds, ownedKeys) ?? [];
  const day = discoveryDay().day;
  if (collaborative.filter((item) => !ownedKeys.has(ownedKey(item.tmdbId, item.mediaType)) && isRecommendationEligible(item, day)).length >= MIN_COLLABORATIVE_RESULTS) {
    remember(userId, signature, collaborative);
    return forCurrentLibrary(collaborative, ownedKeys);
  }

  const perSeed = await Promise.all(
    seeds.map(async (seed, idx) => {
      // Pull several pages per seed to deepen the pool (empty/short pages are harmless).
      const pages = await Promise.all(
        Array.from({ length: PAGES_PER_SEED }, (_, p) =>
          tmdbRecommendations(seed.tmdbId, toTmdbMediaType(seed.mediaType), p + 1)
        )
      );
      const recs = pages.flat();
      // Higher-rated seeds (and earlier ones in the sorted list) carry more weight.
      const seedWeight = ((seed.rating ?? 3) / 5) * (1 - idx * 0.08);
      return { recs, seedWeight };
    })
  );

  const scored = new Map<string, { item: TmdbListItem; score: number }>();
  for (const { recs, seedWeight } of perSeed) {
    recs.forEach((rec, rank) => {
      const key = ownedKey(rec.tmdbId, rec.mediaType === "tv" ? "TV" : "MOVIE");
      const positionWeight = 1 / (1 + rank * 0.1);
      const delta = seedWeight * positionWeight;
      const prev = scored.get(key);
      if (prev) prev.score += delta;
      else scored.set(key, { item: rec, score: delta });
    });
  }

  const maxScore = Math.max(1, ...[...scored.values()].map(({ score }) => score));
  const ranked = [...scored.values()]
    .sort((a, b) => b.score - a.score || b.item.voteAverage - a.item.voteAverage)
    .map(({ item, score }) => ({ ...toDTO(item), tmdbAffinity: score / maxScore }));

  if (ranked.length > 0) remember(userId, signature, ranked);
  return forCurrentLibrary(ranked, ownedKeys);
}
