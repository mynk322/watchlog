import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { rateLimit } from "@/lib/rate-limit";
import { getCredits, getPersonMovieCredits } from "@/lib/tmdb";
import { GET } from "./route";

vi.mock("@/lib/tmdb", () => ({ getCredits: vi.fn(), getPersonMovieCredits: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn().mockResolvedValue({ allowed: true }) }));

const get = (query: string) => GET(new Request(`https://watchlog.test/api/discovery/filmography?${query}`));
beforeEach(() => vi.stubEnv("TMDB_API_KEY", ""));
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

it("rejects malformed requests", async () => {
  for (const query of ["", "film=0", "film=../1", "person=525", "person=525&role=writer", "person=abc&role=actor"]) {
    expect((await get(query)).status).toBe(400);
  }
});

it("serves bundled filmographies to guests without a TMDB key", async () => {
  const { featured } = await (await get("featured=1")).json();
  const nolan = featured.find((item: { person: { id: number } }) => item.person.id === 525);
  const response = await get("person=525&role=director");
  expect(response.headers.get("Cache-Control")).toContain("s-maxage=86400");
  expect((await response.json()).films.map((film: { tmdbId: number }) => film.tmdbId)).toEqual(nolan.filmIds);
  expect((await (await get(`film=${nolan.filmIds[0]}`)).json()).people).toContainEqual(expect.objectContaining({ id: 525, role: "director" }));
  expect((await get("person=999999999&role=actor")).status).toBe(404);
  expect(getPersonMovieCredits).not.toHaveBeenCalled();
  expect(getCredits).not.toHaveBeenCalled();
});

it("does not let a fallback for an unreachable TMDB be cached", async () => {
  vi.stubEnv("TMDB_API_KEY", "unit-test-placeholder");
  vi.mocked(getPersonMovieCredits).mockRejectedValueOnce(new Error("down"));
  const response = await get("person=525&role=director");
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
});

it("reuses a live lookup instead of asking TMDB twice", async () => {
  vi.stubEnv("TMDB_API_KEY", "unit-test-placeholder");
  vi.mocked(getCredits).mockResolvedValue({ directors: [{ id: 7, name: "A Director", profilePath: null }], cast: [] } as unknown as Awaited<ReturnType<typeof getCredits>>);
  await get("film=4242");
  expect((await (await get("film=4242")).json()).people).toEqual([{ id: 7, name: "A Director", profilePath: null, role: "director" }]);
  expect(getCredits).toHaveBeenCalledTimes(1);
});

it("throttles public lookups before using upstream capacity", async () => {
  vi.stubEnv("TMDB_API_KEY", "unit-test-placeholder");
  vi.stubEnv("DATABASE_URL", "unused-fixture");
  vi.mocked(rateLimit).mockResolvedValueOnce({ allowed: false, remaining: 0, resetAt: Date.now() + 600_000 });
  const response = await get("film=99");
  expect(response.status).toBe(429);
  expect(response.headers.get("Retry-After")).toBe("600");
  expect(getCredits).not.toHaveBeenCalled();
});
