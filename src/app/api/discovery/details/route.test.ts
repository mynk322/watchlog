import { afterEach, expect, it, vi } from "vitest";
import { rateLimit } from "@/lib/rate-limit";
import { getDetailExtras } from "@/lib/tmdb";
import { GET } from "./route";

vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn() }));
vi.mock("@/lib/tmdb", () => ({ getDetailExtras: vi.fn() }));

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

const request = new Request("https://watchlog.example/api/discovery/details?id=123&type=movie");
const empty = { trailerId: null, similar: [] };

it("rejects malformed IDs and unknown title types", async () => {
  for (const query of ["id=0&type=movie", "id=123&type=person"]) {
    expect((await GET(new Request(`https://watchlog.example/api/discovery/details?${query}`))).status).toBe(400);
  }
  expect(getDetailExtras).not.toHaveBeenCalled();
});

it("returns safe defaults without calling upstream or the DB in guest preview", async () => {
  vi.stubEnv("TMDB_API_KEY", undefined);
  const response = await GET(request);
  expect(await response.json()).toEqual(empty);
  expect(getDetailExtras).not.toHaveBeenCalled();
  expect(rateLimit).not.toHaveBeenCalled();
});

it("uses the shared rate limit before TMDB on account-enabled deployments", async () => {
  vi.stubEnv("TMDB_API_KEY", "unit-test-placeholder");
  vi.stubEnv("DATABASE_URL", "unused");
  vi.mocked(rateLimit).mockResolvedValue({ allowed: false, remaining: 0, resetAt: Date.now() + 30_000 });
  const response = await GET(request);
  expect(response.status).toBe(429);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(rateLimit).toHaveBeenCalledWith("film-details:unknown", 60, 600_000);
  expect(getDetailExtras).not.toHaveBeenCalled();
});

it("caches successful lookups but never caches temporary failures", async () => {
  vi.stubEnv("TMDB_API_KEY", "unit-test-placeholder");
  vi.stubEnv("DATABASE_URL", undefined);
  vi.mocked(getDetailExtras).mockResolvedValueOnce(empty).mockRejectedValueOnce(new Error());
  const success = await GET(request);
  expect(success.headers.get("Cache-Control")).toContain("s-maxage=86400");
  expect(getDetailExtras).toHaveBeenCalledWith(123, "movie");
  const failure = await GET(request);
  expect(failure.status).toBe(503);
  expect(failure.headers.get("Cache-Control")).toBe("no-store");
  expect(await failure.json()).toEqual(empty);
});
