import "server-only";
import { prisma } from "./prisma";
import { posterUrl, backdropUrl } from "./tmdb-shared";

const TMDB_API_BASE = "https://api.themoviedb.org/3";
const TITLE_METADATA_REVALIDATE = 3600;

export type MediaType = "movie" | "tv";

export { posterUrl, backdropUrl, profileUrl, googleSearchUrl } from "./tmdb-shared";

export interface TmdbListItem {
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  releaseYear: number | null;
  releaseDate: string | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  overview: string;
  voteAverage: number;
  voteCount?: number;
  popularity: number;
  genres: string[];
  runtime: number | null;
  shortRuntime?: boolean;
  livePopularity?: true;
  originalLanguage?: string | null;
}

export interface DirectorCredit {
  id: number;
  name: string;
  role: "Director" | "Creator";
  profilePath: string | null;
}

export interface CastMember {
  id: number;
  name: string;
  character: string;
  profilePath: string | null;
}

export interface TmdbDetails extends TmdbListItem {
  tagline: string | null;
  voteCount: number;
  imdbId: string | null;
  status: string | null;
  originalTitle: string | null;
  studios: string[];
  countries: string[];
  languages: string[];
  budget: number | null;
  revenue: number | null;
  watchUrl: string | null;
  numberOfSeasons: number | null;
  /** TV only — episode count per season, 1-indexed (index 0 = season 1). Excludes season 0 (specials). */
  seasonEpisodeCounts: number[];
  /** TV only — from `created_by`, already present on the details response at no extra call cost. */
  creators: DirectorCredit[];
}

function authHeaders(): HeadersInit {
  const token = process.env.TMDB_API_KEY;
  if (!token) {
    throw new Error("TMDB_API_KEY is not set");
  }
  return {
    Authorization: `Bearer ${token}`,
    accept: "application/json",
  };
}

async function tmdbFetch<T>(path: string, params: Record<string, string> = {}, revalidate = 0): Promise<T> {
  const url = new URL(`${TMDB_API_BASE}${path}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  const res = await fetch(url, { headers: authHeaders(), next: { revalidate }, ...(revalidate > 0 ? { signal: AbortSignal.timeout(8000) } : {}) });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`TMDB request failed (${res.status}): ${path} ${body}`);
  }
  return res.json() as Promise<T>;
}

interface RawSearchItem {
  id: number;
  media_type?: "movie" | "tv" | "person";
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path: string | null;
  backdrop_path: string | null;
  overview?: string;
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
  genre_ids?: number[];
  original_language?: string;
  runtime?: number;
  episode_run_time?: number[];
}

const GENRE_NAMES = new Map<number, string>([
  [12, "Adventure"], [14, "Fantasy"], [16, "Animation"], [18, "Drama"], [27, "Horror"],
  [28, "Action"], [35, "Comedy"], [36, "History"], [37, "Western"], [53, "Thriller"],
  [80, "Crime"], [99, "Documentary"], [878, "Science Fiction"], [9648, "Mystery"],
  [10402, "Music"], [10749, "Romance"], [10751, "Family"], [10752, "War"], [10770, "TV Movie"],
  [10759, "Action & Adventure"], [10762, "Kids"], [10763, "News"], [10764, "Reality"],
  [10765, "Sci-Fi & Fantasy"], [10766, "Soap"], [10767, "Talk"], [10768, "War & Politics"],
]);

function normalizeItem(item: RawSearchItem, mediaType: MediaType): TmdbListItem {
  const title = item.title ?? item.name ?? "Untitled";
  const dateStr = item.release_date || item.first_air_date || null;
  const releaseYear = dateStr ? Number(dateStr.slice(0, 4)) || null : null;
  return {
    tmdbId: item.id,
    mediaType,
    title,
    releaseYear,
    releaseDate: dateStr,
    posterUrl: posterUrl(item.poster_path),
    backdropUrl: backdropUrl(item.backdrop_path),
    overview: item.overview ?? "",
    voteAverage: item.vote_average ?? 0,
    voteCount: item.vote_count ?? 0,
    popularity: item.popularity ?? 0,
    genres: (item.genre_ids ?? []).flatMap((id) => GENRE_NAMES.get(id) ?? []),
    runtime: item.runtime ?? item.episode_run_time?.[0] ?? null,
    originalLanguage: item.original_language || null,
  };
}

function normalizeMulti(item: RawSearchItem): TmdbListItem | null {
  if (item.media_type !== "movie" && item.media_type !== "tv") return null;
  return normalizeItem(item, item.media_type);
}

interface RawVideo {
  key: string;
  site: string;
  type: string;
  official?: boolean;
  published_at?: string;
}

export async function getDetailExtras(tmdbId: number, mediaType: MediaType) {
  const data = await tmdbFetch<{
    videos?: { results: RawVideo[] };
    recommendations?: { results: RawSearchItem[] };
  }>(`/${mediaType}/${tmdbId}`, {
    append_to_response: mediaType === "movie" ? "videos,recommendations" : "videos",
  }, 86_400);
  const trailer = data.videos?.results.filter(video =>
    video.site === "YouTube" && video.type === "Trailer" && /^[\w-]{11}$/.test(video.key))
    .sort((a, b) => Number(!!b.official) - Number(!!a.official) || (b.published_at ?? "").localeCompare(a.published_at ?? ""))[0];
  return {
    trailerId: trailer?.key ?? null,
    similar: mediaType === "movie" ? (data.recommendations?.results ?? [])
      .filter(item => !item.media_type || item.media_type === "movie")
      .map(item => ({ ...normalizeItem(item, "movie"), mediaType: "MOVIE" as const })) : [],
  };
}

/**
 * Search results are persisted in Postgres rather than kept in memory — TMDB's catalog for a
 * given query barely changes month to month, so there's no need to keep re-asking. A cache entry
 * is treated as stale (and re-fetched) only after 30 days.
 */
const SEARCH_CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

async function readSearchCache(key: string): Promise<TmdbListItem[] | null> {
  const entry = await prisma.searchCache.findUnique({ where: { query: key } });
  if (!entry) return null;
  if (Date.now() - entry.fetchedAt.getTime() > SEARCH_CACHE_MAX_AGE_MS) return null;
  // Earlier cached DTOs predate genre/runtime fields; refresh them once instead of silently losing taste signals for 30 days.
  if (!Array.isArray(entry.results) || !entry.results.every(m => m && typeof m === "object" && "genres" in m && Array.isArray(m.genres) && "runtime" in m)) return null;
  return entry.results as unknown as TmdbListItem[];
}

async function writeSearchCache(key: string, results: TmdbListItem[]): Promise<void> {
  await prisma.searchCache.upsert({
    where: { query: key },
    create: { query: key, results: results as unknown as object },
    update: { results: results as unknown as object, fetchedAt: new Date() },
  });
}

/**
 * TMDB's multi-search endpoint doesn't support a year filter, so a year-scoped search calls the
 * dedicated movie/tv search endpoints (which do) in parallel and merges the results, sorted by
 * popularity since there's no single relevance ordering across two separate result sets.
 */
export async function searchTitles(query: string, options: { year?: number; cache?: boolean } = {}): Promise<TmdbListItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const cacheKey = options.year ? `${trimmed.toLowerCase()}|y:${options.year}` : trimmed.toLowerCase();
  const cached = options.cache === false ? null : await readSearchCache(cacheKey);
  if (cached) return cached;

  let results: TmdbListItem[];
  if (options.year) {
    const [movies, tv] = await Promise.all([
      tmdbFetch<{ results: RawSearchItem[] }>("/search/movie", {
        query: trimmed,
        include_adult: "false",
        // primary_release_year (not year) — `year` matches any release date incl. re-releases,
        // which surfaced e.g. a 1984 result under a 2021 filter.
        primary_release_year: String(options.year),
      }),
      tmdbFetch<{ results: RawSearchItem[] }>("/search/tv", {
        query: trimmed,
        include_adult: "false",
        first_air_date_year: String(options.year),
      }),
    ]);
    results = [
      ...movies.results.map((r) => normalizeItem(r, "movie")),
      ...tv.results.map((r) => normalizeItem(r, "tv")),
    ].sort((a, b) => b.popularity - a.popularity);
  } else {
    const data = await tmdbFetch<{ results: RawSearchItem[] }>("/search/multi", {
      query: trimmed,
      include_adult: "false",
    });
    results = data.results.map(normalizeMulti).filter((item): item is TmdbListItem => item !== null);
  }

  if (options.cache !== false) await writeSearchCache(cacheKey, results);
  return results;
}

interface RawWatchProviderRegion {
  link: string;
}

/** Preferred watch-provider regions, in priority order: India first (primary audience), then US/UK as fallback. */
const WATCH_REGION_PRIORITY = ["IN", "US", "GB"];

async function getWatchLink(tmdbId: number, mediaType: MediaType): Promise<string | null> {
  try {
    const data = await tmdbFetch<{ results: Record<string, RawWatchProviderRegion> }>(
      `/${mediaType}/${tmdbId}/watch/providers`
    );
    for (const region of WATCH_REGION_PRIORITY) {
      const link = data.results?.[region]?.link;
      if (link) return link;
    }
    return Object.values(data.results ?? {})[0]?.link ?? null;
  } catch {
    return null;
  }
}

interface RawDetails extends RawSearchItem {
  genres?: { id: number; name: string }[];
  tagline?: string;
  imdb_id?: string | null;
  external_ids?: { imdb_id?: string | null } | null;
  status?: string;
  original_title?: string;
  original_name?: string;
  production_companies?: { name: string }[];
  production_countries?: { name: string }[];
  spoken_languages?: { english_name?: string; name?: string }[];
  budget?: number;
  revenue?: number;
  /** TMDB stopped populating episode_run_time for most TV shows; this is the fallback source for per-episode runtime. */
  last_episode_to_air?: { runtime?: number | null } | null;
  homepage?: string;
  number_of_seasons?: number;
  seasons?: { season_number: number; episode_count: number }[];
  created_by?: { id: number; name: string; profile_path: string | null }[];
}

export async function getListItemDetails(tmdbId: number, mediaType: MediaType): Promise<TmdbListItem> {
  const raw = await tmdbFetch<RawDetails>(`/${mediaType}/${tmdbId}`);
  return {
    ...normalizeItem(raw, mediaType),
    genres: raw.genres?.map(({ name }) => name) ?? [],
    runtime: raw.runtime ?? raw.episode_run_time?.[0] ?? raw.last_episode_to_air?.runtime ?? null,
  };
}

/** Builds a 1-indexed (index 0 = season 1) episode-count array from TMDB's seasons list, dropping season 0 (specials). */
function extractSeasonEpisodeCounts(seasons: RawDetails["seasons"]): number[] {
  const numbered = (seasons ?? []).filter((s) => s.season_number >= 1);
  if (numbered.length === 0) return [];
  const maxSeason = Math.max(...numbered.map((s) => s.season_number));
  const counts = new Array(maxSeason).fill(0);
  for (const s of numbered) counts[s.season_number - 1] = s.episode_count;
  return counts;
}

export async function getDetails(tmdbId: number, mediaType: MediaType, { watchLink = true } = {}): Promise<TmdbDetails> {
  const params: Record<string, string> = mediaType === "tv" ? { append_to_response: "external_ids" } : {};
  const [raw, watchUrl] = await Promise.all([
    tmdbFetch<RawDetails>(`/${mediaType}/${tmdbId}`, params, TITLE_METADATA_REVALIDATE),
    watchLink ? getWatchLink(tmdbId, mediaType) : null,
  ]);
  const title = raw.title ?? raw.name ?? "Untitled";
  const dateStr = raw.release_date || raw.first_air_date || null;
  const releaseYear = dateStr ? Number(dateStr.slice(0, 4)) || null : null;
  const runtime = raw.runtime ?? raw.episode_run_time?.[0] ?? raw.last_episode_to_air?.runtime ?? null;
  return {
    tmdbId: raw.id,
    mediaType,
    title,
    releaseYear,
    releaseDate: dateStr,
    posterUrl: posterUrl(raw.poster_path),
    backdropUrl: backdropUrl(raw.backdrop_path),
    overview: raw.overview ?? "",
    voteAverage: raw.vote_average ?? 0,
    voteCount: raw.vote_count ?? 0,
    tagline: raw.tagline?.trim() || null,
    imdbId: raw.imdb_id ?? raw.external_ids?.imdb_id ?? null,
    status: raw.status || null,
    originalTitle: raw.original_title || raw.original_name || null,
    studios: (raw.production_companies ?? []).map(({ name }) => name).filter(Boolean),
    countries: (raw.production_countries ?? []).map(({ name }) => name).filter(Boolean),
    languages: (raw.spoken_languages ?? []).map(({ english_name, name }) => english_name || name || "").filter(Boolean),
    budget: raw.budget && raw.budget > 0 ? raw.budget : null,
    revenue: raw.revenue && raw.revenue > 0 ? raw.revenue : null,
    popularity: raw.popularity ?? 0,
    genres: raw.genres?.map((g) => g.name) ?? [],
    runtime,
    originalLanguage: raw.original_language || null,
    watchUrl: watchUrl ?? raw.homepage ?? null,
    numberOfSeasons: mediaType === "tv" ? raw.number_of_seasons ?? null : null,
    seasonEpisodeCounts: mediaType === "tv" ? extractSeasonEpisodeCounts(raw.seasons) : [],
    creators:
      mediaType === "tv"
        ? (raw.created_by ?? []).map((c) => ({
            id: c.id,
            name: c.name,
            role: "Creator" as const,
            profilePath: c.profile_path,
          }))
        : [],
  };
}

interface RawCredits {
  cast?: { id: number; name: string; character?: string; profile_path: string | null; order?: number }[];
  crew?: { id: number; name: string; job?: string; profile_path: string | null }[];
}

const crewRoles = {
  Director: ["Director"],
  "Writer / Screenplay": ["Writer", "Screenplay", "Teleplay"],
  Producer: ["Producer"],
  "Director of Photography": ["Director of Photography"],
  "Original Music Composer": ["Original Music Composer"],
  Editor: ["Editor"],
};

interface TmdbCredits {
  cast: CastMember[];
  directors: DirectorCredit[];
  fullCast: CastMember[];
  crew: { role: string; people: { id: number; name: string }[] }[];
}

/**
 * Cast & crew are genuinely static once a title is released — callers fetch this once (at add
 * time, or a one-time cron backfill) and persist the result; there's no ongoing-refresh case.
 */
export async function getCredits(tmdbId: number, mediaType: MediaType, maxDirectors = 2) {
  const { cast, directors } = await getTitleCredits(tmdbId, mediaType, maxDirectors);
  return { cast, directors };
}

export async function getTitleCredits(
  tmdbId: number,
  mediaType: MediaType,
  maxDirectors = 2
): Promise<TmdbCredits> {
  try {
    const data = await tmdbFetch<RawCredits>(`/${mediaType}/${tmdbId}/credits`, {}, TITLE_METADATA_REVALIDATE);
    const fullCast = (data.cast ?? [])
      .slice()
      .sort((a, b) => (a.order ?? 999) - (b.order ?? 999))
      .slice(0, 24)
      .map((c) => ({ id: c.id, name: c.name, character: c.character ?? "", profilePath: c.profile_path }));
    const directors =
      mediaType === "movie"
        ? (data.crew ?? [])
            .filter((c) => c.job === "Director")
            .slice(0, maxDirectors)
            .map((c) => ({ id: c.id, name: c.name, role: "Director" as const, profilePath: c.profile_path }))
        : [];
    const crew = Object.entries(crewRoles).flatMap(([role, jobs]) => {
      const people = new Map<number, { id: number; name: string }>();
      for (const { id, name, job } of data.crew ?? []) {
        if (job && jobs.includes(job)) people.set(id, { id, name });
      }
      return people.size ? [{ role, people: [...people.values()] }] : [];
    });
    return { cast: fullCast.slice(0, 5), directors, fullCast, crew };
  } catch {
    return { cast: [], directors: [], fullCast: [], crew: [] };
  }
}

type RawPersonCredit = RawSearchItem & { job?: string; character?: string; order?: number };

/** A person's movie credits without shorts, which the credits payload alone can't identify. */
export async function getPersonMovieCredits(personId: number, minVotes: number) {
  const [data, shorts] = await Promise.all([
    tmdbFetch<{ name: string; profile_path: string | null; movie_credits?: { cast?: RawPersonCredit[]; crew?: RawPersonCredit[] } }>(
      `/person/${personId}`, { append_to_response: "movie_credits" }),
    tmdbFetch<{ results: RawSearchItem[] }>("/discover/movie", {
      with_people: String(personId), "with_runtime.gte": "1", "with_runtime.lte": "39", sort_by: "vote_count.desc",
    }),
  ]);
  // Discover's runtime filter also returns some features, so confirm each one that could be listed.
  const shortIds = new Set((await Promise.all(shorts.results.filter((row) => (row.vote_count ?? 0) >= minVotes).map(async (row) => {
    const { runtime } = await tmdbFetch<{ runtime?: number | null }>(`/movie/${row.id}`);
    return runtime && runtime < 40 ? row.id : null;
  }))));
  const normalize = (rows: RawPersonCredit[] = []) => rows.filter((row) => !shortIds.has(row.id)).map((row) => (
    { ...normalizeItem(row, "movie"), voteCount: row.vote_count ?? 0, job: row.job, character: row.character, order: row.order }
  ));
  return {
    name: data.name,
    profilePath: data.profile_path,
    cast: normalize(data.movie_credits?.cast),
    crew: normalize(data.movie_credits?.crew),
  };
}

const TRENDING_CACHE_TTL_MS = 30 * 60 * 1000;
const trendingCacheStore = new Map<string, { data: TmdbListItem[]; expiresAt: number }>();

export async function getTrending(window: "day" | "week" = "week", pages = 1): Promise<TmdbListItem[]> {
  const cacheKey = `${window}:${pages}`;
  const cached = trendingCacheStore.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) return cached.data;

  const pageResults = await Promise.all(
    Array.from({ length: pages }, (_, i) =>
      tmdbFetch<{ results: RawSearchItem[] }>(`/trending/all/${window}`, { page: String(i + 1) })
    )
  );
  // Flatten pages and dedupe (later pages can repeat items as the ranking shifts).
  const seen = new Set<string>();
  const results: TmdbListItem[] = [];
  for (const data of pageResults) {
    for (const raw of data.results) {
      const item = normalizeMulti(raw);
      if (!item) continue;
      const key = `${item.tmdbId}:${item.mediaType}`;
      if (seen.has(key)) continue;
      seen.add(key);
      results.push(item);
    }
  }

  trendingCacheStore.set(cacheKey, { data: results, expiresAt: Date.now() + TRENDING_CACHE_TTL_MS });
  return results;
}

const DISCOVERY_LISTS: Record<string, string>[] = [
  ...Array.from({ length: 5 }, (_, index) => ({ page: String(index + 1) })),
  { with_genres: "27" },
  { with_genres: "16" },
  ...Array.from({ length: 3 }, (_, index) => ({ with_genres: "10749", page: String(index + 1) })),
  { with_genres: "878|9648|14" },
  { with_genres: "53|80|28" },
  { "with_runtime.lte": "119" },
  ...Array.from({ length: 2 }, (_, index) => ({
    page: String(index + 1), sort_by: "vote_count.desc",
    "vote_count.gte": "100", "vote_count.lte": "1500", "vote_average.gte": "7", "with_release_type": "3|4|5|6",
  })),
];

let discoveryCache: { until: number; items: Promise<TmdbListItem[]> } | undefined;

export function getDiscoveryCandidates() {
  if (discoveryCache && discoveryCache.until > Date.now()) return discoveryCache.items;
  const items = Promise.all(DISCOVERY_LISTS.map(async (filters) => {
    try {
      const { results } = await tmdbFetch<{ results: RawSearchItem[] }>("/discover/movie", {
        sort_by: "popularity.desc", include_adult: "false", ...filters,
      });
      return results.map((row) => ({
        ...normalizeItem(row, "movie"),
        livePopularity: true as const,
        shortRuntime: Boolean(filters["with_runtime.lte"]),
      }));
    } catch {
      return [];
    }
  })).then((lists) => {
    const deduped = new Map<number, TmdbListItem>();
    for (const item of lists.flat()) {
      const previous = deduped.get(item.tmdbId);
      if (!previous || item.shortRuntime) deduped.set(item.tmdbId, item);
    }
    if (deduped.size === 0) discoveryCache = undefined;
    return [...deduped.values()];
  });
  discoveryCache = { items, until: Date.now() + TRENDING_CACHE_TTL_MS };
  return items;
}

const weeklyDrops = new Map<string, { until: number; items: Promise<(Omit<TmdbListItem, "mediaType"> & { mediaType: "MOVIE" })[]> }>();

/** Digital releases in one country over the seven days ending on `day`, shared across callers for six hours. */
export function getWeeklyDrops(country: string, day: string) {
  const key = `${country}:${day}`;
  const cached = weeklyDrops.get(key);
  if (cached && cached.until > Date.now()) return cached.items;
  const from = new Date(Date.parse(`${day}T00:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10);
  const items = tmdbFetch<{ results: RawSearchItem[] }>("/discover/movie", {
    region: country, with_release_type: "4", "release_date.gte": from, "release_date.lte": day,
    sort_by: "popularity.desc", include_adult: "false",
  }).then(({ results }) => results.filter((row) => row.poster_path).slice(0, 10)
    .map((row) => ({ ...normalizeItem(row, "movie"), mediaType: "MOVIE" as const })));
  if (weeklyDrops.size >= 100) weeklyDrops.clear();
  weeklyDrops.set(key, { items, until: Date.now() + 6 * 60 * 60 * 1000 });
  items.catch(() => weeklyDrops.delete(key));
  return items;
}

/**
 * TMDB's own "because you watched X" recommendations for a title (collaborative-filtered from TMDB
 * user behavior). Results are all the same media type as the seed. Returns [] on any failure so a
 * single bad seed never sinks the whole recommendation pass.
 */
export async function getRecommendations(
  tmdbId: number,
  mediaType: MediaType,
  page = 1
): Promise<TmdbListItem[]> {
  try {
    const data = await tmdbFetch<{ results: RawSearchItem[] }>(
      `/${mediaType}/${tmdbId}/recommendations`,
      { page: String(page) }
    );
    return data.results.map((r) => normalizeItem(r, mediaType));
  } catch {
    return [];
  }
}
