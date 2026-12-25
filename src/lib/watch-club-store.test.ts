import { createHmac } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { createClub, mutateClub } from "./watch-club-store";

const mocks = vi.hoisted(() => ({ budget: vi.fn(), create: vi.fn(), transaction: vi.fn() }));
vi.mock("./movie-night-poll-store", () => ({ takePollBudget: mocks.budget }));
vi.mock("./prisma", () => ({ prisma: { $transaction: mocks.transaction, watchClub: { create: mocks.create } } }));

afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });

it("checks the hashed client budget before the global quota without requiring a TMDB key", async () => {
  const now = 1_000_000;
  const window = 600_000;
  const address = "192.0.2.1";
  const input = { name: "Club", displayName: "Sam" };
  const token = "b".repeat(64);
  vi.stubEnv("TMDB_API_KEY", "");
  vi.stubEnv("DATABASE_URL", "db-fixture");
  const clock = vi.spyOn(Date, "now").mockReturnValue(now);
  try {
    const bucket = createHmac("sha256", "db-fixture").update(`club-create:1:${address}`).digest("hex");
    mocks.budget.mockResolvedValueOnce(0);
    expect(await createClub(input, token, address)).toBeNull();
    expect(mocks.budget).toHaveBeenCalledExactlyOnceWith(`club:create-client:${bucket}`, 5, window, expect.anything(), now);
    mocks.budget.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    expect(await createClub(input, token, address)).toBeNull();
    expect(mocks.budget).toHaveBeenLastCalledWith("club:create", 20, window, expect.anything());
    expect(mocks.create).not.toHaveBeenCalled();
  } finally { clock.mockRestore(); }
});

it("filters stale queue removals by unwatched status in the database", async () => {
  const remove = vi.fn().mockResolvedValue({ count: 0 });
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([{ id: "club" }]),
    watchClubMember: { findUnique: vi.fn().mockResolvedValue({ displayName: "Sam" }) },
    watchClubFilm: { deleteMany: remove },
  };
  mocks.transaction.mockImplementation(operation => operation(tx));
  mocks.budget.mockResolvedValue(1);
  expect(await mutateClub("club", "b".repeat(64), { type: "remove_film", tmdbId: 1 })).toBe("saved");
  expect(tx.$queryRaw.mock.calls[0][0].join("")).toContain("FOR UPDATE");
  expect(remove).toHaveBeenCalledExactlyOnceWith({ where: { clubId: "club", tmdbId: 1, watchedAt: null } });
});
