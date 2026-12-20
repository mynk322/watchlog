import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { createPoll } from "@/lib/movie-night-poll-store";
import { POST } from "./route";

vi.mock("@/lib/movie-night-poll-store", () => ({ createPoll: vi.fn() }));

const body = JSON.stringify({ country: "IN", filmIds: [1, 2, 3] });
const request = (payload = body, origin = "https://watchlog.test") => new NextRequest("https://watchlog.test/api/movie-night-polls", {
  method: "POST", body: payload, headers: { "Content-Type": "application/json", Origin: origin },
});

function configured() {
  vi.stubEnv("DATABASE_URL", "fixture");
  vi.stubEnv("TMDB_API_KEY", "fixture");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

it("degrades without DB configuration and rejects cross-origin or oversized writes before storage", async () => {
  configured();
  expect((await POST(request(body, "https://elsewhere.test"))).status).toBe(403);
  expect((await POST(request(body.padEnd(1025)))).status).toBe(400);
  vi.stubEnv("DATABASE_URL", "");
  expect((await POST(request())).status).toBe(503);
  expect(createPoll).not.toHaveBeenCalled();
});

it("rejects creation when availability is insufficient, budgets are exhausted, or the database errors", async () => {
  configured();
  vi.mocked(createPoll).mockResolvedValueOnce({ status: "not-enough" })
    .mockResolvedValueOnce({ status: "limited" })
    .mockRejectedValueOnce(new Error("storage unavailable"));
  expect((await POST(request())).status).toBe(422);
  expect((await POST(request())).status).toBe(429);
  expect((await POST(request())).status).toBe(503);
});

it("uses only the Vercel-provided client address when hosted on Vercel", async () => {
  configured();
  vi.mocked(createPoll).mockResolvedValue({ status: "limited" });
  const forwarded = () => {
    const input = request();
    input.headers.set("x-vercel-forwarded-for", "192.0.2.19");
    input.headers.set("x-forwarded-for", "192.0.2.20");
    return input;
  };
  vi.stubEnv("VERCEL", "");
  await POST(forwarded());
  expect(createPoll).toHaveBeenLastCalledWith(expect.anything(), "unknown");
  vi.stubEnv("VERCEL", "1");
  await POST(forwarded());
  expect(createPoll).toHaveBeenLastCalledWith(expect.anything(), "192.0.2.19");
});
