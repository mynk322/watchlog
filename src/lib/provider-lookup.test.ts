import { afterEach, expect, it, vi } from "vitest";
import { loadProviderItems } from "./provider-lookup";

afterEach(() => vi.unstubAllGlobals());

it("coalesces visible cards, shares duplicate lookups, and caches by country and title", async () => {
  vi.stubGlobal("window", {});
  const item = { status: "available", link: null, subscription: [], free: [], ads: [], rent: [], buy: [] };
  const fetchMock = vi.fn(async (url: string) => {
    const keys = new URL(url, "https://watchlog.test").searchParams.get("titles")!.split(",");
    return Response.json({ items: Object.fromEntries(keys.map(key => [key, item])) });
  });
  vi.stubGlobal("fetch", fetchMock);
  const keys = Array.from({ length: 8 }, (_, i) => `${i + 1}:MOVIE`);
  const results = await Promise.all([...keys, keys[0]].map(key => loadProviderItems("IN", [key])));
  expect(results[0]).toEqual({ [keys[0]]: item });
  expect(results).toHaveLength(9);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(await loadProviderItems("IN", keys.slice(3))).toHaveProperty(keys[3]);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(await loadProviderItems("US", [keys[0]])).toEqual({ [keys[0]]: item });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
