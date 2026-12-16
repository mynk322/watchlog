import { describe, it, expect, beforeEach, vi, type Mock } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: { title: { findMany: vi.fn() }, review: { findMany: vi.fn() }, tasteSignal: { findMany: vi.fn() } } }));
vi.mock("@/lib/tmdb", () => ({ getRecommendations: vi.fn(), getTrending: vi.fn(), getListItemDetails: vi.fn() }));
vi.mock("@/lib/co-likes", () => ({ getCoLikeIndex: vi.fn().mockResolvedValue({ version: 1, candidates: () => [] }) }));

import { prisma } from "@/lib/prisma";
import { getListItemDetails, getRecommendations, getTrending } from "@/lib/tmdb";
import { getCoLikeIndex } from "@/lib/co-likes";
import { getRecommendationsForUser, getProfileRecommendations } from "./recommendations";

const titleMock = prisma.title as unknown as Record<string, Mock>;
const feedbackMock = prisma.tasteSignal.findMany as unknown as Mock;
const recMock = getRecommendations as unknown as Mock;
const trendingMock = getTrending as unknown as Mock;

// A TMDB list item (mediaType is TMDB-style "movie"/"tv").
const rec = (tmdbId: number) => ({
  tmdbId,
  mediaType: "movie" as const,
  title: `M${tmdbId}`,
  releaseYear: 2020,
  releaseDate: "2020-01-01",
  voteCount: 1500,
  posterUrl: null,
  backdropUrl: null,
  overview: "",
  voteAverage: 7,
  popularity: 1,
  genres: ["Drama"],
  runtime: 95,
});

const owned = (tmdbId: number, over: Record<string, unknown> = {}) => ({
  tmdbId,
  mediaType: "MOVIE" as const,
  status: "WATCHED" as const,
  rating: 5,
  watchedAt: new Date("2026-07-16T00:00:00Z"),
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  feedbackMock.mockResolvedValue([]);
  vi.mocked(getListItemDetails).mockImplementation(async id => rec(id));
});

describe("getRecommendationsForUser", () => {
  it("falls back to trending (not personalized) when the user has no watched titles", async () => {
    titleMock.findMany.mockResolvedValue([owned(1, { status: "WATCHLIST" })]);
    trendingMock.mockResolvedValue([
      { ...rec(9), title: "Trend", voteAverage: 8 },
      { ...rec(8), releaseYear: 2099, releaseDate: "2099-01-01" },
    ]);

    const res = await getRecommendationsForUser("new-user");
    expect(res.personalized).toBe(false);
    expect(res.items.map((i) => i.tmdbId)).toEqual([9]);
    expect(recMock).not.toHaveBeenCalled();
  });

  it("ranks a title recommended by multiple seeds highest, and excludes owned titles", async () => {
    titleMock.findMany.mockResolvedValue([owned(10, { rating: 5 }), owned(11, { rating: 4 })]);
    recMock.mockImplementation(async (tmdbId: number) => {
      if (tmdbId === 10) return [rec(100), rec(200), rec(11)]; // 11 is owned → must be dropped
      if (tmdbId === 11) return [rec(100), rec(300)];
      return [];
    });

    const res = await getRecommendationsForUser("user-a");
    expect(res.personalized).toBe(true);
    const ids = res.items.map((i) => i.tmdbId);
    expect(ids[0]).toBe(100); // recommended by both seeds → top
    expect(ids).toContain(200);
    expect(ids).toContain(300);
    expect(ids).not.toContain(11); // owned excluded
    expect(ids).not.toContain(10);
    expect(res.items[0]).toMatchObject({ mediaType: "MOVIE", alreadyAdded: null, genres: ["Drama"], runtime: 95, releaseDate: "2020-01-01", voteCount: 1500 });
  });

  it("filters a warm candidate cache against newly saved and removed titles without refetching seeds", async () => {
    titleMock.findMany.mockResolvedValue([owned(10), owned(200, { status: "WATCHLIST" })]);
    recMock.mockImplementation(async (_id, _media, page) => page === 1 ? [rec(100), rec(200)] : []);
    trendingMock.mockResolvedValue([]);
    expect((await getRecommendationsForUser("cache-owner")).items.map((item) => item.tmdbId)).toEqual([100]);
    titleMock.findMany.mockResolvedValue([owned(10), owned(100, { status: "WATCHLIST" })]);
    expect((await getRecommendationsForUser("cache-owner")).items.map((item) => item.tmdbId)).toEqual([200]);
    expect(recMock).toHaveBeenCalledTimes(3);
  });

  it("falls back to trending when TMDB returns no recommendations", async () => {
    titleMock.findMany.mockResolvedValue([owned(10)]);
    recMock.mockResolvedValue([]);
    trendingMock.mockResolvedValue([
      { ...rec(5), mediaType: "tv", title: "Fallback", voteAverage: 6 },
    ]);

    const res = await getRecommendationsForUser("user-b");
    expect(res.personalized).toBe(false);
    expect(res.items.map((i) => i.tmdbId)).toEqual([5]);
  });

  it("preserves a wider bounded tail of available collaborative candidates through the cache", async () => {
    titleMock.findMany.mockResolvedValue([owned(10)]);
    trendingMock.mockResolvedValue([]);
    const candidates = vi.fn(async () => Array.from({ length: 360 }, (_, i) => ({
      ...rec(100 + i), mediaType: "MOVIE" as const, alreadyAdded: null, coLikeScore: 1 - i / 360,
    })));
    vi.mocked(getCoLikeIndex).mockResolvedValueOnce({ version: 1, peerCount: 3, candidates });
    vi.mocked(getCoLikeIndex).mockResolvedValueOnce({ version: 1, peerCount: 3, candidates });

    const first = await getRecommendationsForUser("wider-collaborative");
    expect(first.items).toHaveLength(320);
    expect(first.items.at(-1)?.tmdbId).toBe(419);
    titleMock.findMany.mockResolvedValue([owned(10), owned(100, { status: "WATCHLIST" })]);
    const afterSave = await getRecommendationsForUser("wider-collaborative");
    expect(afterSave.items.map(({ tmdbId }) => tmdbId)).not.toContain(100);
    expect(afterSave.items.at(-1)?.tmdbId).toBe(420);
    expect(candidates).toHaveBeenCalledOnce();
  });

  it("restores a cleared pass to the collaborative candidates without changing seeds", async () => {
    titleMock.findMany.mockResolvedValue([owned(10)]);
    feedbackMock.mockResolvedValue([{ tmdbId: 100, mediaType: "MOVIE", updatedAt: new Date(), action: "pass" }]);
    trendingMock.mockResolvedValue([]);
    const candidates = vi.fn(async (_viewer: string, _seeds: unknown, excluded: Set<string>) =>
      Array.from({ length: 21 }, (_, i) => ({
        ...rec(100 + i), mediaType: "MOVIE" as const, alreadyAdded: null, coLikeScore: 1,
      })).filter(({ tmdbId }) => !excluded.has(`${tmdbId}:MOVIE`)));
    vi.mocked(getCoLikeIndex).mockResolvedValueOnce({ version: 1, peerCount: 3, candidates });
    vi.mocked(getCoLikeIndex).mockResolvedValueOnce({ version: 1, peerCount: 3, candidates });

    expect((await getRecommendationsForUser("restore-pass")).items.map(({ tmdbId }) => tmdbId)).not.toContain(100);
    feedbackMock.mockResolvedValue([]);
    expect((await getRecommendationsForUser("restore-pass")).items.map(({ tmdbId }) => tmdbId)).toContain(100);
    expect(recMock).not.toHaveBeenCalled();
  });

  it("uses swipe-only loves as seeds and hides passes without seeding them", async () => {
    titleMock.findMany.mockResolvedValue([]);
    feedbackMock.mockResolvedValue([
      { tmdbId: 1, mediaType: "MOVIE", updatedAt: new Date(), action: "love" },
      { tmdbId: 2, mediaType: "MOVIE", updatedAt: new Date(), action: "pass" },
    ]);
    recMock.mockResolvedValue([rec(1), rec(2), rec(3), { ...rec(4), voteCount: 3 }]);
    trendingMock.mockResolvedValue([]);
    const result = await getRecommendationsForUser("swipe-only");
    expect(result.items.map(({ tmdbId }) => tmdbId)).toEqual([3]);
    expect(recMock.mock.calls.map(([seed]) => seed)).toEqual([1, 1, 1]);
  });

  it("does not seed from a high historical rating when current feedback is dislike", async () => {
    titleMock.findMany.mockResolvedValue([owned(10), owned(11)]);
    feedbackMock.mockResolvedValue([{ tmdbId: 10, mediaType: "MOVIE", updatedAt: new Date(), action: "dislike" }]);
    recMock.mockImplementation(async (id) => [rec(id * 10)]);
    trendingMock.mockResolvedValue([]);

    expect((await getRecommendationsForUser("disliked-rating")).items.map(({ tmdbId }) => tmdbId)).toEqual([110]);
    expect(recMock.mock.calls.map(([seed]) => seed)).toEqual([11, 11, 11]);
  });
});

describe("getProfileRecommendations", () => {
  // The owner's own rated Title row carries display metadata + their rating directly.
  const ownerTitle = (id: string, tmdbId: number, genres: string[], rating = 5, title = `T${tmdbId}`) => ({
    id,
    tmdbId,
    mediaType: "MOVIE",
    title,
    posterUrl: `/${id}.jpg`,
    releaseYear: 2020,
    genres,
    rating,
  });

  it("returns [] for your own profile without querying", async () => {
    expect(await getProfileRecommendations("me", "me")).toEqual([]);
    expect(titleMock.findMany).not.toHaveBeenCalled();
  });

  it("returns [] when the owner has rated nothing", async () => {
    titleMock.findMany.mockResolvedValueOnce([]); // owner's rated titles
    expect(await getProfileRecommendations("owner", "viewer")).toEqual([]);
  });

  it("recommends the owner's rated titles, boosting genres the viewer likes, excluding owned", async () => {
    // Owner rated three titles 5 stars (1 = Drama, 2 = Comedy, 3 = Drama).
    titleMock.findMany.mockResolvedValueOnce([
      ownerTitle("drama", 1, ["Drama"], 5, "Drama Pick"),
      ownerTitle("comedy", 2, ["Comedy"], 5, "Comedy Pick"),
      ownerTitle("owned", 3, ["Drama"], 5, "Already Seen"),
    ]);
    // Viewer loves Comedy and already has title 3.
    titleMock.findMany.mockResolvedValueOnce([
      { tmdbId: 9, mediaType: "MOVIE", status: "WATCHED", rating: 5, genres: ["Comedy"] },
      { tmdbId: 3, mediaType: "MOVIE", status: "WATCHED", rating: 4, genres: ["Drama"] },
    ]);

    const recs = await getProfileRecommendations("owner", "viewer");
    expect(recs.map((r) => r.titleId)).toEqual(["comedy", "drama"]); // Comedy boosted above Drama
    expect(recs.map((r) => r.tmdbId)).not.toContain(3); // viewer already has it → excluded
    expect(recs[0]).toMatchObject({ titleId: "comedy", title: "Comedy Pick" });
  });

  it("ranks purely by the owner's rating for a logged-out viewer (no viewer-taste query)", async () => {
    titleMock.findMany.mockResolvedValueOnce([ownerTitle("hi", 1, ["Drama"], 5), ownerTitle("lo", 2, ["Comedy"], 3)]);
    const recs = await getProfileRecommendations("owner", null);
    expect(recs.map((r) => r.titleId)).toEqual(["hi", "lo"]);
    expect(titleMock.findMany).toHaveBeenCalledTimes(1); // only the owner query, no viewer query
  });

  it("filters out rated titles without verified audience evidence", async () => {
    titleMock.findMany.mockResolvedValueOnce([ownerTitle("undersampled", 1, ["Comedy"]), ownerTitle("verified", 2, ["Drama"])]);
    vi.mocked(getListItemDetails).mockResolvedValueOnce({ ...rec(1), voteCount: 8 });
    expect((await getProfileRecommendations("owner", null)).map(r => r.titleId)).toEqual(["verified"]);
  });

  it("backfills rejected titles in rank order and stops looking up titles once the shortlist is full", async () => {
    const candidates = Array.from({ length: 35 }, (_, index) => ownerTitle(`pick-${index}`, 990000 + index, ["Drama"]));
    titleMock.findMany.mockResolvedValueOnce(candidates);
    vi.mocked(getListItemDetails).mockResolvedValueOnce({ ...rec(990000), voteCount: 8 });
    const recommendations = await getProfileRecommendations("owner", null);
    expect(recommendations.map(r => r.titleId)).toEqual(candidates.slice(1, 31).map(t => t.id));
    expect(getListItemDetails).toHaveBeenCalledTimes(31);
  });
});
