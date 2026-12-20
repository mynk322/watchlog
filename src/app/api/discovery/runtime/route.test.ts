import { afterEach, expect, it, vi } from "vitest";
import { getListItemDetails } from "@/lib/tmdb";
import { GET } from "./route";

vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn() }));
vi.mock("@/lib/tmdb", () => ({ getListItemDetails: vi.fn().mockResolvedValue({ runtime: 105 }) }));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

const request = (id: string) => new Request(`https://watchlog.test/api/discovery/runtime?id=${id}`);

it("returns movie runtime for a guest without a database", async () => {
  vi.stubEnv("TMDB_API_KEY", "unit-test-placeholder");
  vi.stubEnv("DATABASE_URL", "");
  const response = await GET(request("354912"));
  expect(await response.json()).toEqual({ runtime: 105 });
  expect(getListItemDetails).toHaveBeenCalledWith(354912, "movie");
});

it("degrades without configuration and rejects non-movie IDs without upstream requests", async () => {
  vi.stubEnv("TMDB_API_KEY", "");
  expect(await (await GET(request("354912"))).json()).toEqual({ runtime: null });
  expect((await GET(request("../tv/15"))).status).toBe(400);
  expect(getListItemDetails).not.toHaveBeenCalled();
});
