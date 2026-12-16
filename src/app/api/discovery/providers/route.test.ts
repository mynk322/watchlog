import { expect, it, vi } from "vitest";
import { getWatchAvailability, getWatchServices } from "@/lib/tmdb-watch-providers";
import { GET } from "./route";

vi.mock("@/lib/tmdb-watch-providers", () => ({ getWatchAvailability: vi.fn().mockResolvedValue({ status: "available" }), getWatchServices: vi.fn().mockResolvedValue({ status: "available", services: [] }) }));

it("allows read-only guest lookups with India as default", async () => {
  await GET(new Request("https://watchlog.test/api/discovery/providers"));
  expect(getWatchServices).toHaveBeenCalledWith("IN");
  const response = await GET(new Request("https://watchlog.test/api/discovery/providers?country=US&titles=11:MOVIE,22:TV,11:MOVIE"));
  expect(response.status).toBe(200);
  expect(Object.keys((await response.json()).items)).toEqual(["11:MOVIE", "22:TV"]);
  expect(getWatchAvailability).toHaveBeenCalledWith(11, "MOVIE", "US");
  expect(getWatchAvailability).toHaveBeenCalledWith(22, "TV", "US");
});

it("rejects unknown countries, invalid title paths, and oversized batches before calling TMDB", async () => {
  const calls = vi.mocked(getWatchAvailability).mock.calls.length;
  for (const query of ["country=ZZ", "country=__proto__", "titles=../123:MOVIE", "titles=0:MOVIE", "titles=1:person", `titles=${Array.from({ length: 21 }, (_, i) => `${i + 1}:MOVIE`).join(",")}`]) {
    expect((await GET(new Request(`https://watchlog.test/api/discovery/providers?${query}`))).status).toBe(400);
  }
  expect(getWatchAvailability).toHaveBeenCalledTimes(calls);
});
