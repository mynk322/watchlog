import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { tasteSignal: { upsert:vi.fn(), deleteMany:vi.fn(), createMany:vi.fn(), findMany:vi.fn() } } }));
import { auth } from "@clerk/nextjs/server";
import { prisma } from "@/lib/prisma";
import { STARTER_CATALOG } from "@/lib/starter-catalog";
import { PUT, POST, DELETE } from "./route";

const movie = STARTER_CATALOG[0];
const request = (body: unknown) => new Request("http://localhost/api/discovery/feedback", { method:"POST", body:JSON.stringify(body), headers:{"Content-Type":"application/json"} });
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(auth).mockResolvedValue({ userId:"alice" } as Awaited<ReturnType<typeof auth>>);
  vi.mocked(prisma.tasteSignal.findMany).mockResolvedValue([]);
});

it("requires authentication on every write", async () => {
  vi.mocked(auth).mockResolvedValue({ userId:null } as Awaited<ReturnType<typeof auth>>);
  for (const handler of [PUT,POST,DELETE]) expect((await handler(request({ movie,action:"love" }))).status).toBe(401);
  expect(prisma.tasteSignal.upsert).not.toHaveBeenCalled();
});
it("rejects a request from a stale account view after an account switch", async () => {
  expect((await PUT(request({ movie,action:"love",expectedUserId:"bob" }))).status).toBe(409);
  expect(prisma.tasteSignal.upsert).not.toHaveBeenCalled();
});
it("scopes feedback to the authenticated user, not a supplied identity", async () => {
  expect((await PUT(request({ movie,action:"love",userId:"bob" }))).status).toBe(200);
  expect(prisma.tasteSignal.upsert).toHaveBeenCalledWith(expect.objectContaining({ where:{ userId_tmdbId_mediaType:{ userId:"alice",tmdbId:movie.tmdbId,mediaType:movie.mediaType } } }));
});
it("rejects unknown actions and invalid movie identities before writing", async () => {
  expect((await PUT(request({ movie,action:"skip-as-dislike" }))).status).toBe(400);
  expect((await PUT(request({ movie:{...movie,tmdbId:-1},action:"love" }))).status).toBe(400);
  expect(prisma.tasteSignal.upsert).not.toHaveBeenCalled();
});
it("merges guest choices without overwriting existing account feedback", async () => {
  expect((await POST(request({ entries:[{movie,action:"save"}] }))).status).toBe(200);
  expect(prisma.tasteSignal.createMany).toHaveBeenCalledWith(expect.objectContaining({ skipDuplicates:true,data:[expect.objectContaining({userId:"alice",action:"save"})] }));
});
it("restores only the current user's preference, without deleting a historical Title", async () => {
  expect((await DELETE(request({tmdbId:movie.tmdbId,mediaType:movie.mediaType,userId:"bob"}))).status).toBe(200);
  expect(prisma.tasteSignal.deleteMany).toHaveBeenCalledWith({where:{userId:"alice",tmdbId:movie.tmdbId,mediaType:movie.mediaType}});
});
