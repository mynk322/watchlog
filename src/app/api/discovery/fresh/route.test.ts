import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { GET } from "./route";

const call = (country: string) => GET(new Request(`http://localhost/api/discovery/fresh?country=${country}`));

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("GET /api/discovery/fresh", () => {
  it("rejects unknown countries and stays empty without a TMDB key", async () => {
    vi.stubEnv("TMDB_API_KEY", "");
    expect((await call("zz")).status).toBe(400);
    expect(await (await call("IN")).json()).toEqual({ movies: [] });
  });
  it("returns this week's digital releases once per country and does not cache failures", async () => {
    vi.stubEnv("TMDB_API_KEY", "test");
    vi.stubEnv("DATABASE_URL", "");
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response("", { status: 500 }))
      .mockImplementation(async () => Response.json({ results: [
        { id: 9, title: "Drop", poster_path: "/a.jpg", genre_ids: [], vote_average: 7, overview: "" },
        { id: 10, title: "No poster", poster_path: null },
      ] }));
    vi.stubGlobal("fetch", fetcher);
    expect((await call("US")).status).toBe(503);
    const body = await (await call("US")).json();
    expect(body.movies).toMatchObject([{ tmdbId: 9, mediaType: "MOVIE", title: "Drop" }]);
    expect(body.movies).toHaveLength(1);
    await call("US");
    expect(fetcher).toHaveBeenCalledTimes(2);
    const url = new URL(String(fetcher.mock.calls[1][0]));
    expect([url.searchParams.get("region"), url.searchParams.get("with_release_type")]).toEqual(["US", "4"]);
  });
});
