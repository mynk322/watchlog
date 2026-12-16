import { movieKey, type DiscoveryMovie } from "./discovery-types";
import { tasteBlendUrl } from "./taste-blend";

export const WATCHLOG_SHARE_URL = "https://watchlog.mynk322.in/";

export function movieShareUrl(movie: DiscoveryMovie, base = WATCHLOG_SHARE_URL) {
  const url = new URL("/", base);
  url.searchParams.set("film", movieKey(movie));
  url.searchParams.set("q", movie.title.slice(0, 160));
  return url.toString();
}

export function sharedFilm(params: Pick<URLSearchParams, "get">) {
  const key = params.get("film");
  if (!key || !/^[1-9]\d{0,9}:(MOVIE|TV)$/.test(key)) return null;
  return { key, query: (params.get("q") ?? "").trim().slice(0, 160) };
}

export function tasteInvite(movies: DiscoveryMovie[], genres: string[]) {
  const favourites = movies.slice(0, 6).map(movie => movie.title).join(" · ");
  const taste = genres.slice(0, 3).join(" · ");
  return `My kind of stories${taste ? `: ${taste}` : "."}\n${favourites}\nHow well do our tastes match? Rate a few films and find a pick for both of us. No signup.\n${tasteBlendUrl(movies)}`;
}
