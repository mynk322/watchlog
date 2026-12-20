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
  expect(await loadRoomDeck("IN")).toEqual(films);
  expect(mocks.details).toHaveBeenCalledTimes(12); // Cached across room creation, not one deck per participant.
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
