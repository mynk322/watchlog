import { createDailyDrop, dropStreak, getDailyDrop, isDailyPickEligible, type DailyDrop } from "./daily-drop";
import { isDiscoveryDay } from "./discovery-day";
import { movieKey, type DiscoveryMovie } from "./discovery-types";
import { parseDiscoveryMovie } from "./discovery-validation";
import { WATCHLOG_SHARE_URL } from "./share-links";

type MysteryMovie = DiscoveryMovie & { director?: string };
export type ClueCount = 1 | 2 | 3;
export type MysteryOutcome = "save" | "love";

export interface MysteryMatchEdition {
  day: string;
  movie: MysteryMovie;
  cluesUnlocked: ClueCount;
  revealed: boolean;
  cluesUsedToReveal: ClueCount | null;
  days: string[];
}

const KEY = "watchlog:mystery-match:v1";
const EVENT = "watchlog:mystery-match-changed";
const storageKey = (scope?: string) => scope ? `${KEY}:account:${scope}` : KEY;
const cache = new Map<string, { raw: string | null; value: MysteryMatchEdition | null }>();
const unsaved = new Map<string, MysteryMatchEdition>();
const isClueCount = (value: unknown): value is ClueCount => value === 1 || value === 2 || value === 3;

function parseEdition(raw: string | null): MysteryMatchEdition | null {
  try {
    const data = raw ? JSON.parse(raw) : null;
    if (!data || !isDiscoveryDay(data.day) || !isClueCount(data.cluesUnlocked) ||
      typeof data.revealed !== "boolean" || !Array.isArray(data.days)) return null;
    const movie = parseDiscoveryMovie(data.movie);
    if (!movie || !isDailyPickEligible(movie, data.day)) return null;
    const count = data.cluesUsedToReveal;
    if (data.revealed ? !isClueCount(count) || count !== data.cluesUnlocked : count !== null) return null;
    const director = typeof data.movie.director === "string" ? data.movie.director.trim().slice(0, 150) : "";
    const days = data.days.filter((day: unknown) => isDiscoveryDay(day) && day < data.day);
    return {
      day: data.day, movie: director ? { ...movie, director } : movie,
      cluesUnlocked: data.cluesUnlocked, revealed: data.revealed, cluesUsedToReveal: count,
      days: [...new Set<string>(data.revealed ? [...days, data.day] : days)].sort(),
    };
  } catch { return null; }
}

export function getMysteryMatch(scope?: string): MysteryMatchEdition | null {
  const key = storageKey(scope);
  const fallback = unsaved.get(key);
  try {
    const raw = localStorage.getItem(key);
    let stored = cache.get(key);
    if (!stored || stored.raw !== raw) {
      stored = { raw, value: parseEdition(raw) };
      cache.set(key, stored);
    }
    if (!fallback || (stored.value && stored.value.day > fallback.day)) return stored.value;
  } catch { /* Browser storage can be disabled. */ }
  return fallback ?? null;
}

export const getMysteryMatchServer = () => null;

export function subscribeMysteryMatch(callback: () => void, scope?: string) {
  const storage = (event: StorageEvent) => { if (event.key === storageKey(scope) || event.key === null) callback(); };
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", storage);
  return () => { window.removeEventListener(EVENT, callback); window.removeEventListener("storage", storage); };
}

function remember(edition: MysteryMatchEdition, scope?: string) {
  const key = storageKey(scope);
  try {
    const raw = JSON.stringify(edition);
    localStorage.setItem(key, raw);
    cache.set(key, { raw, value: edition });
    unsaved.delete(key);
  } catch { unsaved.set(key, edition); }
  window.dispatchEvent(new Event(EVENT));
  return edition;
}

export function createMysteryMatch(previous: MysteryMatchEdition | null, day: string, ranked: MysteryMovie[], drop?: DailyDrop | null) {
  if (previous && previous.day >= day) return previous;
  const excluded = new Set(drop?.day === day ? drop.picks.map(movieKey) : []);
  const eligible = ranked.filter(movie => isDailyPickEligible(movie, day));
  const movie = eligible.find(candidate => !excluded.has(movieKey(candidate))) ?? eligible[0];
  if (!movie) return null;
  return { day, movie, cluesUnlocked: 1, revealed: false, cluesUsedToReveal: null, days: previous?.days ?? [] } satisfies MysteryMatchEdition;
}

export function ensureMysteryMatch(day: string, ranked: MysteryMovie[], scope?: string, catalog: DiscoveryMovie[] = ranked) {
  const previous = getMysteryMatch(scope);
  if (previous && previous.day >= day) return previous;
  const drop = getDailyDrop(scope);
  const next = createMysteryMatch(previous, day, ranked, drop?.day === day ? drop : createDailyDrop(drop, day, ranked, catalog));
  return next ? remember(next, scope) : null;
}

export function playMysteryMatch(day: string, move: "clue" | "reveal", scope?: string) {
  const edition = getMysteryMatch(scope);
  if (!edition || edition.day !== day || edition.revealed) return;
  if (move === "reveal") {
    remember({ ...edition, revealed: true, cluesUsedToReveal: edition.cluesUnlocked, days: [...edition.days, day] }, scope);
  } else if (edition.cluesUnlocked < 3) {
    remember({ ...edition, cluesUnlocked: edition.cluesUnlocked === 1 ? 2 : 3 }, scope);
  }
}

export const mysteryMatchStreak = (edition: MysteryMatchEdition | null, day: string) => dropStreak(edition?.days ?? [], day);

const VIBES: Record<string, string> = {
  Action: "High energy", Adventure: "An escape from the everyday", Animation: "Imaginative and expressive",
  Comedy: "Something to laugh about", Crime: "Shady dealings", Drama: "Emotionally charged",
  Fantasy: "A touch of the extraordinary", Horror: "An unsettling watch", Mystery: "A puzzle to unravel",
  Romance: "Matters of the heart", "Science Fiction": "Speculative and curious", Thriller: "Tension builds",
};

export function buildMysteryClues(movie: MysteryMovie) {
  const title = movie.title.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const mentionsTitle = new RegExp(`(?:^|[^\\p{L}\\p{N}])${title}(?=$|[^\\p{L}\\p{N}])`, "iu");
  const safe = (value: string) => !title || !mentionsTitle.test(value);
  const safeText = (...values: string[]) => values.find(safe) ?? "";
  const tags = [...new Set(movie.genres)].filter(safe).slice(0, 4);
  const mood = movie.genres.map(genre => VIBES[genre]).find(vibe => typeof vibe === "string" && safe(vibe));
  const year = movie.releaseYear ?? (isDiscoveryDay(movie.releaseDate) ? Number(movie.releaseDate.slice(0, 4)) : null);
  const rating = movie.dailyVoteAverage ?? movie.voteAverage;
  const acclaim = rating >= 8 ? "Critically acclaimed" : (movie.voteCount ?? 0) >= 2000 ? "Audience favourite" : "Under-the-radar pick";
  const director = movie.director?.trim();
  return {
    vibe: { tags, mood: mood ?? safeText("Mood under wraps", "Vibe unknown") },
    era: {
      decade: safeText(year ? `${Math.floor(year / 10) * 10}s` : "Decade unknown", "Release era withheld"),
      runtime: safeText(movie.runtime ? `${movie.runtime} min` : "Feature length", "Running time withheld"),
    },
    acclaim: {
      rating: safeText(`★ ${rating.toFixed(1)} / 10`, "Rating withheld"),
      hint: director ? safeText(`Directed by ${director}`, acclaim) : safeText(acclaim),
    },
  };
}

export function mysteryMatchShareUrl(day: string, cluesUsed: ClueCount, base = WATCHLOG_SHARE_URL) {
  const url = new URL("/", base);
  url.searchParams.set("mystery", day);
  url.searchParams.set("clues", String(cluesUsed));
  url.hash = "mystery-match";
  return url.toString();
}

export function parseMysteryChallenge(params: Pick<URLSearchParams, "get">) {
  const day = params.get("mystery");
  const clues = params.get("clues");
  if (!isDiscoveryDay(day) || (clues !== null && !/^[123]$/.test(clues))) return null;
  return { day, cluesUsed: clues === null ? null : Number(clues) as ClueCount };
}

export const mysteryClueGrid = (cluesUsed: ClueCount) =>
  Array.from({ length: 3 }, (_, index) => index < cluesUsed ? "🟩" : "⬜").join(" ");

export const mysteryOutcomeLabel = (outcome?: MysteryOutcome) =>
  outcome === "save" ? "Saved to watchlist" : outcome === "love" ? "Loved" : "Unmasked";

export function buildMysteryShareText({ day, cluesUsed, outcome, shareUrl }: {
  day: string; cluesUsed: ClueCount; outcome?: MysteryOutcome; shareUrl: string;
}) {
  return [`Watchlog Mystery Match · ${day}`, mysteryClueGrid(cluesUsed), `Revealed in ${cluesUsed}/3 clues · ${mysteryOutcomeLabel(outcome)}`, shareUrl].join("\n");
}
