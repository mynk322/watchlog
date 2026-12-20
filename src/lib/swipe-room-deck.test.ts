import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ details: vi.fn(), availability: vi.fn() }));
vi.mock("./tmdb", () => ({ getListItemDetails: mocks.details }));
vi.mock("./tmdb-watch-providers", () => ({ getWatchAvailability: mocks.availability }));

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  mocks.details.mockImplementation(async tmdbId => ({
    tmdbId, title: "Film", releaseYear: 2000, releaseDate: "2000-01-01", voteAverage: 8,
    voteCount: 1000, overview: "A film", posterUrl: "https://image.tmdb.org/t/p/w500/film.jpg",
  }));
  mocks.availability.mockResolvedValue({ status: "available", link: "https://www.themoviedb.org/movie/278/watch",
    subscription: [{ id: 1, name: "Service" }], free: [], ads: [], rent: [], buy: [] });
});
afterEach(() => vi.unstubAllEnvs());

it("confirms live release, rating, votes AND a linked at-home offer before freezing a bounded common deck", async () => {
  const { loadRoomDeck } = await import("./swipe-room-deck");
  const films = await loadRoomDeck("IN");
  expect(films).toHaveLength(12);
  expect(new Set(films.map(film => film.tmdbId)).size).toBe(12);
  expect(films[0]).toMatchObject({ offers: "Subscription: Service", rating: 8 });
  expect(await loadRoomDeck("IN")).toHaveLength(12);
  expect(mocks.details).toHaveBeenCalledTimes(24); // Confirmed pool cached across rooms, sampled once per new room.
});

it("samples fresh room subsets without mutating the cached eligible pool", async () => {
  const { sampleRoomDeck } = await import("./swipe-room-deck");
  const pool = Array.from({ length: 24 }, (_, tmdbId) => ({ tmdbId })) as import("./swipe-room").RoomFilm[];
  const first = sampleRoomDeck(pool, maximum => maximum - 1);
  const second = sampleRoomDeck(pool, () => 0);
  expect(first).toHaveLength(12);
  expect(second.map(film => film.tmdbId)).not.toEqual(first.map(film => film.tmdbId));
  expect(new Set(second.map(film => film.tmdbId))).not.toEqual(new Set(first.map(film => film.tmdbId)));
  expect(pool.map(film => film.tmdbId)).toEqual(Array.from({ length: 24 }, (_, index) => index));
});

it("keeps the exact confirmed seed order, never fills with generic films, and drops ineligible seeds", async () => {
  const { loadRoomDeck } = await import("./swipe-room-deck");
  const ids = [951222, 951111, 951333];
  expect((await loadRoomDeck("IN", ids)).map(film => film.tmdbId)).toEqual(ids);
  expect(mocks.availability.mock.calls).toEqual(ids.map(id => [id, "MOVIE", "IN"]));
  mocks.availability.mockResolvedValueOnce({ status: "unavailable" });
  expect((await loadRoomDeck("IN", ids)).map(film => film.tmdbId)).toEqual(ids.slice(1));
  expect(mocks.details).toHaveBeenCalledTimes(6);
});

it.each(["future", "low-rated", "few-votes", "unknown-date", "no-offer", "unlinked", "failed"])("fails closed on %s evidence", async failure => {
  if (failure === "no-offer") mocks.availability.mockResolvedValue({ status: "available", link: "https://www.themoviedb.org/movie/1/watch", subscription: [], free: [], ads: [], rent: [], buy: [] });
  else if (failure === "unlinked") mocks.availability.mockResolvedValue({ status: "available", link: "https://example.com/", subscription: [{ id: 1, name: "Service" }] });
  else if (failure === "failed") mocks.details.mockRejectedValue(new Error("offline"));
  else mocks.details.mockImplementation(async tmdbId => ({
    tmdbId, title: "Film", releaseYear: failure === "future" ? 2999 : 2000,
    releaseDate: failure === "future" ? "2999-01-01" : failure === "unknown-date" ? null : "2000-01-01",
    voteAverage: failure === "low-rated" ? 5 : 8, voteCount: failure === "few-votes" ? 1 : 1000, overview: "Film",
  }));
  const { loadRoomDeck } = await import("./swipe-room-deck");
  expect(await loadRoomDeck("US")).toEqual([]);
  expect(mocks.details.mock.calls.length).toBeLessThanOrEqual(32);
});
