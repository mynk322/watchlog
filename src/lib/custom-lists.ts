import { movieKey, type DiscoveryMovie } from "./discovery-types";
import { cleanListText, MAX_LIST_DESCRIPTION, MAX_LIST_NAME, MAX_SHARED_LIST_MOVIES } from "./custom-list-share";
import { STARTER_CATALOG } from "./starter-catalog";

export interface CustomList {
  id: string;
  name: string;
  description: string;
  movies: DiscoveryMovie[];
  createdAt: string;
  updatedAt: string;
}

export interface CustomListPreset {
  id: string;
  name: string;
  description: string;
  tmdbIds: number[];
}

export const MAX_LOCAL_LISTS = 30;

export const CUSTOM_LIST_PRESETS: CustomListPreset[] = [
  {
    id: "rainy-sunday-thrillers",
    name: "Rainy Sunday Thrillers",
    description: "Slow-burn tension and twists for a grey afternoon.",
    tmdbIds: [496243, 210577, 1124, 78, 680, 503919],
  },
  {
    id: "date-night",
    name: "Date Night",
    description: "Warm, witty, and easy to talk about after the credits roll.",
    tmdbIds: [313369, 120467, 545611, 129, 13, 105],
  },
  {
    id: "mind-bending-sci-fi",
    name: "Mind-Bending Sci-Fi",
    description: "Big ideas, bold worlds, and endings you’ll debate all week.",
    tmdbIds: [157336, 27205, 329865, 335984, 438631, 76341],
  },
  {
    id: "comfort-rewatches",
    name: "Comfort Rewatches",
    description: "Guaranteed good company whenever you can’t decide.",
    tmdbIds: [129, 10681, 508442, 105, 20453, 324857],
  },
];

export function presetMovies(preset: CustomListPreset, catalog: DiscoveryMovie[] = STARTER_CATALOG): DiscoveryMovie[] {
  const byId = new Map(catalog.filter((m) => m.mediaType === "MOVIE").map((m) => [m.tmdbId, m]));
  return preset.tmdbIds.map((id) => byId.get(id)).filter((m): m is DiscoveryMovie => Boolean(m));
}

const KEY = "watchlog:custom-lists:v1";
const EVENT = "watchlog:custom-lists-changed";
const EMPTY: CustomList[] = [];
const cache = new Map<string, { raw: string | null; lists: CustomList[] }>();
const storageKey = (scope?: string) => (scope ? `${KEY}:account:${scope}` : KEY);

function isValidMovie(value: unknown): value is DiscoveryMovie {
  if (!value || typeof value !== "object") return false;
  const m = value as Record<string, unknown>;
  return (
    Number.isSafeInteger(m.tmdbId) &&
    (m.tmdbId as number) > 0 &&
    (m.mediaType === "MOVIE" || m.mediaType === "TV") &&
    typeof m.title === "string" &&
    m.title.trim().length > 0 &&
    Array.isArray(m.genres) &&
    m.genres.every((g) => typeof g === "string") &&
    typeof m.voteAverage === "number" &&
    Number.isFinite(m.voteAverage)
  );
}

function isValidCustomList(value: unknown): value is CustomList {
  if (!value || typeof value !== "object") return false;
  const l = value as Record<string, unknown>;
  return (
    typeof l.id === "string" &&
    l.id.trim().length > 0 &&
    typeof l.name === "string" &&
    l.name.trim().length > 0 &&
    typeof l.description === "string" &&
    Array.isArray(l.movies) &&
    l.movies.every(isValidMovie) &&
    typeof l.createdAt === "string" &&
    typeof l.updatedAt === "string"
  );
}

export function getCustomListsSnapshot(scope?: string): CustomList[] {
  if (typeof window === "undefined") return EMPTY;
  try {
    const key = storageKey(scope);
    const raw = localStorage.getItem(key);
    const cached = cache.get(key);
    if (cached && raw === cached.raw) return cached.lists;
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    const lists = Array.isArray(parsed) ? parsed.filter(isValidCustomList).slice(0, MAX_LOCAL_LISTS) : EMPTY;
    cache.set(key, { raw, lists });
    return lists;
  } catch {
    return EMPTY;
  }
}

export const getCustomListsServerSnapshot = () => EMPTY;

export function subscribeCustomLists(callback: () => void, scope?: string) {
  const storage = (event: StorageEvent) => {
    if (event.key === storageKey(scope) || event.key === null) callback();
  };
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", storage);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", storage);
  };
}

function writeCustomLists(lists: CustomList[], scope?: string) {
  localStorage.setItem(storageKey(scope), JSON.stringify(lists.slice(0, MAX_LOCAL_LISTS)));
  window.dispatchEvent(new Event(EVENT));
}

function makeListId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().slice(0, 12);
  }
  return `list-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function upsertCustomList(
  input: { id?: string; name: string; description?: string; movies: DiscoveryMovie[] },
  scope?: string
): CustomList | null {
  const name = cleanListText(input.name, MAX_LIST_NAME);
  if (!name) return null;
  const description = cleanListText(input.description ?? "", MAX_LIST_DESCRIPTION);
  const movies = [...new Map(input.movies.map((m) => [movieKey(m), m])).values()].slice(0, MAX_SHARED_LIST_MOVIES);
  if (movies.length === 0) return null;

  const existing = getCustomListsSnapshot(scope);
  const now = new Date().toISOString();
  const prev = input.id ? existing.find((l) => l.id === input.id) : undefined;
  if (!prev && existing.length >= MAX_LOCAL_LISTS) return null;
  const next: CustomList = {
    id: prev?.id ?? makeListId(),
    name,
    description,
    movies,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
  };
  const updated = [next, ...existing.filter((l) => l.id !== next.id)];
  writeCustomLists(updated, scope);
  return next;
}

export function removeCustomList(id: string, scope?: string) {
  const existing = getCustomListsSnapshot(scope);
  writeCustomLists(existing.filter((l) => l.id !== id), scope);
}
