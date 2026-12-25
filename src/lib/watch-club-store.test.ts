import { createHmac } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { createClub } from "./watch-club-store";

const mocks = vi.hoisted(() => ({ budget: vi.fn(), create: vi.fn() }));
vi.mock("./movie-night-poll-store", () => ({ takePollBudget: mocks.budget }));
vi.mock("./prisma", () => ({ prisma: { watchClub: { create: mocks.create } } }));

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
