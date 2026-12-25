import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mirrorOfflineTitle, readOfflineCache, setActiveOfflineScope, writeOfflineCache } from "./offline-cache";
import { STARTER_CATALOG } from "./starter-catalog";

const [first, second] = STARTER_CATALOG;
const prefix = "watchlog:offline:v1:";

describe("offline snapshots", () => {
  let storage: Map<string, string>;

  beforeEach(() => {
    storage = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("keeps guest and account snapshots separate and updates one list at a time", () => {
    writeOfflineCache(undefined, { watchlist: [first] });
    writeOfflineCache("user_a", { watchlist: [second] });
    writeOfflineCache("user_a", { picks: [first] });
    expect(readOfflineCache()?.watchlist.map(movie => movie.title)).toEqual([first.title]);
    expect(readOfflineCache("user_a")).toMatchObject({ watchlist: [{ title: second.title }], picks: [{ title: first.title }] });
    expect(readOfflineCache("user_b")).toBeNull();
    writeOfflineCache("user_a", { watchlist: [] });
    expect(readOfflineCache("user_a")).toMatchObject({ watchlist: [], picks: [{ title: first.title }] });
  });

  it("remembers only the current scope for the offline shell", () => {
    setActiveOfflineScope("user_a");
    expect(storage.get(prefix + "active")).toBe("account:user_a");
    setActiveOfflineScope();
    expect(storage.get(prefix + "active")).toBe("guest");
  });

  it("mirrors individual library additions, status changes and removals without replacing the snapshot", () => {
    writeOfflineCache("user_a", { watchlist: [second], picks: [first] });
    mirrorOfflineTitle("user_a", first, true);
    expect(readOfflineCache("user_a")?.watchlist.map(movie => movie.title)).toEqual([first.title, second.title]);
    mirrorOfflineTitle("user_b", first, false);
    mirrorOfflineTitle(undefined, first, true);
    mirrorOfflineTitle("user_a", null, false);
    expect(readOfflineCache()).toBeNull();
    expect(readOfflineCache("user_a")?.watchlist).toHaveLength(2);
    mirrorOfflineTitle("user_a", first, false);
    mirrorOfflineTitle("user_a", second, false);
    expect(readOfflineCache("user_a")).toMatchObject({ watchlist: [], picks: [{ title: first.title }] });
  });

  it("bounds snapshots and ignores invalid or duplicate titles", () => {
    const movies = Array.from({ length: 110 }, (_, i) => ({ ...first, tmdbId: i + 1, overview: "x".repeat(1000) }));
    writeOfflineCache(undefined, { watchlist: movies, picks: [first, first, ...movies] });
    const cached = readOfflineCache();
    expect(cached?.watchlist).toHaveLength(100);
    expect(cached?.watchlist[0].overview).toHaveLength(500);
    expect(cached?.picks).toHaveLength(8);
    storage.set(prefix + "guest", JSON.stringify({ watchlist: [null, {}, first], picks: [] }));
    expect(readOfflineCache()?.watchlist).toMatchObject([{ title: first.title }]);
  });

  it("returns no snapshot for empty, corrupt, oversized, or inaccessible storage", () => {
    expect(readOfflineCache()).toBeNull();
    storage.set(prefix + "guest", "{");
    expect(readOfflineCache()).toBeNull();
    storage.set(prefix + "guest", '[]');
    expect(readOfflineCache()).toBeNull();
    storage.set(prefix + "guest", " ".repeat(500_001));
    expect(readOfflineCache()).toBeNull();
    const blocked = () => { throw new Error("Storage blocked"); };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
    expect(readOfflineCache()).toBeNull();
    expect(() => writeOfflineCache(undefined, { watchlist: [first] })).not.toThrow();
    expect(() => setActiveOfflineScope("user_a")).not.toThrow();
  });
});
