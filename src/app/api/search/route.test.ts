import { describe, it, expect, afterEach, beforeEach, vi, type Mock } from "vitest";

vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("@/lib/tmdb", () => ({ searchTitles: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { title: { findMany: vi.fn() } } }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn() }));

import { auth } from "@clerk/nextjs/server";
import { searchTitles } from "@/lib/tmdb";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { GET } from "./route";

const authMock = auth as unknown as Mock;
const searchMock = searchTitles as unknown as Mock;
const titleMock = prisma.title as unknown as Record<string, Mock>;
const rateLimitMock = rateLimit as unknown as Mock;

function req(qs: string, ip = "1.2.3.4") {
  return {
    headers: { get: (h: string) => (h === "x-forwarded-for" ? ip : null) },
    nextUrl: { searchParams: new URLSearchParams(qs) },
  } as unknown as Parameters<typeof GET>[0];
}

const TMDB_RESULT = {
  tmdbId: 155,
  mediaType: "movie",
  title: "The Dark Knight",
  releaseYear: 2008,
  posterUrl: "/p.jpg",
  backdropUrl: "/b.jpg",
  overview: "Batman",
  voteAverage: 8.5,
  popularity: 99,
  genres: ["Action"],
  runtime: 152,
  originalLanguage: "en",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("DATABASE_URL", "configured");
  searchMock.mockResolvedValue([TMDB_RESULT]);
  rateLimitMock.mockResolvedValue({ allowed: true, remaining: 9, resetAt: 0 }); // under the limit by default
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET /api/search", () => {
  it("supports optional import lookup without an account or database", async () => {
    vi.stubEnv("DATABASE_URL", undefined);
    try {
      const res = await GET(req("q=The+Dark+Knight&year=2008&import=1"));
      await expect(res.json()).resolves.toMatchObject({ results: [{ tmdbId: 155, alreadyAdded: null }] });
      expect(searchMock).toHaveBeenCalledWith("The Dark Knight", { year: 2008, cache: false });
      expect(authMock).not.toHaveBeenCalled();
      expect(rateLimitMock).not.toHaveBeenCalled();
      expect(titleMock.findMany).not.toHaveBeenCalled();
    } finally { vi.unstubAllEnvs(); }
  });

  it("stops import lookup at the guest limit or if upstream search throws", async () => {
    vi.stubEnv("DATABASE_URL", "configured");
    try {
      rateLimitMock.mockResolvedValueOnce({ allowed: false, remaining: 0, resetAt: 0 });
      expect((await GET(req("q=Batman&import=1"))).status).toBe(429);
      expect(searchMock).not.toHaveBeenCalled();
      searchMock.mockRejectedValueOnce(new Error("Upstream unavailable"));
      expect((await GET(req("q=Batman&import=1"))).status).toBe(503);
    } finally { vi.unstubAllEnvs(); }
  });

  it("limits anonymous preview lookups per IP, resetting the counter in the next window", async () => {
    vi.stubEnv("DATABASE_URL", undefined);
    const now = vi.spyOn(Date, "now").mockReturnValue(1_200_000);
    const guestRequest = req("q=Batman&import=1");
    for (let i = 0; i < 10; i++) expect((await GET(guestRequest)).status).toBe(200);
    const blocked = await GET(guestRequest);
    expect(blocked.status).toBe(429);
    await expect(blocked.json()).resolves.toMatchObject({ limited: true });
    expect(searchMock).toHaveBeenCalledTimes(10);
    expect((await GET(req("q=Batman&import=1", "2.3.4.5"))).status).toBe(200);
    now.mockReturnValue(1_800_000);
    expect((await GET(guestRequest)).status).toBe(200);
    expect(rateLimitMock).not.toHaveBeenCalled();
  });

  it("returns results for a logged-out visitor without touching the DB (alreadyAdded null)", async () => {
    authMock.mockResolvedValue({ userId: null });
    const res = await GET(req("q=batman"));
    expect(res.status).toBe(200);
    const { results } = await res.json();
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ tmdbId: 155, mediaType: "MOVIE", alreadyAdded: null, genres: ["Action"], runtime: 152 });
    expect(results[0].originalLanguage).toBe("en");
    expect(titleMock.findMany).not.toHaveBeenCalled();
  });

  it("annotates already-added state from the user's collection when signed in", async () => {
    authMock.mockResolvedValue({ userId: "u1" });
    titleMock.findMany.mockResolvedValue([{ tmdbId: 155, mediaType: "MOVIE", status: "WATCHLIST" }]);
    const res = await GET(req("q=batman"));
    const { results } = await res.json();
    expect(results[0].alreadyAdded).toBe("WATCHLIST");
    expect(titleMock.findMany).toHaveBeenCalledTimes(1);
  });

  it("short-circuits an empty query", async () => {
    authMock.mockResolvedValue({ userId: null });
    const res = await GET(req("q="));
    await expect(res.json()).resolves.toEqual({ results: [] });
    expect(searchMock).not.toHaveBeenCalled();
  });

  it("429s a guest who exceeds the search limit, before searching", async () => {
    authMock.mockResolvedValue({ userId: null });
    rateLimitMock.mockResolvedValue({ allowed: false, remaining: 0, resetAt: 0 });
    const res = await GET(req("q=batman"));
    expect(res.status).toBe(429);
    await expect(res.json()).resolves.toMatchObject({ limited: true });
    expect(searchMock).not.toHaveBeenCalled();
  });

  it("rate-limits guests by IP but never signed-in users", async () => {
    authMock.mockResolvedValue({ userId: null });
    await GET(req("q=batman"));
    expect(rateLimitMock).toHaveBeenCalledWith("search:1.2.3.4", expect.any(Number), expect.any(Number));

    rateLimitMock.mockClear();
    authMock.mockResolvedValue({ userId: "u1" });
    titleMock.findMany.mockResolvedValue([]);
    await GET(req("q=batman"));
    expect(rateLimitMock).not.toHaveBeenCalled();
  });
});
