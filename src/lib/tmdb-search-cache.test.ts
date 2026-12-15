import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("./prisma", () => ({prisma:{searchCache:{findUnique:vi.fn(),upsert:vi.fn()}}}));
import { prisma } from "./prisma";
import { searchTitles } from "./tmdb";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("TMDB_API_KEY","unit-test-placeholder");
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json({results:[{id:999001,media_type:"movie",title:"A fresh horror film",genre_ids:[27],poster_path:null,backdrop_path:null}]})));
});
afterEach(() => {vi.unstubAllGlobals();vi.unstubAllEnvs();});

it("refreshes pre-discovery cached search rows so new favourites carry real genres",async () => {
  vi.mocked(prisma.searchCache.findUnique).mockResolvedValue({query:"horror",fetchedAt:new Date(),results:[{tmdbId:999001,title:"Old cached title"}]} as never);
  const results = await searchTitles("horror");
  expect(results[0].genres).toEqual(["Horror"]);
  expect(fetch).toHaveBeenCalledOnce();
  expect(prisma.searchCache.upsert).toHaveBeenCalledOnce();
});

it("keeps using current cache entries without making extra upstream requests",async () => {
  const cached = [{tmdbId:999001,title:"Current cached title",genres:["Horror"],runtime:null}];
  vi.mocked(prisma.searchCache.findUnique).mockResolvedValue({query:"horror",fetchedAt:new Date(),results:cached} as never);
  expect(await searchTitles("horror")).toEqual(cached);
  expect(fetch).not.toHaveBeenCalled();
});
