import { movieKey, type DiscoveryMovie } from "./discovery-types";
import { isRecommendationEligible } from "./pick-eligibility";
import { WATCHLOG_SHARE_URL } from "./share-links";
import { STARTER_CATALOG } from "./starter-catalog";
import type { MediaType } from "./types";

export type DoubleFeatureConnectionType = "director" | "theme" | "tone";

export interface DoubleFeaturePairing {
  first: DiscoveryMovie;
  second: DiscoveryMovie;
  connectionType: DoubleFeatureConnectionType;
  connectionLabel: string;
  connectionReason: string;
  totalRuntimeMinutes: number | null;
  runtimeLabel: string;
  sharedGenres: string[];
  director: string | null;
  themes: string[];
}

export interface ParsedDoubleFeatureParams {
  firstKey: string;
  secondKey: string;
  firstId: number;
  firstMediaType: MediaType;
  secondId: number;
  secondMediaType: MediaType;
  firstFallbackTitle: string;
  secondFallbackTitle: string;
}

const STARTER_KEYS = new Set(STARTER_CATALOG.map(movieKey));
const FILM_KEY_RE = /^([1-9]\d{0,9}):(MOVIE|TV)$/;
const MAX_FALLBACK_TITLE = 80;

/** Verified public director credits for iconic catalog films to power auteur pairings offline. */
const DIRECTOR_BY_TMDB_ID: Record<number, string> = {
  157336: "Christopher Nolan",
  27205: "Christopher Nolan",
  1124: "Christopher Nolan",
  155: "Christopher Nolan",
  872585: "Christopher Nolan",
  77: "Christopher Nolan",
  374720: "Christopher Nolan",
  329865: "Denis Villeneuve",
  438631: "Denis Villeneuve",
  335984: "Denis Villeneuve",
  693134: "Denis Villeneuve",
  146233: "Denis Villeneuve",
  273481: "Denis Villeneuve",
  244786: "Damien Chazelle",
  313369: "Damien Chazelle",
  496243: "Bong Joon-ho",
  11423: "Bong Joon-ho",
  110415: "Bong Joon-ho",
  120467: "Wes Anderson",
  83666: "Wes Anderson",
  10315: "Wes Anderson",
  129: "Hayao Miyazaki",
  4935: "Hayao Miyazaki",
  128: "Hayao Miyazaki",
  8392: "Hayao Miyazaki",
  680: "Quentin Tarantino",
  16869: "Quentin Tarantino",
  68718: "Quentin Tarantino",
  500: "Quentin Tarantino",
  210577: "David Fincher",
  807: "David Fincher",
  550: "David Fincher",
  37799: "David Fincher",
  1949: "David Fincher",
  769: "Martin Scorsese",
  1422: "Martin Scorsese",
  106646: "Martin Scorsese",
  11324: "Martin Scorsese",
  78: "Ridley Scott",
  348: "Ridley Scott",
  98: "Ridley Scott",
  286217: "Ridley Scott",
  76341: "George Miller",
  503919: "Robert Eggers",
  508442: "Pete Docter",
  14160: "Pete Docter",
  150540: "Pete Docter",
  10681: "Andrew Stanton",
  12: "Andrew Stanton",
  278: "Frank Darabont",
  497: "Frank Darabont",
  13: "Robert Zemeckis",
  105: "Robert Zemeckis",
  20453: "Rajkumar Hirani",
  360814: "Nitesh Tiwari",
  194662: "Alejandro G. Iñárritu",
  545611: "Daniels",
  389: "Sidney Lumet",
};

interface ThemeSpec {
  id: string;
  label: string;
  pattern: RegExp;
}

const THEME_SPECS: ThemeSpec[] = [
  { id: "time-memory", label: "time & memory", pattern: /\b(time|memory|memories|dream|dreams|past|future|decade|decades|multiverse|1955|dimension|dimensions|parallel)\b/i },
  { id: "obsession-craft", label: "ambition & obsession", pattern: /\b(obsession|ambition|ruthless|perfection|jazz|illusion|artist|stage|broadway|drummer|pianist|magician|rival|rivals|ego|music|musician)\b/i },
  { id: "survival-odyssey", label: "survival & odyssey", pattern: /\b(survive|survival|wasteland|desert|planet|island|storm|galaxy|space|stars|frontier|abandoned|explorer|explorers|earth)\b/i },
  { id: "deception-class", label: "secrets & deception", pattern: /\b(secret|secrets|conspiracy|wealthy|suspect|murder|crime|heist|stolen|hitmen|disappears|unravel|jury|juror|imprisoned|prison|gangster|caper)\b/i },
  { id: "identity-humanity", label: "identity & humanity", pattern: /\b(human|humanity|synthetic|soul|spirit|spirits|purpose|meaning|robot|alien|language|sanity|real|life)\b/i },
  { id: "heart-family", label: "heart & found family", pattern: /\b(family|father|mother|daughter|daughters|parents|friendship|childhood|love|home|hope|heart|allies)\b/i },
  { id: "rebellion-destiny", label: "destiny & rebellion", pattern: /\b(destiny|rebel|king|throne|war|empire|hero|heroes|fight|challenge|tradition|quest|battle|revenge)\b/i },
];

const TONAL_COMPLEMENTS: Record<string, string[]> = {
  "Science Fiction": ["Mystery", "Thriller", "Drama", "Adventure"],
  Thriller: ["Crime", "Mystery", "Drama", "Comedy"],
  Drama: ["Music", "Romance", "Mystery", "Crime", "Comedy"],
  Comedy: ["Adventure", "Drama", "Romance", "Thriller"],
  Animation: ["Fantasy", "Adventure", "Family", "Science Fiction", "Music"],
  Action: ["Adventure", "Science Fiction", "Thriller", "Crime"],
  Crime: ["Thriller", "Drama", "Mystery"],
  Mystery: ["Thriller", "Science Fiction", "Drama", "Crime"],
  Romance: ["Music", "Drama", "Comedy"],
  Music: ["Drama", "Romance", "Animation"],
  Fantasy: ["Adventure", "Animation", "Drama", "Thriller"],
  Horror: ["Thriller", "Mystery", "Fantasy"],
  Adventure: ["Science Fiction", "Fantasy", "Comedy", "Action"],
  Family: ["Animation", "Drama", "Adventure", "Comedy"],
};

function cleanText(value: string, maxLength: number): string {
  const normalized = value
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(normalized).slice(0, maxLength).join("");
}

export function formatDuration(minutes: number): string {
  const rounded = Math.max(1, Math.round(minutes));
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (!hours) return `${mins}m`;
  return mins ? `${hours}h ${mins}m` : `${hours}h`;
}

export function formatDoubleFeatureRuntime(first: Pick<DiscoveryMovie, "runtime">, second: Pick<DiscoveryMovie, "runtime">): {
  totalRuntimeMinutes: number | null;
  runtimeLabel: string;
} {
  const r1 = first.runtime && first.runtime > 0 ? first.runtime : null;
  const r2 = second.runtime && second.runtime > 0 ? second.runtime : null;
  if (r1 && r2) {
    const total = r1 + r2;
    return { totalRuntimeMinutes: total, runtimeLabel: `${formatDuration(total)} total` };
  }
  if (r1) return { totalRuntimeMinutes: null, runtimeLabel: `${formatDuration(r1)} + companion` };
  if (r2) return { totalRuntimeMinutes: null, runtimeLabel: `Feature + ${formatDuration(r2)}` };
  return { totalRuntimeMinutes: null, runtimeLabel: "Double feature" };
}

export function filmDirector(movie: Pick<DiscoveryMovie, "tmdbId" | "mediaType">): string | null {
  if (movie.mediaType !== "MOVIE") return null;
  return DIRECTOR_BY_TMDB_ID[movie.tmdbId] ?? null;
}

export function extractFilmThemes(movie: Pick<DiscoveryMovie, "title" | "overview" | "genres">): ThemeSpec[] {
  const text = `${movie.title} ${movie.overview} ${movie.genres.join(" ")}`;
  return THEME_SPECS.filter(spec => spec.pattern.test(text));
}

function buildConnection(first: DiscoveryMovie, second: DiscoveryMovie): {
  connectionType: DoubleFeatureConnectionType;
  connectionLabel: string;
  connectionReason: string;
  sharedGenres: string[];
  director: string | null;
  themes: string[];
} {
  const d1 = filmDirector(first);
  const d2 = filmDirector(second);
  const director = d1 && d2 && d1 === d2 ? d1 : null;

  const firstGenres = new Set(first.genres);
  const sharedGenres = second.genres.filter(g => firstGenres.has(g));
  const contrastingGenre = second.genres.find(g => !firstGenres.has(g)) ?? first.genres.find(g => !second.genres.includes(g));

  const firstThemes = extractFilmThemes(first);
  const secondThemeIds = new Set(extractFilmThemes(second).map(t => t.id));
  const sharedThemeSpecs = firstThemes.filter(t => secondThemeIds.has(t.id));
  const themes = sharedThemeSpecs.map(t => t.label);

  if (director) {
    const motif = themes[0] ? ` around ${themes[0]}` : sharedGenres[0] ? ` in ${sharedGenres[0].toLowerCase()}` : "";
    return {
      connectionType: "director",
      connectionLabel: `Same director · ${director}`,
      connectionReason: `A ${director} double bill${motif} — ${first.title} sets the mood, and ${second.title} deepens the signature craft.`,
      sharedGenres,
      director,
      themes,
    };
  }

  if (themes.length > 0) {
    const primaryTheme = themes[0];
    const genreBridge = sharedGenres.length > 0
      ? `shared ${sharedGenres[0].toLowerCase()} DNA`
      : contrastingGenre
        ? `a fresh ${contrastingGenre.toLowerCase()} angle`
        : "complementary storytelling";
    return {
      connectionType: "theme",
      connectionLabel: `Shared theme · ${primaryTheme}`,
      connectionReason: `Both explore ${primaryTheme} with ${genreBridge}, giving your night a cohesive arc without repeating itself.`,
      sharedGenres,
      director: null,
      themes,
    };
  }

  if (sharedGenres.length > 0 && contrastingGenre) {
    return {
      connectionType: "tone",
      connectionLabel: `${sharedGenres[0]} + ${contrastingGenre}`,
      connectionReason: `Anchored in ${sharedGenres[0].toLowerCase()}, then shifts into ${contrastingGenre.toLowerCase()} so the second feature feels fresh.`,
      sharedGenres,
      director: null,
      themes,
    };
  }

  if (sharedGenres.length > 0) {
    return {
      connectionType: "tone",
      connectionLabel: `${sharedGenres.slice(0, 2).join(" & ")} double bill`,
      connectionReason: `Two high-craft ${sharedGenres[0].toLowerCase()} picks that keep the same late-night energy from opening credits to finale.`,
      sharedGenres,
      director: null,
      themes,
    };
  }

  return {
    connectionType: "tone",
    connectionLabel: "Tonal contrast",
    connectionReason: `Pairs ${first.title} with ${second.title} for a balanced two-part movie night with distinct pacing and mood.`,
    sharedGenres,
    director: null,
    themes,
  };
}

export function describeDoubleFeature(first: DiscoveryMovie, second: DiscoveryMovie): DoubleFeaturePairing {
  const connection = buildConnection(first, second);
  const { totalRuntimeMinutes, runtimeLabel } = formatDoubleFeatureRuntime(first, second);
  return {
    first,
    second,
    ...connection,
    totalRuntimeMinutes,
    runtimeLabel,
  };
}

function scoreCompanion(anchor: DiscoveryMovie, candidate: DiscoveryMovie): number {
  let score = 0;

  // Director affinity
  const d1 = filmDirector(anchor);
  const d2 = filmDirector(candidate);
  if (d1 && d2 && d1 === d2) score += 42;

  // Thematic motif overlap
  const anchorThemes = new Set(extractFilmThemes(anchor).map(t => t.id));
  const candidateThemes = extractFilmThemes(candidate);
  let sharedThemes = 0;
  for (const theme of candidateThemes) {
    if (anchorThemes.has(theme.id)) sharedThemes++;
  }
  score += Math.min(36, sharedThemes * 16);

  // Genre overlap + complementary tonal contrast
  const anchorGenres = new Set(anchor.genres);
  let sharedGenres = 0;
  let complementaryHits = 0;
  for (const genre of candidate.genres) {
    if (anchorGenres.has(genre)) {
      sharedGenres++;
    } else {
      for (const anchorGenre of anchor.genres) {
        if (TONAL_COMPLEMENTS[anchorGenre]?.includes(genre)) {
          complementaryHits++;
          break;
        }
      }
    }
  }
  score += Math.min(28, sharedGenres * 14);
  if (sharedGenres > 0 && complementaryHits > 0) score += 10;
  else if (complementaryHits > 0) score += 6;

  // Avoid trivial identical-franchise sequels taking slot #1 when better tonal companions exist
  if (anchor.collectionId && candidate.collectionId && anchor.collectionId === candidate.collectionId) {
    score -= 12;
  }

  // Runtime sweet spot for a comfortable evening double bill (3h–4h35m)
  if (anchor.runtime && candidate.runtime) {
    const total = anchor.runtime + candidate.runtime;
    if (total >= 180 && total <= 275) score += 8;
    else if (total > 275 && total <= 315) score += 3;
    else if (total > 330) score -= 6;
  }

  // Era dialogue: same decade or classic + modern echo on a shared theme/director
  if (anchor.releaseYear && candidate.releaseYear) {
    const gap = Math.abs(anchor.releaseYear - candidate.releaseYear);
    if (gap <= 8) score += 4;
    else if (gap >= 18 && (sharedThemes > 0 || (d1 && d1 === d2))) score += 5;
  }

  // Quality floor bonus
  score += Math.max(0, Math.min(10, (candidate.voteAverage - 6) * 3.5));

  return score;
}

export function generateDoubleFeatures(
  anchor: DiscoveryMovie,
  catalog: DiscoveryMovie[] = STARTER_CATALOG,
  options?: { day?: string; limit?: number }
): DoubleFeaturePairing[] {
  const anchorKey = movieKey(anchor);
  const limit = Math.max(1, Math.min(10, options?.limit ?? 5));
  const pool = [...new Map([...catalog, ...STARTER_CATALOG].map(m => [movieKey(m), m])).values()];

  const eligible = pool.filter(candidate => {
    if (movieKey(candidate) === anchorKey) return false;
    if (options?.day) return isRecommendationEligible(candidate, options.day);
    return candidate.voteAverage >= 6.0 || candidate.voteAverage === 0;
  });

  const sameMedia = eligible.filter(c => c.mediaType === anchor.mediaType);
  const candidates = sameMedia.length >= limit ? sameMedia : eligible;

  return candidates
    .map(candidate => ({ candidate, score: scoreCompanion(anchor, candidate) }))
    .sort((a, b) => b.score - a.score || b.candidate.voteAverage - a.candidate.voteAverage || a.candidate.tmdbId - b.candidate.tmdbId)
    .slice(0, limit)
    .map(({ candidate }) => describeDoubleFeature(anchor, candidate));
}

export function doubleFeatureUrl(
  first: Pick<DiscoveryMovie, "tmdbId" | "mediaType" | "title">,
  second: Pick<DiscoveryMovie, "tmdbId" | "mediaType" | "title">,
  base = WATCHLOG_SHARE_URL
): string {
  const url = new URL("/double-feature", base);
  const firstKey = movieKey(first);
  const secondKey = movieKey(second);
  url.searchParams.set("a", firstKey);
  url.searchParams.set("b", secondKey);
  if (!STARTER_KEYS.has(firstKey) && first.title) {
    url.searchParams.set("at", cleanText(first.title, MAX_FALLBACK_TITLE));
  }
  if (!STARTER_KEYS.has(secondKey) && second.title) {
    url.searchParams.set("bt", cleanText(second.title, MAX_FALLBACK_TITLE));
  }
  return url.toString();
}

export function parseDoubleFeatureParams(params: Pick<URLSearchParams, "get">): ParsedDoubleFeatureParams | null {
  const rawA = params.get("a")?.trim() ?? "";
  const rawB = params.get("b")?.trim() ?? "";
  const matchA = FILM_KEY_RE.exec(rawA);
  const matchB = FILM_KEY_RE.exec(rawB);
  if (!matchA || !matchB) return null;
  if (rawA === rawB) return null;
  const firstId = Number(matchA[1]);
  const secondId = Number(matchB[1]);
  if (!Number.isSafeInteger(firstId) || !Number.isSafeInteger(secondId)) return null;
  return {
    firstKey: rawA,
    secondKey: rawB,
    firstId,
    firstMediaType: matchA[2] as MediaType,
    secondId,
    secondMediaType: matchB[2] as MediaType,
    firstFallbackTitle: cleanText(params.get("at") ?? "", MAX_FALLBACK_TITLE),
    secondFallbackTitle: cleanText(params.get("bt") ?? "", MAX_FALLBACK_TITLE),
  };
}

function fallbackMovie(tmdbId: number, mediaType: MediaType, title: string): DiscoveryMovie {
  return {
    tmdbId,
    mediaType,
    title: title || (mediaType === "TV" ? `Series #${tmdbId}` : `Film #${tmdbId}`),
    releaseYear: null,
    posterUrl: null,
    backdropUrl: null,
    overview: "",
    genres: [],
    runtime: null,
    voteAverage: 0,
  };
}

export function resolveDoubleFeaturePair(
  parsed: ParsedDoubleFeatureParams,
  catalog: DiscoveryMovie[] = STARTER_CATALOG
): DoubleFeaturePairing {
  const byKey = new Map(catalog.map(m => [movieKey(m), m]));
  const first = byKey.get(parsed.firstKey) ?? fallbackMovie(parsed.firstId, parsed.firstMediaType, parsed.firstFallbackTitle);
  const second = byKey.get(parsed.secondKey) ?? fallbackMovie(parsed.secondId, parsed.secondMediaType, parsed.secondFallbackTitle);
  return describeDoubleFeature(first, second);
}
