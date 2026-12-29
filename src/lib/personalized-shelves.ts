import { isDiscoveryGem, isReleasedDiscoveryFilm } from "./discovery-filters";
import { rankDiscoveryPicks } from "./discovery-picks";
import { recommendationReason } from "./discovery-ranking";
import { movieKey, type DiscoveryMovie, type TasteEntry } from "./discovery-types";
import { preferStreaming, type WatchAvailability, type WatchProvider } from "./watch-providers";

export interface PersonalizedShelfItem {
  movie: DiscoveryMovie;
  reason: string;
  badge?: string;
}

export interface PersonalizedShelf {
  id: "director-theme" | "hidden-gems" | "world-cinema";
  eyebrow: string;
  title: string;
  subtitle: string;
  items: PersonalizedShelfItem[];
}

const languageFallback: Record<string, string> = {
  ar: "Arabic", bn: "Bengali", cn: "Cantonese", da: "Danish", de: "German", es: "Spanish",
  fa: "Persian", fr: "French", hi: "Hindi", it: "Italian", ja: "Japanese", ko: "Korean",
  ml: "Malayalam", nl: "Dutch", pl: "Polish", pt: "Portuguese", ru: "Russian", sv: "Swedish",
  ta: "Tamil", te: "Telugu", th: "Thai", tr: "Turkish", yue: "Cantonese", zh: "Chinese",
};
const languageNames = typeof Intl.DisplayNames === "function"
  ? new Intl.DisplayNames(["en"], { type: "language", fallback: "none" })
  : undefined;

function filmLanguage(movie: DiscoveryMovie) {
  const code = movie.originalLanguage?.trim().toLowerCase();
  if (!code || !/^[a-z]{2,3}$/.test(code) || ["en", "eng", "und", "zxx"].includes(code)) return;
  return code === "cn" ? languageFallback.cn
    : languageNames?.of(code) ?? (Object.hasOwn(languageFallback, code) ? languageFallback[code] : undefined);
}

function keywords(movie: DiscoveryMovie) {
  return new Set((movie.keywords ?? []).map(keyword => keyword.trim().toLowerCase()).filter(Boolean));
}

function deepDives(ranked: DiscoveryMovie[], catalog: DiscoveryMovie[], seeds: TasteEntry[]) {
  const frequency = new Map<string, number>();
  for (const movie of catalog) {
    for (const keyword of keywords(movie)) frequency.set(keyword, (frequency.get(keyword) ?? 0) + 1);
  }
  const profiles = seeds.map(({ movie, action }) => ({
    movie, strength: action === "love" ? 1 : 0.7, terms: keywords(movie),
  }));

  const matches = ranked.flatMap((movie, index) => {
    const terms = keywords(movie);
    const match = profiles.map(seed => {
      const director = seed.movie.mediaType === "MOVIE" && movie.directorIds?.some(id => seed.movie.directorIds?.includes(id));
      const shared = [...terms].filter(term => seed.terms.has(term)).map(term => ({
        term, weight: Math.log((catalog.length + 1) / (frequency.get(term) ?? 1)),
      })).sort((a, b) => b.weight - a.weight);
      const theme = shared[0]?.term;
      const score = ((director ? 4 : 0) + (theme ? 1 + shared[0].weight / Math.log(catalog.length + 1) : 0)) * seed.strength;
      return { seed: seed.movie.title, director, theme, score };
    }).sort((a, b) => b.score - a.score)[0];
    if (!match?.score) return [];
    return [{ ...match, movie, score: match.score + 0.2 * (1 - index / ranked.length),
      reason: match.director ? `Same director as ${match.seed}` : `Shares ‘${match.theme}’ theme with ${match.seed}` }];
  }).sort((a, b) => b.score - a.score);
  const matchedKeys = new Set(matches.map(({ movie }) => movieKey(movie)));
  const editorial = ranked.flatMap(movie => {
    if (matchedKeys.has(movieKey(movie))) return [];
    const terms = keywords(movie);
    if (!movie.directorIds?.length && !terms.size) return [];
    const theme = [...terms].sort((a, b) => (frequency.get(a) ?? 0) - (frequency.get(b) ?? 0))[0];
    return [{ movie, reason: theme ? `Explore the ‘${theme}’ theme` : "A filmmaker worth getting to know" }];
  });
  return { matches, editorial };
}

const sentenceFragment = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

export function buildPersonalizedShelves({ catalog, entries, day, excludeKeys, maxPerShelf = 6, streamingOnly }: {
  catalog: DiscoveryMovie[];
  entries: TasteEntry[];
  day: string;
  excludeKeys?: Iterable<string>;
  maxPerShelf?: number;
  streamingOnly?: { availability: Record<string, WatchAvailability>; serviceIds: number[]; serviceCatalog: WatchProvider[] };
}): PersonalizedShelf[] {
  const limit = Math.floor(maxPerShelf);
  if (!Number.isFinite(limit) || limit < 1) return [];
  const used = new Set(excludeKeys);
  for (const { movie } of entries) used.add(movieKey(movie));
  const released = [...new Map(catalog.filter(movie => isReleasedDiscoveryFilm(movie, day))
    .map(movie => [movieKey(movie), movie])).values()];
  const unseen = rankDiscoveryPicks(released, entries, "For you", day, true).filter(movie => !used.has(movieKey(movie)));
  const ranked = streamingOnly
    ? preferStreaming(unseen, streamingOnly.availability, streamingOnly.serviceIds, true, streamingOnly.serviceCatalog)
    : unseen;
  const positives = entries.filter(entry => entry.action === "love" || entry.action === "save");
  const seeds = positives.filter(({ movie }) => (movie.mediaType === "MOVIE" && movie.directorIds?.length) || movie.keywords?.length);
  const { matches, editorial } = deepDives(ranked, released, seeds);
  const tasteReason = (movie: DiscoveryMovie) => {
    const loves = recommendationReason(movie, positives);
    if (loves !== recommendationReason(movie, [])) return sentenceFragment(loves);
    const saved = positives.find(entry => entry.action === "save" && entry.movie.genres.some(genre => movie.genres.includes(genre)));
    return saved ? `shares ${saved.movie.genres.find(genre => movie.genres.includes(genre))!.toLowerCase()} with ${saved.movie.title} on your watchlist`
      : positives.length ? sentenceFragment(loves) : "an editorial pick to get you started";
  };
  const asGem = (movie: DiscoveryMovie, signal: string) => ({ movie, reason: `${signal} · ${tasteReason(movie)}` });
  const strictGems = ranked.filter(isDiscoveryGem).map(movie => asGem(movie, "Under the radar"));
  const gemAlternatives = ranked.filter(movie => !isDiscoveryGem(movie) && (movie.dailyVoteAverage ?? movie.voteAverage) >= 7.2 &&
    movie.popularity !== undefined && movie.popularity >= 0 && movie.popularity < 25)
    .map(movie => asGem(movie, "Highly rated, less in the spotlight"));
  const world = ranked.flatMap(movie => {
    const language = filmLanguage(movie);
    return language ? [{ movie, badge: language, reason: `${language}-language film · ${tasteReason(movie)}` }] : [];
  });

  const directorPool = [...matches, ...editorial];
  const directors: PersonalizedShelfItem[] = [];
  const gems: PersonalizedShelfItem[] = [];
  const international: PersonalizedShelfItem[] = [];
  const pools = [
    { items: directors, primary: directorPool },
    { items: gems, primary: strictGems, fallback: gemAlternatives },
    { items: international, primary: world },
  ];
  const available = ({ movie }: PersonalizedShelfItem) => !used.has(movieKey(movie));
  const byScarcity = [...pools].sort((a, b) => a.primary.length + (a.fallback?.length ?? 0) - b.primary.length - (b.fallback?.length ?? 0));
  for (let round = 0; round < Math.min(limit, ranked.length); round++) {
    let added = false;
    for (const { items, primary, fallback } of round === 0 ? byScarcity : pools) {
      const item = primary.find(available) ?? (items.length < 3 ? fallback?.find(available) : undefined);
      if (!item) continue;
      used.add(movieKey(item.movie));
      items.push(item);
      added = true;
    }
    if (!added) break;
  }
  const topMatch = matches.find(match => directors.includes(match));
  const shelves: PersonalizedShelf[] = [
    {
      id: "director-theme", eyebrow: "Follow the thread",
      title: topMatch ? `Director & Theme Deep-Dives: ${topMatch.seed}` : "Director & Theme Deep-Dives",
      subtitle: topMatch?.director ? `Follow the filmmaker behind ${topMatch.seed}.`
        : topMatch?.theme ? `Explore the ‘${topMatch.theme}’ theme from ${topMatch.seed}.`
          : "Follow a filmmaker’s signature or find a theme worth getting lost in.",
      items: directors.map(({ movie, reason }) => ({ movie, reason })),
    },
    {
      id: "hidden-gems", eyebrow: "Off the beaten path", title: "Hidden Gems",
      subtitle: "Acclaimed films that don’t always get the spotlight.", items: gems,
    },
    {
      id: "world-cinema", eyebrow: "Across languages", title: "World Cinema for Your Taste",
      subtitle: "Find your kind of film in another language.", items: international,
    },
  ];
  return shelves.filter(shelf => shelf.items.length > 0);
}
