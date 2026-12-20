import { movieKey, type DiscoveryMovie } from "./discovery-types";
import { WATCHLOG_SHARE_URL } from "./share-links";
import { STARTER_CATALOG } from "./starter-catalog";
import type { MediaType } from "./types";

export const MAX_LIST_NAME = 60;
export const MAX_LIST_DESCRIPTION = 160;
export const MAX_SHARED_LIST_MOVIES = 20;
export const MIN_SHARED_LIST_MOVIES = 1;
export const MAX_LIST_TOKEN_LENGTH = 2400;
export const MAX_FALLBACK_TITLE = 80;

export interface SharedListFilmRef {
  tmdbId: number;
  mediaType: MediaType;
  title?: string;
}

export interface SharedCustomListPayload {
  v: 1;
  name: string;
  description: string;
  films: SharedListFilmRef[];
}

export interface ResolvedSharedList {
  slug: string;
  name: string;
  description: string;
  movies: DiscoveryMovie[];
  token: string;
  shareUrl: string;
}

type WireFilm = [number, "M" | "T"] | [number, "M" | "T", string];
interface WirePayload {
  v: 1;
  n: string;
  b?: string;
  m: WireFilm[];
}

const STARTER_KEYS = new Set(STARTER_CATALOG.map(movieKey));
const ALLOWED_WIRE_KEYS = new Set(["v", "n", "b", "m"]);

export function cleanListText(value: string, maxLength: number): string {
  const cleaned = value
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(cleaned).slice(0, maxLength).join("");
}

export function listSlug(name: string): string {
  const cleaned = cleanListText(name, MAX_LIST_NAME)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return cleaned || "movie-list";
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromBase64Url(token: string): string {
  const padded = token.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (token.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export function encodeCustomListToken(input: {
  name: string;
  description?: string;
  movies: Pick<DiscoveryMovie, "tmdbId" | "mediaType" | "title">[];
}): string | null {
  const name = cleanListText(input.name, MAX_LIST_NAME);
  if (!name) return null;
  const description = cleanListText(input.description ?? "", MAX_LIST_DESCRIPTION);

  const unique: Pick<DiscoveryMovie, "tmdbId" | "mediaType" | "title">[] = [];
  const seen = new Set<string>();
  for (const movie of input.movies) {
    if (!Number.isSafeInteger(movie.tmdbId) || movie.tmdbId < 1 || movie.tmdbId > 9_999_999_999) continue;
    if (movie.mediaType !== "MOVIE" && movie.mediaType !== "TV") continue;
    const key = movieKey(movie);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(movie);
    if (unique.length >= MAX_SHARED_LIST_MOVIES) break;
  }
  if (unique.length < MIN_SHARED_LIST_MOVIES) return null;

  const buildToken = (films: Pick<DiscoveryMovie, "tmdbId" | "mediaType" | "title">[], titleLimit: number): string => {
    const wire: WirePayload = {
      v: 1,
      n: name,
      ...(description ? { b: description } : {}),
      m: films.map((movie): WireFilm => {
        const code = movie.mediaType === "TV" ? "T" : "M";
        if (STARTER_KEYS.has(movieKey(movie))) return [movie.tmdbId, code];
        const fallbackTitle = cleanListText(movie.title, titleLimit);
        return fallbackTitle ? [movie.tmdbId, code, fallbackTitle] : [movie.tmdbId, code];
      }),
    };
    return toBase64Url(JSON.stringify(wire));
  };

  for (const titleLimit of [MAX_FALLBACK_TITLE, 40, 24]) {
    const token = buildToken(unique, titleLimit);
    if (token.length <= MAX_LIST_TOKEN_LENGTH) return token;
  }

  // Last resort: progressively trim film count to guarantee a bounded URL payload.
  for (let count = unique.length - 1; count >= MIN_SHARED_LIST_MOVIES; count--) {
    const token = buildToken(unique.slice(0, count), 24);
    if (token.length <= MAX_LIST_TOKEN_LENGTH) return token;
  }

  return null;
}

export function decodeCustomListToken(token: string | null | undefined): SharedCustomListPayload | null {
  if (!token || typeof token !== "string") return null;
  if (token.length > MAX_LIST_TOKEN_LENGTH || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
  try {
    const decoded = fromBase64Url(token);
    const raw: unknown = JSON.parse(decoded);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;

    const record = raw as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      if (!ALLOWED_WIRE_KEYS.has(key)) return null;
    }

    if (record.v !== 1) return null;
    if (typeof record.n !== "string" || record.n.length > 120) return null;
    const name = cleanListText(record.n, MAX_LIST_NAME);
    if (!name) return null;

    let description = "";
    if (record.b !== undefined) {
      if (typeof record.b !== "string" || record.b.length > 320) return null;
      description = cleanListText(record.b, MAX_LIST_DESCRIPTION);
    }

    if (!Array.isArray(record.m) || record.m.length < MIN_SHARED_LIST_MOVIES || record.m.length > MAX_SHARED_LIST_MOVIES) {
      return null;
    }

    const films: SharedListFilmRef[] = [];
    const seen = new Set<string>();
    for (const row of record.m) {
      if (!Array.isArray(row) || (row.length !== 2 && row.length !== 3)) return null;
      const [tmdbId, code, maybeTitle] = row;
      if (!Number.isSafeInteger(tmdbId) || tmdbId < 1 || tmdbId > 9_999_999_999) return null;
      if (code !== "M" && code !== "T") return null;
      const mediaType: MediaType = code === "T" ? "TV" : "MOVIE";

      let title: string | undefined;
      if (row.length === 3) {
        if (typeof maybeTitle !== "string" || maybeTitle.length > 120) return null;
        const cleanedTitle = cleanListText(maybeTitle, MAX_FALLBACK_TITLE);
        if (!cleanedTitle) return null;
        title = cleanedTitle;
      }

      const key = `${tmdbId}:${mediaType}`;
      if (seen.has(key)) return null;
      seen.add(key);
      films.push(title ? { tmdbId, mediaType, title } : { tmdbId, mediaType });
    }

    return { v: 1, name, description, films };
  } catch {
    return null;
  }
}

export function resolveSharedListMovies(
  payload: SharedCustomListPayload,
  catalog: DiscoveryMovie[] = STARTER_CATALOG
): DiscoveryMovie[] {
  const byKey = new Map(catalog.map((movie) => [movieKey(movie), movie]));
  return payload.films.map((ref) => {
    const known = byKey.get(`${ref.tmdbId}:${ref.mediaType}`);
    if (known) return known;
    return {
      tmdbId: ref.tmdbId,
      mediaType: ref.mediaType,
      title: ref.title ?? (ref.mediaType === "TV" ? "Shared series" : "Shared film"),
      releaseYear: null,
      posterUrl: null,
      backdropUrl: null,
      overview: "",
      genres: [],
      runtime: null,
      voteAverage: 0,
    };
  });
}

export function customListSharePath(input: {
  name: string;
  description?: string;
  movies: Pick<DiscoveryMovie, "tmdbId" | "mediaType" | "title">[];
}): string | null {
  const token = encodeCustomListToken(input);
  if (!token) return null;
  return `/lists/s/${listSlug(input.name)}?d=${token}`;
}

export function customListShareUrl(
  input: {
    name: string;
    description?: string;
    movies: Pick<DiscoveryMovie, "tmdbId" | "mediaType" | "title">[];
  },
  base = WATCHLOG_SHARE_URL
): string | null {
  const path = customListSharePath(input);
  if (!path) return null;
  return new URL(path, base).toString();
}

export function customListSwipePath(token: string, slug: string): string {
  const params = new URLSearchParams({ list: token, slug });
  return `/swipe?${params.toString()}`;
}
