import "server-only";
import { movieKey, type DiscoveryMovie } from "./discovery-types";
import { STARTER_BY_KEY } from "./starter-catalog";

type Metadata = Pick<DiscoveryMovie, "directorIds" | "castIds" | "keywords" | "originalLanguage">;
type Person = { id: number; job?: string; order?: number };
type Keyword = { name: string };
interface RawMetadata {
  original_language?: string;
  created_by?: Person[];
  credits?: { crew?: Person[]; cast?: Person[] };
  keywords?: { keywords?: Keyword[]; results?: Keyword[] };
}

const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 2000;
const MAX_CONCURRENT = 4;
const MAX_FETCHES = 12;
const cache = new Map<string, { until: number; metadata: Metadata }>();
const inFlight = new Map<string, Promise<Metadata | null>>();
let blockedUntil = 0;
let nextStart = 0;

export function withStarterMetadata<T extends DiscoveryMovie>(movie: T): T {
  const starter = STARTER_BY_KEY.get(movieKey(movie));
  if (!starter) return movie;
  const { directorIds, castIds, keywords, originalLanguage } = starter;
  return { ...movie, directorIds, castIds, keywords, originalLanguage };
}

function personIds(people: Person[], limit: number) {
  return [...new Set(people.map(({ id }) => id).filter(id => Number.isSafeInteger(id) && id > 0))].slice(0, limit);
}

function normalize(raw: RawMetadata, tv: boolean): Metadata {
  return {
    directorIds: personIds(tv ? raw.created_by ?? [] : (raw.credits?.crew ?? []).filter(({ job }) => job === "Director"), 3),
    castIds: personIds([...(raw.credits?.cast ?? [])].sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity)), 8),
    keywords: [...new Set((raw.keywords?.[tv ? "results" : "keywords"] ?? []).map(({ name }) => name.trim().toLowerCase()).filter(Boolean))],
    originalLanguage: raw.original_language || null,
  };
}

async function fetchMetadata(movie: DiscoveryMovie, token: string, stop: () => void): Promise<Metadata | null> {
  const wait = Math.max(0, nextStart - Date.now());
  nextStart = Date.now() + wait + 100;
  if (wait) await new Promise(resolve => setTimeout(resolve, wait));
  if (Date.now() < blockedUntil) return null;

  const tv = movie.mediaType === "TV";
  const url = `https://api.themoviedb.org/3/${tv ? "tv" : "movie"}/${movie.tmdbId}?append_to_response=credits,keywords`;
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (res.status === 429) {
      const retryAfter = res.headers.get("retry-after") ?? "";
      const wait = /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - Date.now();
      blockedUntil = Math.max(blockedUntil, Date.now() + Math.max(wait || 0, 60_000));
      stop();
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return null;
    }
    return normalize(await res.json(), tv);
  } catch {
    blockedUntil = Math.max(blockedUntil, Date.now() + 5000);
    stop();
    return null;
  }
}

export async function enrichDiscoveryMetadata<T extends DiscoveryMovie>(items: T[], { maxFetches = MAX_FETCHES } = {}): Promise<T[]> {
  const token = process.env.TMDB_API_KEY;
  if (!token) return items;
  const budget = Math.min(MAX_FETCHES, Math.floor(maxFetches));
  const requested = new Map<string, Promise<Metadata | null>>();
  const result = items.slice();
  let cursor = 0;
  let started = 0;
  let stopped = false;
  const stop = () => { stopped = true; };

  async function worker(token: string) {
    while (cursor < items.length) {
      const index = cursor++;
      const movie = items[index];
      const key = movieKey(movie);
      if (STARTER_BY_KEY.has(key) || movie.directorIds !== undefined || movie.castIds !== undefined || movie.keywords !== undefined) continue;
      const cached = cache.get(key);
      if (cached && cached.until <= Date.now()) cache.delete(key);
      let pending = requested.get(key) ?? inFlight.get(key);
      if (!pending && cached && cached.until > Date.now()) pending = Promise.resolve(cached.metadata);
      if (!pending && !stopped && started < budget && inFlight.size < MAX_CONCURRENT && Date.now() >= blockedUntil) {
        started++;
        pending = fetchMetadata(movie, token, stop).then(metadata => {
          if (metadata) {
            if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
            cache.set(key, { until: Date.now() + TTL_MS, metadata });
          }
          return metadata;
        }).finally(() => { inFlight.delete(key); });
        inFlight.set(key, pending);
      }
      if (pending) {
        requested.set(key, pending);
        const metadata = await pending;
        if (metadata) result[index] = { ...movie, ...metadata, originalLanguage: metadata.originalLanguage ?? movie.originalLanguage ?? null };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENT, items.length) }, () => worker(token)));
  return result;
}
