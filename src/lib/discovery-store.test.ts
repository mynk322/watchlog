import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STARTER_CATALOG } from "./starter-catalog";
import { backfillSavedRuntime, getTasteSnapshot, mergeTasteEntries, recordTaste, recordWatchLog, restoreTaste, saveAllTaste, trackGuestOfflineWatchlist } from "./discovery-store";
import { addGhostItem, removeGhostItem } from "./ghost-watchlist";
import { readOfflineCache, writeOfflineCache } from "./offline-cache";

const movie = STARTER_CATALOG[0];
beforeEach(() => {
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { localStorage: storage }));
});
afterEach(() => vi.unstubAllGlobals());

describe("taste persistence", () => {
  it("does not let an old browser mirror undo a later edit on another device", () => {
    const local = {movie,action:"love" as const,updatedAt:"2026-12-01T12:00:00Z"};
    const account = {...local,action:"dislike" as const,updatedAt:"2026-12-02T12:00:00Z"};
    expect(mergeTasteEntries([],[account],[local])[0].action).toBe("dislike");
  });
  it("isolates each account from other accounts and the guest collection", () => {
    recordTaste(movie, "love", "alice");
    expect(getTasteSnapshot("alice")[0].action).toBe("love");
    expect(getTasteSnapshot("bob")).toEqual([]);
    expect(getTasteSnapshot()).toEqual([]);
    recordTaste(movie, "save");
    expect(getTasteSnapshot("alice")[0].action).toBe("love");
    restoreTaste(movie, undefined, "alice");
    expect(getTasteSnapshot()[0].action).toBe("save");
    expect(getTasteSnapshot("alice")).toEqual([]);
  });

  it("adds a batch to the watchlist without touching films that already have a choice", () => {
    const [second, third] = STARTER_CATALOG.slice(1, 3);
    recordTaste(movie, "love");
    expect(saveAllTaste([movie, second, third]).map(e => e.movie.tmdbId)).toEqual([second.tmdbId, third.tmdbId]);
    expect(getTasteSnapshot().map(e => e.action)).toEqual(["save", "save", "love"]);
    expect(saveAllTaste([second, third])).toEqual([]);
    expect(getTasteSnapshot("alice")).toEqual([]);
  });

  it("restores an earlier choice instead of deleting its history", () => {
    recordTaste(movie, "save");
    const { previous } = recordTaste(movie, "love");
    restoreTaste(movie, previous);
    expect(getTasteSnapshot()[0].action).toBe("save");
  });

  it("does not let a watchlist save erase an existing watched rating", () => {
    recordTaste(movie, "love");
    recordTaste(movie, "save");
    expect(getTasteSnapshot()[0].action).toBe("love");
  });

  it("keeps account and browser thematic metadata when updating a diary note from a sparse search result", () => {
    const browser = { ...movie, directorIds: [11], castIds: [22], keywords: ["space"], originalLanguage: "en" };
    const { entry: original } = recordWatchLog(browser, "loved", "First note", "alice");
    const account = { ...original, movie: { ...browser, directorIds: [33], castIds: undefined } };
    const search = { ...movie, directorIds: undefined, castIds: undefined, keywords: undefined, originalLanguage: null };
    const { entry } = recordWatchLog(search, "loved", "Updated note", "alice", account);
    expect(entry.movie).toMatchObject({ directorIds: [33], castIds: [22], keywords: ["space"], originalLanguage: "en" });
    expect(entry.watchLog).toMatchObject({ note: "Updated note", watchedAt: original.watchLog?.watchedAt });
    expect(getTasteSnapshot("alice")[0]).toEqual(entry);
  });

  it("backfills runtime without changing the timestamp or restoring a removed or rated save", () => {
    const unknown = { ...movie, runtime: null };
    const saved = recordTaste(unknown, "save").entry;
    expect(getTasteSnapshot()[0]).toEqual(saved);
    expect(backfillSavedRuntime(saved, 105)).toBe(true);
    expect(getTasteSnapshot()[0]).toEqual({ ...saved, movie: { ...unknown, runtime: 105 } });
    expect(backfillSavedRuntime(saved, 157)).toBe(false);
    recordTaste(unknown, "love");
    expect(backfillSavedRuntime(saved, 105)).toBe(false);
    restoreTaste(unknown);
    expect(backfillSavedRuntime(saved, 105)).toBe(false);
    expect(getTasteSnapshot()).toEqual([]);
  });

  it("reports a failed write instead of pretending it is saved", () => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => { throw new Error("Quota exceeded"); } });
    expect(() => recordTaste(movie, "save")).toThrow("Quota exceeded");
    expect(getTasteSnapshot()).toEqual([]);
  });

  it("mirrors account taste edits without a discovery workspace or losing other titles", () => {
    const existing = STARTER_CATALOG[1];
    writeOfflineCache("alice", { watchlist: [existing], picks: [movie] });
    recordTaste(movie, "save", "alice");
    expect(readOfflineCache("alice")?.watchlist.map(item => item.title)).toEqual([movie.title, existing.title]);
    expect(readOfflineCache("bob")).toBeNull();
    const { previous } = recordTaste(movie, "seen", "alice");
    expect(readOfflineCache("alice")?.watchlist.map(item => item.title)).toEqual([existing.title]);
    restoreTaste(movie, previous, "alice");
    expect(readOfflineCache("alice")?.watchlist.map(item => item.title)).toEqual([movie.title, existing.title]);
    restoreTaste(movie, undefined, "alice");
    expect(readOfflineCache("alice")).toMatchObject({ watchlist: [{ title: existing.title }], picks: [{ title: movie.title }] });
  });

  it("mirrors both guest watchlists and retains a discovery save when its legacy copy is removed", () => {
    const stop = trackGuestOfflineWatchlist();
    try {
      const other = STARTER_CATALOG[1];
      const ghost = { ...movie, status: "WATCHLIST" as const };
      addGhostItem(ghost);
      recordTaste(other, "save");
      expect(readOfflineCache()?.watchlist.map(item => item.title)).toEqual([movie.title, other.title]);
      removeGhostItem(movie.tmdbId, movie.mediaType);
      expect(readOfflineCache()?.watchlist.map(item => item.title)).toEqual([other.title]);
      addGhostItem(ghost);
      recordTaste(movie, "save");
      removeGhostItem(movie.tmdbId, movie.mediaType);
      expect(readOfflineCache()?.watchlist.map(item => item.title)).toEqual([movie.title, other.title]);
    } finally { stop(); }
  });
});
