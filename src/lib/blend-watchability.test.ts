import { afterEach, describe, expect, it, vi } from "vitest";
import { STARTER_CATALOG } from "./starter-catalog";
import { movieKey, type DiscoveryMovie } from "./discovery-types";
import { displayBlendPicks, homeWatchOffers, loadWatchableBlend, watchableBlendPicks } from "./blend-watchability";
import type { WatchAvailability } from "./watch-providers";

const movie = (id: number, title = `Film ${id}`): DiscoveryMovie => ({ ...STARTER_CATALOG[0], tmdbId: id, title });
const offer = (field: "subscription" | "free" | "ads" | "rent" | "buy" = "subscription"): WatchAvailability => ({
  status: "available", link: "https://www.themoviedb.org/movie/1/watch?locale=IN", subscription: [], free: [], ads: [], rent: [], buy: [],
  [field]: [{ id: 8, name: "A real service" }],
});
afterEach(() => vi.unstubAllGlobals());

describe("confirmed at-home blend eligibility", () => {
  it.each(["subscription", "free", "ads", "rent", "buy"] as const)("accepts %s offers", field => {
    expect(homeWatchOffers(offer(field))).toHaveLength(1);
  });
  it("fails closed on missing, failed, empty, or unlinked availability, even for old films", () => {
    const oldFilm = { ...movie(1), releaseYear: 1990 };
    for (const availability of [undefined, { ...offer(), status: "unavailable" as const }, { ...offer(), subscription: [] }, { ...offer(), link: null }, { ...offer(), link: "https://untrusted.example/" }]) {
      expect(watchableBlendPicks([oldFilm], availability ? { [movieKey(oldFilm)]: availability } : {})).toEqual([]);
    }
  });
  it("excludes the five theatrical/unavailable production picks and fills from verified lower ranks without changing their order", () => {
    const theatrical = ["Dune: Part Three", "Avengers: Doomsday", "Clayface", "The Odyssey", "Spider-Man: Brand New Day"].map((title, id) => movie(id + 1, title));
    const home = ["Coco", "Harry Potter and the Goblet of Fire", "Harry Potter and the Chamber of Secrets", "Inception", "Parasite", "Shrek", "The Godfather"].map((title, id) => movie(id + 6, title));
    const availability = Object.fromEntries([...theatrical.map(item => [movieKey(item), { ...offer(), subscription: [] }]), ...home.map(item => [movieKey(item), offer("rent")])]);
    expect(watchableBlendPicks([...theatrical, ...home], availability).map(item => item.title)).toEqual(["Coco", "Harry Potter and the Goblet of Fire", "Inception", "Parasite", "Shrek", "The Godfather"]);
  });
  it("does not let an unavailable franchise member suppress an available sequel", () => {
    const films = [movie(1, "Toy Story"), movie(2, "Toy Story 2")];
    expect(watchableBlendPicks(films, { [movieKey(films[1])]: offer() })).toEqual([films[1]]);
  });
  it("returns fewer picks instead of filling gaps with unknown or unavailable films", () => {
    const films = Array.from({ length: 10 }, (_, id) => movie(id + 1));
    expect(watchableBlendPicks(films, { [movieKey(films[4])]: offer() })).toEqual([films[4]]);
  });
});

describe("bounded country-specific offer lookups", () => {
  const ranked = Array.from({ length: 100 }, (_, id) => movie(id + 1, `Unique title ${String.fromCharCode(65 + id)} film`));
  const mockBatch = (eligible: (id: number) => boolean) => vi.fn(async (url: string) => {
    const keys = new URL(url, "https://watchlog.example").searchParams.get("titles")!.split(",");
    return Response.json({ items: Object.fromEntries(keys.map(key => [key, eligible(Number(key.split(":")[0])) ? offer() : { ...offer(), subscription: [] }])) });
  });
  it("scans beyond the initial six, stops once six diverse offers are confirmed, and uses only public IDs and the chosen country", async () => {
    const fetchMock = mockBatch(id => id > 20); vi.stubGlobal("fetch", fetchMock);
    const result = await loadWatchableBlend(ranked, "GB", new AbortController().signal);
    expect(result.picks).toEqual(ranked.slice(20, 26));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [url] of fetchMock.mock.calls) {
      const params = new URL(url, "https://watchlog.example").searchParams;
      expect([...params.keys()]).toEqual(["country", "titles"]);
      expect(params.get("country")).toBe("GB");
      expect(params.get("titles")!.split(",")).toHaveLength(20);
    }
  });
  it("bounds cold requests and never falls back after empty results", async () => {
    const fetchMock = mockBatch(() => false); vi.stubGlobal("fetch", fetchMock);
    expect((await loadWatchableBlend(ranked, "IN", new AbortController().signal)).picks).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
  it("keeps partial verified picks after HTTP failure, without treating failures as availability", async () => {
    const firstBatch = mockBatch(id => id < 3);
    vi.stubGlobal("fetch", vi.fn().mockImplementationOnce(firstBatch).mockResolvedValueOnce(new Response(null, { status: 429 })));
    expect(await loadWatchableBlend(ranked, "IN", new AbortController().signal)).toMatchObject({ picks: ranked.slice(0, 2), failed: true });
  });
  it("shows unverified taste picks when the first provider batch is rate limited", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 429 })));
    const result = await loadWatchableBlend(ranked, "IN", new AbortController().signal);
    expect(result).toMatchObject({ picks: [], failed: true });
    expect(displayBlendPicks(ranked, result)).toEqual(ranked.slice(0, 6));
    expect(displayBlendPicks(ranked, { ...result, failed: false })).toEqual([]);
  });
  it("does not make requests after cancellation and fails closed without configuration", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ items: { [movieKey(ranked[0])]: { ...offer(), status: "unavailable" } } }));
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController(); controller.abort();
    expect((await loadWatchableBlend(ranked, "IN", controller.signal)).picks).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await loadWatchableBlend(ranked, "IN", new AbortController().signal)).toMatchObject({ picks: [], failed: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
