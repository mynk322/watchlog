import { afterEach, expect, it, vi } from "vitest";
import { loadProviderItems, providerRetryDelay } from "./provider-lookup";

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

it("reports the Retry-After delay and allows requests once it expires", async () => {
  vi.stubGlobal("window", {});
  vi.useFakeTimers();
  try {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": "1" } }))
      .mockResolvedValueOnce(Response.json({ items: {} }));
    vi.stubGlobal("fetch", fetchMock);
    const first = loadProviderItems("IN", ["11:MOVIE"]);
    await vi.advanceTimersByTimeAsync(0);
    expect(await first).toEqual({});
    expect(providerRetryDelay()).toBe(1000);

    const early = loadProviderItems("IN", ["11:MOVIE"]);
    await vi.advanceTimersByTimeAsync(999);
    expect(await early).toEqual({});
    expect(providerRetryDelay()).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(providerRetryDelay()).toBe(0);
    const retry = loadProviderItems("IN", ["11:MOVIE"]);
    await vi.advanceTimersByTimeAsync(0);
    await retry;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});
