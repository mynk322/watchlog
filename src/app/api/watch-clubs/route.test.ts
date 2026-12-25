import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createClub, deleteClub, joinClub, mutateClub, readClub } from "@/lib/watch-club-store";
import { POST } from "./route";
import { DELETE, GET, POST as join, PUT } from "./[id]/route";

const id = "a".repeat(32);
const memberToken = "b".repeat(64);
const deleteToken = "c".repeat(64);
const root = "https://watchlog.test";
const api = "/api/watch-clubs";
const context = { params: Promise.resolve({ id }) };
const createBody = { name: "Club", displayName: "Sam" };
const action = { type: "react", tmdbId: 1, kind: "LIKED" };
const state = { name: "Club", members: [], films: [], me: null, expiresAt: "2026-12-21T00:00:00.000Z" };

vi.mock("@/lib/watch-club-store", () => ({
  createClub: vi.fn(), deleteClub: vi.fn(), joinClub: vi.fn(), mutateClub: vi.fn(), readClub: vi.fn(),
  newClubToken: () => "b".repeat(64),
}));

function request(method: string, path: string, body?: object, headers?: Record<string, string>) {
  return new NextRequest(root + path, {
    method, body: body && JSON.stringify(body),
    headers: { Origin: root, ...(body && { "Content-Type": "application/json" }), ...headers },
  });
}

beforeEach(() => { vi.stubEnv("DATABASE_URL", "fixture"); });
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

it("sets a scoped private membership cookie on creation without exposing the member token", async () => {
  vi.mocked(createClub).mockResolvedValue({ id, deleteToken });
  const response = await POST(request("POST", api, createBody));
  expect(response.status).toBe(201);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(response.cookies.get("wl_club")).toMatchObject({ value: memberToken, httpOnly: true,
    path: `${api}/${id}`, sameSite: "strict", secure: true });
  expect(await response.json()).toEqual({ id, deleteToken });
  expect(createClub).toHaveBeenCalledWith(createBody, memberToken, undefined);
});

it("uses only a valid Vercel client address when hosted on Vercel", async () => {
  const input = (address: string) => request("POST", api, createBody, {
    "x-vercel-forwarded-for": address, "x-forwarded-for": "192.0.2.2",
  });
  vi.mocked(createClub).mockResolvedValue(null);
  vi.stubEnv("VERCEL", "");
  await POST(input("192.0.2.1"));
  expect(createClub).toHaveBeenLastCalledWith(createBody, memberToken, undefined);
  vi.stubEnv("VERCEL", "1");
  expect((await POST(input("192.0.2.1"))).status).toBe(429);
  expect(createClub).toHaveBeenLastCalledWith(createBody, memberToken, "192.0.2.1");
  await POST(input("192.0.2.1, 192.0.2.2"));
  expect(createClub).toHaveBeenLastCalledWith(createBody, memberToken, undefined);
});

it("rejects invalid, cross-origin and unconfigured create requests before touching storage", async () => {
  expect((await POST(request("POST", api, {}))).status).toBe(400);
  expect((await POST(request("POST", api, createBody, { Origin: "https://elsewhere.test" }))).status).toBe(403);
  vi.stubEnv("DATABASE_URL", "");
  expect((await POST(request("POST", api, createBody))).status).toBe(503);
  expect(createClub).not.toHaveBeenCalled();
});

it("varies reads by cookie for viewers, members and missing clubs", async () => {
  vi.mocked(readClub).mockResolvedValueOnce(state).mockResolvedValueOnce(null).mockResolvedValueOnce("limited");
  const path = `${api}/${id}`;
  const response = await GET(request("GET", path), context);
  expect(response.headers.get("Vary")).toBe("Cookie");
  expect(await response.json()).toEqual(state);
  expect(readClub).toHaveBeenLastCalledWith(id, undefined);
  const missing = await GET(request("GET", path, undefined, { Cookie: `wl_club=${memberToken}` }), context);
  expect(missing.headers.get("Vary")).toBe("Cookie");
  expect(missing.status).toBe(404);
  expect(readClub).toHaveBeenLastCalledWith(id, memberToken);
  expect((await GET(request("GET", path), context)).status).toBe(429);
});

it("sets a join cookie for new members and reports full clubs", async () => {
  vi.mocked(joinClub).mockResolvedValueOnce("joined").mockResolvedValueOnce("full");
  const input = () => request("POST", `${api}/${id}`, { displayName: "Alex" });
  const response = await join(input(), context);
  expect(response.cookies.get("wl_club")?.value).toBe(memberToken);
  expect(joinClub).toHaveBeenCalledWith(id, memberToken, "Alex");
  expect((await join(input(), context)).status).toBe(409);
});

it("requires a member cookie for mutations and maps unavailable actions to errors", async () => {
  const path = `${api}/${id}`;
  expect((await PUT(request("PUT", path, action), context)).status).toBe(403);
  expect(mutateClub).not.toHaveBeenCalled();
  vi.mocked(mutateClub).mockResolvedValueOnce("saved").mockResolvedValueOnce("unwatched");
  const input = () => request("PUT", path, action, { Cookie: `wl_club=${memberToken}` });
  expect((await PUT(input(), context)).status).toBe(200);
  expect(mutateClub).toHaveBeenCalledWith(id, memberToken, action);
  expect((await PUT(input(), context)).status).toBe(409);
});

it("requires the club deletion bearer token", async () => {
  const path = `${api}/${id}`;
  expect((await DELETE(request("DELETE", path, undefined, { Cookie: `wl_club=${memberToken}` }), context)).status).toBe(404);
  expect(deleteClub).not.toHaveBeenCalled();
  vi.mocked(deleteClub).mockResolvedValue("deleted");
  expect((await DELETE(request("DELETE", path, undefined, { Authorization: `Bearer ${deleteToken}` }), context)).status).toBe(200);
  expect(deleteClub).toHaveBeenCalledWith(id, deleteToken);
});
