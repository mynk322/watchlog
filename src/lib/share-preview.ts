import type { Metadata } from "next";
import { decodeCustomListToken, listSlug, resolveSharedListMovies } from "./custom-list-share";
import { doubleFeatureUrl, parseDoubleFeatureParams, resolveDoubleFeaturePair } from "./double-feature";
import { movieKey } from "./discovery-types";
import { resultShareUrl, sharedResult } from "./roulette";
import { movieShareUrl, sharedFilm, WATCHLOG_SHARE_URL } from "./share-links";
import { STARTER_CATALOG } from "./starter-catalog";
import { bracketPath, readBracketLink } from "./watchlist-bracket";
import { decodeWrappedToken, wrappedArchetype, wrappedPeriodLabel, wrappedStats, wrappedUrl } from "./wrapped";

export const PREVIEW_SIZE = { width: 1200, height: 630 };

export interface SharePreview {
  kind: "home" | "taste" | "film" | "list" | "roulette" | "double-feature" | "wrapped" | "bracket";
  title: string;
  heading: string;
  description: string;
  detail: string;
  url: string;
  image: string;
  posterUrl: string | null;
  posterUrls?: (string | null)[];
  filmCount?: number;
  connectionLabel?: string;
  period?: string;
  genres?: string[];
  director?: string;
  films?: { title: string; posterUrl: string | null }[];
}

function previewText(value: string, limit = 90) {
  const text = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim();
  const characters = Array.from(text);
  return characters.length > limit ? `${characters.slice(0, limit - 1).join("")}…` : text;
}

function imageUrl(params: Record<string, string>) {
  const url = new URL("/share/preview", WATCHLOG_SHARE_URL);
  url.search = new URLSearchParams(params).toString();
  return url.toString();
}

export const TASTE_PREVIEW: SharePreview = {
  kind: "taste",
  title: "Check our movie compatibility · Watchlog",
  heading: "Your taste. Their taste. Movie night, sorted.",
  description: "Five quick swipes, a taste match, and three picks for both of you. No signup needed.",
  detail: "Five quick swipes. Three picks for movie night.",
  url: new URL("/taste/blend", WATCHLOG_SHARE_URL).toString(),
  image: imageUrl({ kind: "taste" }),
  posterUrl: null,
};

const HOME_PREVIEW: SharePreview = {
  kind: "home",
  title: "Find your next great watch · Watchlog",
  heading: "Less scrolling. More great films.",
  description: "Start with a few films you love. Find your next favourite, then share it with a friend. No signup needed.",
  detail: "Great recommendations start with your taste.",
  url: WATCHLOG_SHARE_URL,
  image: imageUrl({}),
  posterUrl: null,
};

const WRAPPED_PREVIEW: SharePreview = {
  kind: "wrapped",
  title: "Cinema Wrapped · Watchlog",
  heading: "Your films, wrapped.",
  description: "See your month or all-time in film: top genres, favourites and your cinema archetype. No signup needed.",
  detail: "Monthly and all-time stories from your own watches.",
  url: new URL("/wrapped", WATCHLOG_SHARE_URL).toString(),
  image: imageUrl({ kind: "wrapped" }),
  posterUrl: null,
};

/** The story travels entirely in the link; artwork only ever comes from the bundled catalog. */
export function wrappedPreview(token: string | null | undefined): SharePreview {
  const story = decodeWrappedToken(token);
  if (!story || !token) return WRAPPED_PREVIEW;
  const period = wrappedPeriodLabel(story.period);
  const heading = wrappedArchetype(story);
  const stats = wrappedStats(story);
  return {
    ...WRAPPED_PREVIEW,
    title: `${period} Cinema Wrapped · Watchlog`,
    heading,
    description: `A friend’s ${period} in film: ${stats}. ${heading}.${story.director ? ` Most-loved director: ${story.director.name}.` : ""} Make your own, no signup needed.`,
    detail: stats,
    url: wrappedUrl(token),
    image: imageUrl({ kind: "wrapped", story: token }),
    period,
    genres: story.genres.map(genre => genre.name),
    director: story.director ? previewText(story.director.name, 40) : undefined,
    films: story.films.map(film => ({ title: previewText(film.title, 40), posterUrl: film.posterUrl })),
  };
}

/** Only public link fields and the bundled public catalog. Never account data, DB or API keys. */
export function filmPreview(params: Pick<URLSearchParams, "get">): SharePreview {
  const shared = sharedFilm(params);
  if (!shared) return HOME_PREVIEW;
  const known = STARTER_CATALOG.find(movie => movieKey(movie) === shared.key);
  const name = previewText(known?.title || shared.query) || "Your next great watch";
  const title = `${name} · Watchlog`;
  const url = known ? movieShareUrl(known) : (() => {
    const link = new URL("/", WATCHLOG_SHARE_URL);
    link.searchParams.set("film", shared.key);
    if (shared.query) link.searchParams.set("q", previewText(shared.query));
    return link.toString();
  })();
  return {
    kind: "film",
    title,
    heading: name,
    description: `A friend shared ${name}. See if it’s your kind of story and find your next great watch.`,
    detail: known ? [known.releaseYear, ...known.genres.slice(0, 2)].filter(Boolean).join(" · ") : (shared.key.endsWith(":TV") ? "A series to talk about." : "A film to talk about."),
    url,
    image: imageUrl({ film: shared.key, ...(known ? {} : { q: name }) }),
    posterUrl: known?.posterUrl ?? null,
  };
}

const LIST_FALLBACK_PREVIEW: SharePreview = {
  kind: "list",
  title: "Curated movie lists · Watchlog",
  heading: "Themed movie lists, ready to swipe.",
  description: "Create and share themed movie lists with friends. Swipe the list or save it to your Watchlist in one tap. No signup needed.",
  detail: "Build a list · Share a link · Swipe together or solo",
  url: new URL("/lists", WATCHLOG_SHARE_URL).toString(),
  image: imageUrl({ kind: "list" }),
  posterUrl: null,
  posterUrls: STARTER_CATALOG.slice(0, 4).map((m) => m.posterUrl).filter((url): url is string => Boolean(url)),
};

export function bracketPreview(token: string | null, winnerIndex: string | null): SharePreview | null {
  const link = readBracketLink(token, winnerIndex);
  if (!link?.winner) return null;
  const movie = link.winner;
  const name = previewText(movie.title, 60);
  return {
    kind: "bracket",
    title: `Tonight’s Pick: ${name} · Watchlog`,
    heading: name,
    description: `${name} won this Watchlist Bracket Showdown. Play the same bracket and see what you’d pick.`,
    detail: [movie.releaseYear, ...movie.genres.slice(0, 2)].filter(Boolean).join(" · ") || "Watchlist Bracket Showdown winner",
    url: new URL(bracketPath(link.token, link.winnerIndex), WATCHLOG_SHARE_URL).toString(),
    image: imageUrl({ kind: "bracket", b: link.token, w: String(link.winnerIndex) }),
    posterUrl: movie.posterUrl,
  };
}

/** Only validated list payloads and bundled catalog artwork. Never account data, DB, or arbitrary URLs. */
export function listPreview(token: string | null | undefined, slug?: string): SharePreview {
  const payload = decodeCustomListToken(token);
  if (!payload || !token) return LIST_FALLBACK_PREVIEW;

  const movies = resolveSharedListMovies(payload);
  const posterUrls = movies
    .map((movie) => movie.posterUrl)
    .filter((url): url is string => Boolean(url))
    .slice(0, 4);

  const genreCounts = new Map<string, number>();
  for (const movie of movies) {
    for (const genre of movie.genres) {
      genreCounts.set(genre, (genreCounts.get(genre) ?? 0) + 1);
    }
  }
  const topGenres = [...genreCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([genre]) => genre);

  const name = previewText(payload.name, 60) || "Custom movie list";
  const countLabel = `${movies.length} ${movies.length === 1 ? "title" : "titles"}`;
  const canonicalSlug = slug && /^[a-z0-9-]+$/.test(slug) ? slug.slice(0, 48) : listSlug(name);
  const shareUrl = new URL(`/lists/s/${canonicalSlug}`, WATCHLOG_SHARE_URL);
  shareUrl.searchParams.set("d", token);

  return {
    kind: "list",
    title: `${name} · Watchlog`,
    heading: name,
    description: payload.description
      ? `${previewText(payload.description, 120)} · Swipe this list or save all ${countLabel} to your Watchlist.`
      : `A curated ${countLabel} list on Watchlog. Swipe this list or save it to your Watchlist in one tap. No signup needed.`,
    detail: [countLabel, ...topGenres].join(" · "),
    url: shareUrl.toString(),
    image: imageUrl({ kind: "list", d: token }),
    posterUrl: posterUrls[0] ?? null,
    posterUrls,
    filmCount: movies.length,
  };
}

/** A shared wheel result, from public link fields and the bundled catalog only. */
export function roulettePreview(params: Pick<URLSearchParams, "get">): SharePreview {
  const shared = sharedResult(params);
  const image = new URL("/roulette/opengraph-image", WATCHLOG_SHARE_URL);
  if (!shared) return {
    kind: "roulette",
    title: "Movie night spin wheel · Watchlog",
    heading: "Can’t agree? Spin for it.",
    description: "Put 3 to 8 films on the wheel and let it break the tie. No signup needed.",
    detail: "Spin wheel & tie-breaker for movie night.",
    url: new URL("/roulette", WATCHLOG_SHARE_URL).toString(),
    image: image.toString(),
    posterUrl: null,
  };
  const known = STARTER_CATALOG.find(movie => movieKey(movie) === shared.pick.id);
  const name = previewText(known?.title ?? shared.pick.title);
  const url = resultShareUrl({ ...shared, pick: { ...shared.pick, title: known?.title ?? shared.pick.title } });
  image.search = new URL(url).search;
  const detail = `${shared.mode === "elimination" ? "Elimination Mode" : "One spin"} · ${shared.finalists} finalists`;
  return {
    kind: "roulette",
    title: `Tonight’s pick: ${name} · Watchlog`,
    heading: name,
    description: `The movie night wheel picked ${name} (${detail}). Spin your own, no signup needed.`,
    detail,
    url,
    image: image.toString(),
    posterUrl: known?.posterUrl ?? null,
  };
}

const DOUBLE_FEATURE_FALLBACK_PREVIEW: SharePreview = {
  kind: "double-feature",
  title: "Double-Feature Night Builder · Watchlog",
  heading: "Two great films. One unforgettable night.",
  description: "Pair any film with a complementary tonal, director, or theme companion and share the double bill with a friend. No signup needed.",
  detail: "Complementary pairing · Total runtime · Shareable card",
  url: new URL("/double-feature", WATCHLOG_SHARE_URL).toString(),
  image: imageUrl({ kind: "double-feature" }),
  posterUrl: STARTER_CATALOG[0]?.posterUrl ?? null,
  posterUrls: STARTER_CATALOG.slice(0, 2).map(m => m.posterUrl).filter((url): url is string => Boolean(url)),
  connectionLabel: "Double-feature night",
};

/** Only validated film keys and bundled catalog artwork. Never account data, DB, or arbitrary URLs. */
export function doubleFeaturePreview(params: Pick<URLSearchParams, "get">): SharePreview {
  const parsed = parseDoubleFeatureParams(params);
  if (!parsed) return DOUBLE_FEATURE_FALLBACK_PREVIEW;

  const pairing = resolveDoubleFeaturePair(parsed, STARTER_CATALOG);
  const firstName = previewText(pairing.first.title, 42) || "Feature 1";
  const secondName = previewText(pairing.second.title, 42) || "Feature 2";
  const heading = previewText(`${firstName} + ${secondName}`, 86);
  const posterUrls: [string | null, string | null] = [pairing.first.posterUrl ?? null, pairing.second.posterUrl ?? null];

  const imgParams: Record<string, string> = {
    kind: "double-feature",
    a: parsed.firstKey,
    b: parsed.secondKey,
  };
  if (!STARTER_CATALOG.some(m => movieKey(m) === parsed.firstKey) && parsed.firstFallbackTitle) {
    imgParams.at = previewText(parsed.firstFallbackTitle, 60);
  }
  if (!STARTER_CATALOG.some(m => movieKey(m) === parsed.secondKey) && parsed.secondFallbackTitle) {
    imgParams.bt = previewText(parsed.secondFallbackTitle, 60);
  }

  return {
    kind: "double-feature",
    title: `${firstName} + ${secondName} · Double Feature · Watchlog`,
    heading,
    description: `${pairing.runtimeLabel} · ${pairing.connectionReason}`,
    detail: `${pairing.runtimeLabel} · ${pairing.connectionLabel}`,
    url: doubleFeatureUrl(pairing.first, pairing.second),
    image: imageUrl(imgParams),
    posterUrl: pairing.first.posterUrl,
    posterUrls,
    connectionLabel: pairing.connectionLabel,
  };
}

export function previewMetadata(preview: SharePreview): Metadata {
  const images = [{ url: preview.image, ...PREVIEW_SIZE, type: "image/png", alt: preview.heading }];
  return {
    title: preview.title,
    description: preview.description,
    alternates: { canonical: preview.url },
    ...(preview.kind !== "home" ? { robots: { index: false, follow: preview.kind === "film" } } : {}),
    openGraph: {
      type: "website", siteName: "Watchlog", locale: "en_US",
      title: preview.title, description: preview.description, url: preview.url, images,
    },
    twitter: { card: "summary_large_image", title: preview.title, description: preview.description, images },
  };
}
