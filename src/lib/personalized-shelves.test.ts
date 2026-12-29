import { describe, expect, it } from "vitest";
import { movieKey, type DiscoveryMovie, type TasteAction, type TasteEntry } from "./discovery-types";
import { buildPersonalizedShelves } from "./personalized-shelves";
import { STARTER_CATALOG } from "./starter-catalog";
import type { WatchAvailability, WatchProvider } from "./watch-providers";

const day = "2025-09-01";
const film = (tmdbId: number, fields: Partial<DiscoveryMovie> = {}): DiscoveryMovie => ({
  tmdbId, title: `Film ${tmdbId}`, mediaType: "MOVIE", releaseYear: 2020, releaseDate: "2020-01-01",
  genres: ["Thriller"], voteAverage: 8, voteCount: 3500, popularity: 40,
  posterUrl: null, backdropUrl: null, overview: "", runtime: 100, ...fields,
});
const entry = (movie: DiscoveryMovie, action: TasteAction = "love"): TasteEntry => ({ movie, action, updatedAt: day });

describe("buildPersonalizedShelves", () => {
  it("uses a strong director match before an uncommon theme from loved or saved films", () => {
    const loved = film(1, { title: "The favorite", keywords: ["family", "time loop"] });
    const saved = film(2, { title: "The watchlist film", directorIds: [90] });
    const director = film(3, { directorIds: [90] });
    const theme = film(4, { keywords: ["Family", "time loop"] });
    const common = film(5, { keywords: ["family"] });
    const [shelf] = buildPersonalizedShelves({
      catalog: [loved, saved, director, theme, common, film(6, { keywords: ["family"] })],
      entries: [entry(loved), entry(saved, "save")], day, maxPerShelf: 2,
    });
    expect(shelf.id).toBe("director-theme");
    expect(shelf.title).toBe("Director & Theme Deep-Dives: The watchlist film");
    expect(shelf.items).toEqual([
      { movie: director, reason: "Same director as The watchlist film" },
      { movie: theme, reason: "Shares ‘time loop’ theme with The favorite" },
    ]);
  });

  it("shows all three editorial rows for a new visitor using the starter collection", () => {
    const shelves = buildPersonalizedShelves({ catalog: STARTER_CATALOG, entries: [], day });
    expect(shelves.map(shelf => shelf.title)).toEqual([
      "Director & Theme Deep-Dives", "Hidden Gems", "World Cinema for Your Taste",
    ]);
    expect(shelves[0].items.every(({ movie }) => movie.directorIds?.length || movie.keywords?.length)).toBe(true);
    expect(shelves[1].items.length).toBeGreaterThanOrEqual(3);
    expect(shelves[2].items.every(({ badge }) => Boolean(badge))).toBe(true);
    const keys = shelves.flatMap(shelf => shelf.items.map(({ movie }) => movieKey(movie)));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("uses a loved series' themes without treating its creator as a shared film director", () => {
    const show = film(1, { title: "The favorite series", mediaType: "TV", directorIds: [90], keywords: ["time loop"] });
    const creatorOnly = film(2, { directorIds: [90] });
    const sharedTheme = film(3, { directorIds: [90], keywords: ["time loop"] });
    const [shelf] = buildPersonalizedShelves({ catalog: [creatorOnly, sharedTheme], entries: [entry(show)], day });
    expect(shelf.items).toEqual([
      { movie: sharedTheme, reason: "Shares ‘time loop’ theme with The favorite series" },
      { movie: creatorOnly, reason: "A filmmaker worth getting to know" },
    ]);
  });

  it("fills a scarce gem row with credible alternatives, but favors strict gems", () => {
    const loved = film(1, { title: "A thriller you loved" });
    const strict = film(2, { popularity: 4, voteCount: 150 });
    const alternatives = [film(3, { popularity: 17 }), film(4, { popularity: 20 }), film(5, { popularity: 24 })];
    const shelves = buildPersonalizedShelves({
      catalog: [strict, ...alternatives, film(6), film(7, { popularity: 20, voteAverage: 7.1 }), film(8, { popularity: undefined })],
      entries: [entry(loved)], day,
    });
    expect(shelves).toHaveLength(1);
    expect(shelves[0].items).toHaveLength(3);
    expect(shelves[0].items[0]).toEqual({ movie: strict, reason: "Under the radar · because you loved A thriller you loved · Thriller" });
    expect(shelves[0].items.slice(1).every(({ movie, reason }) =>
      alternatives.includes(movie) && reason.startsWith("Highly rated, less in the spotlight"))).toBe(true);
  });

  it("doesn't add looser alternatives if three strict gems are available", () => {
    const gems = [2, 3, 4].map(id => film(id, { popularity: 10, voteCount: 150 }));
    const [shelf] = buildPersonalizedShelves({
      catalog: [...gems, film(5, { popularity: 17 })], entries: [], day,
    });
    expect(shelf.items.map(({ movie }) => movie)).toEqual(expect.arrayContaining(gems));
    expect(shelf.items).toHaveLength(3);
  });

  it("uses the evidence rating for gem alternatives when it differs from the ranking rating", () => {
    const supported = film(1, { popularity: 17, voteAverage: 7.1, dailyVoteAverage: 7.2 });
    const unsupported = film(2, { popularity: 17, voteAverage: 7.3, dailyVoteAverage: 7.1 });
    const [shelf] = buildPersonalizedShelves({ catalog: [supported, unsupported], entries: [], day });
    expect(shelf.id).toBe("hidden-gems");
    expect(shelf.items.map(({ movie }) => movie)).toEqual([supported]);
  });

  it("labels the original language and omits excluded, touched, missing-language, and unreleased titles", () => {
    const international = (id: number) => film(id, { originalLanguage: "KO" });
    const actions: TasteAction[] = ["love", "dislike", "save", "seen", "pass"];
    const entries = actions.map((action, index) => entry(international(index + 1), action));
    const korean = international(10);
    const cantonese = film(11, { originalLanguage: "cn" });
    const shelves = buildPersonalizedShelves({
      catalog: [...entries.map(({ movie }) => movie), korean, cantonese, korean, international(12),
        film(13, { originalLanguage: "EN" }), film(14, { originalLanguage: "???", keywords: [] }),
        film(15, { originalLanguage: "ja", releaseYear: 2025, releaseDate: "2025-12-01" }),
        film(16, { originalLanguage: "ja", mediaType: "TV" }), film(17, { originalLanguage: "ja", releaseDate: "2020-99-99" })],
      entries, day, excludeKeys: new Set([movieKey(international(12))]),
    });
    expect(shelves.map(shelf => shelf.id)).toEqual(["world-cinema"]);
    expect(shelves[0].items).toHaveLength(2);
    expect(shelves[0].items).toEqual(expect.arrayContaining([
      { movie: korean, badge: "Korean", reason: "Korean-language film · because you loved Film 1 · Thriller" },
      { movie: cantonese, badge: "Cantonese", reason: "Cantonese-language film · because you loved Film 1 · Thriller" },
    ]));
  });

  it("keeps a day's shortlist stable but rotates similarly ranked films across days", () => {
    const catalog = Array.from({ length: 20 }, (_, index) => film(40000 + index, { originalLanguage: "ja" }));
    const options = { catalog, entries: [], day, maxPerShelf: 2 };
    const first = buildPersonalizedShelves(options);
    expect(first[0].items).toHaveLength(2);
    expect(buildPersonalizedShelves(options)).toEqual(first);
    expect(buildPersonalizedShelves({ ...options, day: "2025-09-02" })).not.toEqual(first);
  });

  it("in streaming-only mode admits confirmed streams on selected services, not rentals or unknown offers", () => {
    const catalog = [1, 2, 3, 4].map(id => film(id, { originalLanguage: "ja" }));
    const netflix = { id: 8, name: "Netflix" };
    const offer = (subscription: WatchProvider[], rent: WatchProvider[] = []): WatchAvailability => ({
      status: "available", link: null, subscription, rent, free: [], ads: [], buy: [],
    });
    const options = { catalog, entries: [], day };
    const streamingOnly = {
      serviceIds: [netflix.id], serviceCatalog: [netflix],
      availability: {
        [movieKey(catalog[0])]: offer([{ id: 1796, name: "Netflix Standard with Ads" }]),
        [movieKey(catalog[1])]: offer([], [netflix]),
        [movieKey(catalog[2])]: offer([{ id: 9, name: "Amazon Prime Video" }]),
      },
    };
    expect(buildPersonalizedShelves({ ...options, streamingOnly })[0].items.map(({ movie }) => movie)).toEqual([catalog[0]]);
    expect(buildPersonalizedShelves({ ...options, streamingOnly: { ...streamingOnly, availability: {} } })).toEqual([]);
    expect(buildPersonalizedShelves({ ...options, streamingOnly: { ...streamingOnly, serviceIds: [] } })).toEqual(buildPersonalizedShelves(options));
  });

  it("omits empty shelves and handles zero or invalid limits", () => {
    expect(buildPersonalizedShelves({ catalog: [], entries: [], day })).toEqual([]);
    for (const maxPerShelf of [0, -1, NaN, Infinity]) {
      expect(buildPersonalizedShelves({ catalog: STARTER_CATALOG, entries: [], day, maxPerShelf })).toEqual([]);
    }
  });
});
