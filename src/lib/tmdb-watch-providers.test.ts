import { afterEach, expect, it, vi } from "vitest";
import { getWatchAvailability, getWatchServices } from "./tmdb-watch-providers";
import { validStreamingPreferences } from "./streaming-preferences";
import { matchesServices } from "./watch-providers";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it("uses exact country availability, reuses title lookups across countries, and separates rent/buy", async () => {
  vi.stubEnv("TMDB_API_KEY", "unit-test-placeholder");
  const fetchMock = vi.fn().mockResolvedValue(Response.json({ results: {
    IN: { link: "https://www.themoviedb.org/movie/101/watch?locale=IN", flatrate: [{ provider_id: 8, provider_name: "Netflix" }], rent: [{ provider_id: 2, provider_name: "Apple TV Store" }] },
    US: { free: [{ provider_id: 9, provider_name: "Free service" }] },
  } }));
  vi.stubGlobal("fetch", fetchMock);
  const india = await getWatchAvailability(101, "MOVIE", "IN");
  const usa = await getWatchAvailability(101, "MOVIE", "US");
  const japan = await getWatchAvailability(101, "MOVIE", "JP");
  expect(india.subscription).toEqual([{ id: 8, name: "Netflix" }]);
  expect(india.rent).toEqual([{ id: 2, name: "Apple TV Store" }]);
  expect(usa.subscription).toEqual([]);
  expect(usa.free).toEqual([{ id: 9, name: "Free service" }]);
  expect(japan).toMatchObject({ status: "available", subscription: [], free: [], link: null });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("degrades without configuration and never makes a request", async () => {
  vi.stubEnv("TMDB_API_KEY", "");
  const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
  expect(await getWatchAvailability(202, "MOVIE", "IN")).toMatchObject({ status: "unavailable" });
  expect(await getWatchServices("IN")).toEqual({ status: "unavailable", services: [] });
  expect(fetchMock).not.toHaveBeenCalled();
});

it("does not cache failures, supports TV, and strips non-TMDB links", async () => {
  vi.stubEnv("TMDB_API_KEY", "unit-test-placeholder");
  const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ results: { GB: { link: "https://untrusted.example/", ads: [{ provider_id: 5, provider_name: "Channel 5" }] } } }));
  vi.stubGlobal("fetch", fetchMock);
  expect(await getWatchAvailability(303, "TV", "GB")).toMatchObject({ status: "unavailable" });
  expect(await getWatchAvailability(303, "TV", "GB")).toMatchObject({ status: "available", link: null, ads: [{ id: 5, name: "Channel 5" }] });
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock.mock.calls[1][0]).toContain("/tv/303/watch/providers");
});

it("gets the country-specific service catalog using existing TMDB configuration", async () => {
  vi.stubEnv("TMDB_API_KEY", "unit-test-placeholder");
  const fetchMock = vi.fn(async (url: string) => Response.json({ results: url.includes("/providers/tv?") ? [{ provider_id: 9, provider_name: "TV-only service" }] : [{ provider_id: 8, provider_name: "Netflix" }, { provider_id: 8, provider_name: "Netflix" }] }));
  vi.stubGlobal("fetch", fetchMock);
  expect(await getWatchServices("CA")).toEqual({ status: "available", services: [{ id: 8, name: "Netflix" }, { id: 9, name: "TV-only service" }] });
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock.mock.calls[0][0]).toContain("watch_region=CA");
});

it("ranks subscriptions by regional priority and excludes stores, free apps and beta services", async () => {
  vi.stubEnv("TMDB_API_KEY", "unit-test-placeholder");
  const countryPriorities = (IN: number, GB: number) => ({ IN, GB });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ results: [
    { provider_id: 2, provider_name: "Apple TV Store", display_priority: 0 },
    { provider_id: 10, provider_name: "Amazon Video", display_priority: 0 },
    { provider_id: 192, provider_name: "YouTube", display_priority: 0 },
    { provider_id: 124, provider_name: "Bookmyshow", display_priority: 0 },
    { provider_id: 2791, provider_name: "JustWatch TV Beta", display_priority: 0 },
    { provider_id: 8, provider_name: "Netflix", display_priority: 1, display_priorities: countryPriorities(1, 2) },
    { provider_id: 350, provider_name: "Apple TV", display_priority: 2, display_priorities: countryPriorities(2, 1) },
  ] })));
  expect((await getWatchServices("IN")).services.map(service => service.name)).toEqual(["Netflix", "Apple TV"]);
  expect((await getWatchServices("GB")).services.map(service => service.name)).toEqual(["Apple TV", "Netflix"]);
});

it("keeps saved channel IDs matchable without showing channel variants in the picker", async () => {
  vi.stubEnv("TMDB_API_KEY", "unit-test-placeholder");
  const base = { provider_id: 561, provider_name: "Lionsgate Play" };
  const channel = { provider_id: 2053, provider_name: "Lionsgate Play Apple TV Channel" };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(url.endsWith("/watch/providers")
    ? { results: { AU: { flatrate: [base] } } }
    : { results: [base, channel] })));
  const { services } = await getWatchServices("AU");
  expect(services).toEqual([{ id: base.provider_id, name: base.provider_name, channelIds: [channel.provider_id] }]);
  const preferences = validStreamingPreferences({ country: "AU", services: [channel.provider_id], only: true }, services);
  expect(preferences).toEqual({ country: "AU", services: [base.provider_id], only: true });
  expect(matchesServices(await getWatchAvailability(405, "MOVIE", "AU"), preferences.services, services)).toBe(true);
});

it("keeps saved tier IDs matchable without adding tiers or free offers to the picker", async () => {
  vi.stubEnv("TMDB_API_KEY", "unit-test-placeholder");
  const base = { provider_id: 8, provider_name: "Netflix" };
  const tier = { provider_id: 1796, provider_name: "Netflix Standard with Ads" };
  const prime = { provider_id: 9, provider_name: "Amazon Prime Video" };
  const freePrime = { provider_id: 613, provider_name: "Amazon Prime Video Free with Ads" };
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ results: [base, tier, prime, freePrime] })));
  const { services } = await getWatchServices("US");
  expect(services).toEqual([{ id: 8, name: "Netflix", channelIds: [1796] }, { id: 9, name: "Amazon Prime Video" }]);
  expect(validStreamingPreferences({ country: "US", services: [1796, 613], only: true }, services))
    .toEqual({ country: "US", services: [8], only: true });
});

it("shows one picker option for allowlisted tiers, retaining the best regional priority and all aliases", async () => {
  vi.stubEnv("TMDB_API_KEY", "unit-test-placeholder");
  const premium = { provider_id: 2303, provider_name: "Paramount Plus Premium", display_priority: 50, display_priorities: { NZ: 19 } };
  const essential = { provider_id: 2616, provider_name: "Paramount Plus Essential", display_priority: 20 };
  const channel = { provider_id: 582, provider_name: "Paramount+ Amazon Channel" };
  const netflix = { provider_id: 8, provider_name: "Netflix", display_priority: 2 };
  const apple = { provider_id: 350, provider_name: "Apple TV", display_priority: 21 };
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ results: [essential, channel, apple, netflix, premium] })));
  const { services } = await getWatchServices("NZ");
  expect(services).toEqual([
    { id: 8, name: "Netflix" },
    { id: 2303, name: "Paramount+", channelIds: [582, 2616] },
    { id: 350, name: "Apple TV" },
  ]);
  const preferences = validStreamingPreferences({ country: "NZ", services: [2616, 582, 2303], only: true }, services);
  expect(preferences).toEqual({ country: "NZ", services: [2303], only: true });
});

it("refreshes from upstream after 24 hours without renewing stale Next cache data", async () => {
  vi.stubEnv("TMDB_API_KEY", "unit-test-placeholder");
  const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ results: { IN: { flatrate: [{ provider_id: 8, provider_name: "Netflix" }] } } }))
    .mockResolvedValueOnce(Response.json({ results: {} }));
  vi.stubGlobal("fetch", fetchMock);
  expect((await getWatchAvailability(404, "MOVIE", "IN")).subscription).toHaveLength(1);
  clock.mockReturnValue(1000 + 86400001);
  expect((await getWatchAvailability(404, "MOVIE", "IN")).subscription).toEqual([]);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock.mock.calls[1][1]).toMatchObject({ cache: "no-store" });
  expect(fetchMock.mock.calls[1][1]).not.toHaveProperty("next");
});
