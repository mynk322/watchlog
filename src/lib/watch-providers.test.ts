import { expect, it } from "vitest";
import { movieKey } from "./discovery-types";
import { STARTER_CATALOG } from "./starter-catalog";
import { collapseProviderChannels, matchesServices, preferStreaming, type WatchAvailability } from "./watch-providers";
import { parseStreamingPreferences, validStreamingPreferences } from "./streaming-preferences";

const offer: WatchAvailability = { status: "available", link: null, subscription: [], free: [], ads: [], rent: [], buy: [] };
const service = { id: 8, name: "Netflix" };

it("prefers included streams without changing taste order within either group", () => {
  const ranked = STARTER_CATALOG.slice(0, 5);
  const availability = {
    [movieKey(ranked[1])]: { ...offer, subscription: [service] },
    [movieKey(ranked[3])]: { ...offer, ads: [service] },
    [movieKey(ranked[0])]: { ...offer, rent: [service] },
  };
  expect(preferStreaming(ranked, availability, [8], false)).toEqual([ranked[1], ranked[3], ranked[0], ranked[2], ranked[4]]);
  expect(preferStreaming(ranked, availability, [8], true)).toEqual([ranked[1], ranked[3]]);
  expect(preferStreaming(ranked, availability, [], true)).toBe(ranked);
  expect(preferStreaming(ranked, {}, [8], false)).toEqual(ranked);
  expect(preferStreaming(ranked, {}, [8], true)).toEqual([]);
});

it("never treats rental, purchase, missing or failed lookups as an included stream", () => {
  expect(matchesServices({ ...offer, free: [service] }, [8])).toBe(true);
  expect(matchesServices({ ...offer, buy: [service], rent: [service] }, [8])).toBe(false);
  expect(matchesServices({ ...offer, status: "unavailable", subscription: [service] }, [8])).toBe(false);
  expect(matchesServices(undefined, [8])).toBe(false);
});

it("collapses channel variants in display order, retaining the first provider's metadata", () => {
  const first = { id: 2053, name: "Lionsgate Play Apple TV Channel", logo: "/first.png" };
  const providers = [
    first, { id: 561, name: "Lionsgate Play" }, { id: 5610, name: " LIONSGATE PLAY Amazon Channel " },
    { id: 5611, name: "Lionsgate Play Roku Premium Channel" }, { id: 999, name: "The Roku Channel" }, service,
  ];
  expect(collapseProviderChannels(providers)).toEqual([{ ...first, name: "Lionsgate Play" }, providers[4], service]);
  expect(providers[0].name).toBe("Lionsgate Play Apple TV Channel");
});

it("matches a selected service with a channel-only offer and a selected channel with a base-only offer", () => {
  const base = { id: 561, name: "Lionsgate Play" };
  const channel = { id: 2053, name: "Lionsgate Play Apple TV Channel" };
  const [channelFilm, baseFilm, rentOnly] = STARTER_CATALOG;
  const availability = {
    [movieKey(channelFilm)]: { ...offer, subscription: [channel] },
    [movieKey(baseFilm)]: { ...offer, subscription: [base] },
    [movieKey(rentOnly)]: { ...offer, rent: [channel] },
  };
  expect(preferStreaming([channelFilm, rentOnly], availability, [base.id], true, [base])).toEqual([channelFilm]);
  expect(preferStreaming([baseFilm, rentOnly], availability, [channel.id], true, [channel])).toEqual([baseFilm]);
});

it("validates browser-local preferences and defaults explicitly to India", () => {
  expect(parseStreamingPreferences(null)).toEqual({ country: "IN", services: [], only: false });
  expect(parseStreamingPreferences({ country: "US", services: [8, 8, -1, "2", null, 0], only: true })).toEqual({ country: "US", services: [8], only: true });
  expect(parseStreamingPreferences({ country: "__proto__", services: {}, only: "true" })).toEqual({ country: "IN", services: [], only: false });
});

it("does not apply Only my services from old rental-store preferences", () => {
  expect(validStreamingPreferences({ country: "IN", services: [2, 10, 192], only: true }, [service]))
    .toEqual({ country: "IN", services: [], only: false });
  expect(validStreamingPreferences({ country: "IN", services: [2, 8], only: true }, [service]))
    .toEqual({ country: "IN", services: [8], only: true });
});
