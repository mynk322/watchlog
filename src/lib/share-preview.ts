import type { Metadata } from "next";
import { movieKey } from "./discovery-types";
import { movieShareUrl, sharedFilm, WATCHLOG_SHARE_URL } from "./share-links";
import { STARTER_CATALOG } from "./starter-catalog";

export const PREVIEW_SIZE = { width: 1200, height: 630 };

export interface SharePreview {
  kind: "home" | "taste" | "film";
  title: string;
  heading: string;
  description: string;
  detail: string;
  url: string;
  image: string;
  posterUrl: string | null;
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
  title: "How well do our film tastes match? · Watchlog",
  heading: "Your taste. Their taste. Movie night, sorted.",
  description: "Rate a few films, compare your taste and find something you’ll both love. No signup needed.",
  detail: "A few quick ratings. A pick for both of you.",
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
