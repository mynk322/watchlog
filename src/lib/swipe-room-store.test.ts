import { beforeEach, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { createRoom, deleteRoom, joinRoom, readRoom, swipeRoom } from "./swipe-room-store";

const mocks = vi.hoisted(() => ({ budget: vi.fn(), query: vi.fn(), execute: vi.fn(), transaction: vi.fn(),
  create: vi.fn(), read: vi.fn(), remove: vi.fn(), update: vi.fn(), deck: vi.fn(),
  person: vi.fn(), people: vi.fn(), join: vi.fn(), film: vi.fn(), upsert: vi.fn(), likes: vi.fn() }));
vi.mock("./movie-night-poll-store", () => ({ takePollBudget: mocks.budget }));
vi.mock("./swipe-room-deck", () => ({ loadRoomDeck: mocks.deck }));
vi.mock("./prisma", () => ({ prisma: {
  $queryRaw: mocks.query, $executeRaw: mocks.execute, $transaction: mocks.transaction,
  swipeRoom: { create: mocks.create, findUnique: mocks.read, deleteMany: mocks.remove },
} }));
const token = "b".repeat(64);
const participantHash = createHash("sha256").update(token).digest("hex");
const tx = {
  $queryRaw: mocks.query,
  swipeRoom: { update: mocks.update },
  swipeRoomParticipant: { findUnique: mocks.person, count: mocks.people, create: mocks.join },
  swipeRoomFilm: { findUnique: mocks.film },
  swipeRoomSwipe: { upsert: mocks.upsert, count: mocks.likes },
};
beforeEach(() => {
  vi.resetAllMocks();
  mocks.budget.mockResolvedValue(2);
  mocks.transaction.mockImplementation(async operation => typeof operation === "function" ? operation(tx) : Promise.all(operation));
  mocks.query.mockResolvedValue([{ id: "room", matchId: null }]);
  mocks.person.mockResolvedValue({});
  mocks.film.mockResolvedValue({});
  mocks.likes.mockResolvedValue(1);
});

it("limits creation before calling TMDB and fails closed if the shared budget fails", async () => {
  mocks.budget.mockResolvedValueOnce(0);
  expect(await createRoom({ country: "IN", title: null })).toEqual({ status: "limited" });
  mocks.budget.mockRejectedValueOnce(new Error("db down"));
  await expect(createRoom({ country: "IN", title: null })).rejects.toThrow("db down");
  expect(mocks.deck).not.toHaveBeenCalled();
  expect(mocks.create).not.toHaveBeenCalled();
});

it("stores only a hash of the creator capability and a fixed ordered deck, with 24h expiry", async () => {
  mocks.deck.mockResolvedValue([{ tmdbId: 1 }, { tmdbId: 2 }, { tmdbId: 3 }]);
  const result = await createRoom({ country: "IN", title: "Test" });
  expect(result.status).toBe("created");
  if (result.status !== "created") throw new Error("creation failed");
  expect(result.id).toMatch(/^[a-f0-9]{32}$/);
  expect(result.deleteToken).toMatch(/^[a-f0-9]{64}$/);
  const data = mocks.create.mock.calls[0][0].data;
  expect(data.deleteTokenHash).toBe(createHash("sha256").update(result.deleteToken).digest("hex"));
  expect(data.expiresAt.getTime() - Date.now()).toBeGreaterThan(23.99 * 60 * 60_000);
  expect(data.films.create.map((film: { position: number }) => film.position)).toEqual([0, 1, 2]);
});

it("does not create a room from an unconfirmed or too-short deck", async () => {
  mocks.deck.mockResolvedValue([{ tmdbId: 1 }]);
  expect(await createRoom({ country: "IN", title: null })).toEqual({ status: "not-enough" });
  expect(mocks.create).not.toHaveBeenCalled();
});

it("keeps seed IDs out of room metadata and fails if any seed is unconfirmed", async () => {
  const seedIds = [40, 60, 50];
  const films = seedIds.map(tmdbId => ({ tmdbId }));
  mocks.deck.mockResolvedValueOnce(films.slice(1)).mockResolvedValueOnce(films);
  expect(await createRoom({ country: "IN", title: null, seedIds })).toEqual({ status: "not-enough" });
  expect(mocks.create).not.toHaveBeenCalled();
  expect((await createRoom({ country: "IN", title: null, seedIds })).status).toBe("created");
  expect(mocks.deck).toHaveBeenCalledWith("IN", seedIds);
  const data = mocks.create.mock.calls[0][0].data;
  expect(data).not.toHaveProperty("seedIds");
  expect(data.films.create).toEqual(films.map((film, position) => ({ ...film, position })));
});

it("locks the room and hashes the participant; a second like freezes the shared first match", async () => {
  expect(await swipeRoom("room", 278, token, true)).toBe("saved");
  expect(mocks.query.mock.calls[0][0].join("")).toContain("FOR UPDATE");
  expect(mocks.upsert).toHaveBeenCalledWith({
    where: { roomId_tmdbId_participantHash: { roomId: "room", tmdbId: 278, participantHash } },
    create: { roomId: "room", tmdbId: 278, participantHash, liked: true }, update: {},
  });
  expect(mocks.update).not.toHaveBeenCalled();
  mocks.likes.mockResolvedValueOnce(2);
  expect(await swipeRoom("room", 278, "c".repeat(64), true)).toBe("saved");
  expect(mocks.update).toHaveBeenCalledWith({ where: { id: "room" }, data: { matchId: 278 } });
  mocks.query.mockResolvedValueOnce([{ id: "room", matchId: 278 }]);
  mocks.upsert.mockClear();
  await swipeRoom("room", 13, token, true);
  expect(mocks.upsert).not.toHaveBeenCalled();
  expect(mocks.update).toHaveBeenCalledTimes(1);
});

it("never counts a pass, an outsider, or an expired/deleted room as a like", async () => {
  await swipeRoom("room", 278, token, false);
  expect(mocks.likes).not.toHaveBeenCalled();
  mocks.person.mockResolvedValueOnce(null);
  expect(await swipeRoom("room", 278, token, true)).toBe("join");
  mocks.query.mockResolvedValueOnce([]);
  expect(await swipeRoom("room", 278, token, true)).toBe("missing");
  expect(mocks.upsert).toHaveBeenCalledTimes(1);
  expect(mocks.update).not.toHaveBeenCalled();
});

it("caps participant rows under the same room lock and permits rejoining without adding anyone", async () => {
  expect(await joinRoom("room", token)).toBe("joined");
  expect(mocks.join).not.toHaveBeenCalled();
  mocks.person.mockResolvedValueOnce(null);
  mocks.people.mockResolvedValueOnce(20);
  expect(await joinRoom("room", token)).toBe("full");
  expect(mocks.join).not.toHaveBeenCalled();
});

it("returns only the current participant’s swipes, never participant hashes or other votes", async () => {
  mocks.read.mockResolvedValue({ title: "Test", country: "IN", expiresAt: new Date(), matchId: null,
    _count: { participants: 2 }, films: [], participants: [{ swipes: [{ tmdbId: 278, liked: true }] }] });
  expect(await readRoom("room", token)).toMatchObject({ people: 2, joined: true, choices: [{ tmdbId: 278, liked: true }] });
  const selection = mocks.read.mock.calls[0][0];
  expect(selection.select.participants.where).toEqual({ participantHash });
  expect(selection.where.expiresAt.gt).toBeInstanceOf(Date);
});

it("requires the creator’s hashed capability to delete the room and its cascade", async () => {
  mocks.remove.mockResolvedValueOnce({ count: 0 });
  expect(await deleteRoom("room", token)).toBe("missing");
  expect(mocks.remove).toHaveBeenCalledWith({ where: { id: "room", deleteTokenHash: participantHash } });
});
