import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createPoll, setPollVote } from "./movie-night-poll-store";

const mocks = vi.hoisted(() => ({
  query: vi.fn(), execute: vi.fn(), transaction: vi.fn(), create: vi.fn(),
  availability: vi.fn(), details: vi.fn(),
}));
vi.mock("./prisma", () => ({
  prisma: {
    $queryRaw: mocks.query, $executeRaw: mocks.execute, $transaction: mocks.transaction,
    movieNightPoll: { create: mocks.create },
  },
}));
vi.mock("./tmdb-watch-providers", () => ({ getWatchAvailability: mocks.availability }));
vi.mock("./tmdb", () => ({ getListItemDetails: mocks.details }));

const input = { country: "IN" as const, filmIds: [1, 2, 3], title: null };
const address = "192.0.2.19";

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("TMDB_API_KEY", "fixture-secret");
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-20T12:05:00Z"));
  mocks.query.mockResolvedValue([{ count: 1 }]);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

it("limits the client before any provider requests and fails closed on counter errors", async () => {
  mocks.query.mockResolvedValueOnce([]);
  expect(await createPoll(input, address)).toEqual({ status: "limited" });
  mocks.query.mockRejectedValueOnce(new Error("database down"));
  await expect(createPoll(input, address)).rejects.toThrow("database down");
  expect(mocks.availability).not.toHaveBeenCalled();
  expect(mocks.create).not.toHaveBeenCalled();
});

it("rotates the hashed client key by window and does not charge the global budget for unconfirmed shortlists", async () => {
  mocks.availability.mockResolvedValue({ status: "unavailable", link: null });
  expect(await createPoll(input, address)).toEqual({ status: "not-enough" });
  await createPoll(input, address);
  vi.advanceTimersByTime(10 * 60_000);
  await createPoll(input, address);
  const keys = mocks.query.mock.calls.map(([, key]) => key);
  expect(keys).toHaveLength(3);
  expect(keys[0]).toMatch(/^poll:create-client:[0-9a-f]{64}:\d+$/);
  expect(keys[0]).toBe(keys[1]);
  expect(keys[0].split(":")[2]).not.toBe(keys[2].split(":")[2]);
  expect(mocks.create).not.toHaveBeenCalled();
});

function confirmAvailability() {
  mocks.availability.mockResolvedValue({
    status: "available", link: "https://www.themoviedb.org/movie/1/watch",
    subscription: [], free: [{ id: 1, name: "Provider" }], ads: [], rent: [], buy: [],
  });
  mocks.details.mockImplementation(async tmdbId => ({ tmdbId, title: "A film" }));
}

it("charges the global budget for a verified shortlist before writing the poll", async () => {
  confirmAvailability();
  mocks.query.mockResolvedValueOnce([{ count: 1 }]).mockResolvedValueOnce([]);
  expect(await createPoll(input, address)).toEqual({ status: "limited" });
  expect(mocks.query.mock.calls.map(([, key]) => key)).toEqual([
    expect.stringMatching(/^poll:create-client:/), expect.stringMatching(/^poll:create:\d+$/),
  ]);
  expect(mocks.create).not.toHaveBeenCalled();
});

it("uses only the global budget when there is no trusted address, and fails closed if it errors", async () => {
  confirmAvailability();
  for (let index = 0; index < 6; index++) {
    expect(await createPoll(input)).toMatchObject({ status: "created" });
  }
  expect(mocks.query.mock.calls.map(([, key]) => key)).toEqual(Array(6).fill(expect.stringMatching(/^poll:create:\d+$/)));
  mocks.query.mockRejectedValueOnce(new Error("database down"));
  await expect(createPoll(input)).rejects.toThrow("database down");
  expect(mocks.create).toHaveBeenCalledTimes(6);
});

it("charges unconfirmed addressless requests and stops work when the global budget is exhausted", async () => {
  mocks.availability.mockResolvedValue({ status: "unavailable", link: null });
  expect(await createPoll(input)).toEqual({ status: "not-enough" });
  expect(mocks.query).toHaveBeenCalledWith(expect.anything(), expect.stringMatching(/^poll:create:\d+$/), expect.any(Date), 40);
  expect(mocks.query.mock.invocationCallOrder[0]).toBeLessThan(mocks.execute.mock.invocationCallOrder[0]);
  expect(mocks.query.mock.invocationCallOrder[0]).toBeLessThan(mocks.availability.mock.invocationCallOrder[0]);
  mocks.execute.mockClear();
  mocks.availability.mockClear();
  mocks.query.mockResolvedValueOnce([]);
  expect(await createPoll(input)).toEqual({ status: "limited" });
  expect(mocks.execute).not.toHaveBeenCalled();
  expect(mocks.availability).not.toHaveBeenCalled();
});

it("locks only a poll whose expiry is later than the same UTC instant used for reads", async () => {
  mocks.query.mockResolvedValueOnce([{ count: 2 }]);
  const lock = vi.fn().mockResolvedValue([]);
  mocks.transaction.mockImplementation(callback => callback({ $queryRaw: lock }));
  expect(await setPollVote("poll-id", 1, "voter", "UPVOTE")).toBe("missing");
  expect(lock).toHaveBeenCalledWith(expect.anything(), "poll-id", new Date("2026-12-20T12:05:00Z"));
});
