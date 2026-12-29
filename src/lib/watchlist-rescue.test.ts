import { expect, it } from "vitest";
import { movieKey, type TasteEntry } from "./discovery-types";
import { parseTasteEntry } from "./discovery-validation";
import { STARTER_CATALOG } from "./starter-catalog";
import type { WatchAvailability } from "./watch-providers";
import { watchlistRescuePicks } from "./watchlist-rescue";

const netflix = { id: 8, name: "Netflix" };
const stream: WatchAvailability = { status: "available", link: null,
  subscription: [{ id: 1796, name: "Netflix with Ads" }], free: [], ads: [], rent: [], buy: [] };
const saved = (tmdbId: number, runtime: number | null, updatedAt = "2026-12-20", shortRuntime = false): TasteEntry => ({
  action: "save", updatedAt, movie: { ...STARTER_CATALOG[0], tmdbId, runtime, shortRuntime },
});

it("keeps only confirmed service matches when streaming-only is active and services are selected", () => {
  const entries = [saved(1, 140), saved(2, 85), saved(3, 180)];
  const availability = { [movieKey(entries[0].movie)]: stream };
  const picks = watchlistRescuePicks(entries, availability, [netflix.id], [netflix], undefined, true);
  expect(picks.items.map(({ movie }) => movie.tmdbId)).toEqual([1]);
  expect(watchlistRescuePicks(entries, {}, [netflix.id], [netflix], undefined, true).items).toEqual([]);
  expect(watchlistRescuePicks(entries, availability, [], [netflix], undefined, true).items).toHaveLength(3);
});

it("ranks saved titles by streaming and runtime, then by recency within each tier", () => {
  const entries = [saved(1, 150), saved(2, 98), saved(3, 120), saved(4, 102), saved(5, null, "2026-12-21", true)];
  const availability = Object.fromEntries([entries[1], entries[2]].map(({ movie }) => [movieKey(movie), stream]));
  const picks = watchlistRescuePicks(entries, availability, [netflix.id], [netflix]);
  expect(picks.items.map(({ movie, cue }) => [movie.tmdbId, cue])).toEqual([
    [2, "On your services · 98m"], [3, "On your services"], [5, "Quick watch · Under 2h"],
    [4, "Quick watch · 102m"], [1, "Saved for tonight"],
  ]);
  expect(picks).toMatchObject({ hasStreamingMatches: true, hasQuickMatches: true });
  expect(watchlistRescuePicks(entries, availability, [netflix.id], [netflix], 2).items).toEqual(picks.items.slice(0, 2));
  expect(watchlistRescuePicks([...entries, saved(6, 180), saved(7, 180)], availability, [netflix.id], [netflix]).items).toHaveLength(6);
});

it("uses an under-two-hours cue without inventing an exact runtime", () => {
  const entry = parseTasteEntry(saved(1, null, "", true))!;
  const availability = { [movieKey(entry.movie)]: stream };
  expect(watchlistRescuePicks([entry], availability, [netflix.id], [netflix]).items[0].cue).toBe("On your services · Under 2h");
  expect(watchlistRescuePicks([entry], availability, [], [netflix])).toMatchObject({
    items: [{ cue: "Quick watch · Under 2h" }], hasStreamingMatches: false, hasQuickMatches: true,
  });
});

it("does not treat a TV series episode runtime as a quick watch", () => {
  const entry = saved(1, 45, "2026-12-21");
  const series: TasteEntry = { ...entry, movie: { ...entry.movie, mediaType: "TV" } };
  const picks = watchlistRescuePicks([series, saved(2, 95)], {}, [], []);
  expect(picks.items.map(({ movie, cue, quickWatch }) => [movie.tmdbId, cue, quickWatch])).toEqual([
    [2, "Quick watch · 95m", true], [1, "Saved for tonight", false],
  ]);
  const availability = { [movieKey(series.movie)]: stream };
  expect(watchlistRescuePicks([series], availability, [netflix.id], [netflix])).toMatchObject({
    items: [{ onServices: true, quickWatch: false, cue: "On your services" }], hasQuickMatches: false,
  });
});

it("does not qualify rental-only or missing availability, invalid runtimes, or non-saves", () => {
  const entries = [{ ...saved(1, 90), action: "love" as const }, saved(2, 0, "2026-12-19", true), saved(3, null)];
  const availability = { [movieKey(entries[1].movie)]: { ...stream, subscription: [], rent: [netflix] } };
  expect(watchlistRescuePicks([], availability, [netflix.id], [netflix])).toEqual({
    items: [], hasStreamingMatches: false, hasQuickMatches: false,
  });
  const picks = watchlistRescuePicks(entries, availability, [netflix.id], [netflix]);
  expect(picks.items.map(({ movie, cue }) => [movie.tmdbId, cue])).toEqual([[3, "Saved for tonight"], [2, "Saved for tonight"]]);
  expect(picks).toMatchObject({ hasStreamingMatches: false, hasQuickMatches: false });
});
