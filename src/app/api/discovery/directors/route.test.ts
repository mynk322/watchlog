import { afterEach, expect, it, vi } from "vitest";
import { getCredits } from "@/lib/tmdb";
import { GET } from "./route";

vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn() }));
vi.mock("@/lib/tmdb", () => ({ getCredits: vi.fn() }));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

const request = (ids: string) => new Request(`https://watchlog.test/api/discovery/directors?ids=${ids}`);

it("returns directors for a guest, leaving failed lookups unknown and uncached", async () => {
  vi.stubEnv("TMDB_API_KEY", "unit-test-placeholder");
  vi.stubEnv("DATABASE_URL", "");
  vi.mocked(getCredits)
    .mockResolvedValueOnce({ cast: [], directors: [{ id: 1, name: "A Director", role: "Director", profilePath: null }] })
    .mockResolvedValueOnce({ cast: [], directors: [] });
  const response = await GET(request("11,12"));
  expect(await response.json()).toEqual({ directors: { "11": ["A Director"] } });
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(getCredits).toHaveBeenCalledWith(11, "movie", Infinity);
});

it("degrades without configuration and rejects bad or oversized requests without upstream calls", async () => {
  vi.stubEnv("TMDB_API_KEY", "");
  expect(await (await GET(request("11"))).json()).toEqual({ directors: {} });
  expect((await GET(request("../tv/15"))).status).toBe(400);
  expect((await GET(request(Array(21).fill("11").join(",")))).status).toBe(400);
  expect(getCredits).not.toHaveBeenCalled();
});
