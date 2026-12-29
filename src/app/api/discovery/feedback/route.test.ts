import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { tasteSignal: { upsert:vi.fn(), updateMany:vi.fn(), findUnique:vi.fn(), deleteMany:vi.fn(), createMany:vi.fn(), createManyAndReturn:vi.fn(), findMany:vi.fn() } } }));
import { auth } from "@clerk/nextjs/server";
import { prisma } from "@/lib/prisma";
import { STARTER_CATALOG } from "@/lib/starter-catalog";
import { PUT, POST, PATCH, DELETE } from "./route";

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
  expect((await PATCH(request({}))).status).toBe(401);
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
it("uses atomic timestamp conditions for offline retries and returns the newer account choice", async () => {
  const newer = new Date("2026-12-02T12:00:00Z");
  vi.mocked(prisma.tasteSignal.findUnique).mockResolvedValue({movie,action:"dislike",updatedAt:newer} as never);
  const res = await PUT(request({movie,action:"love",onlyIfNewer:true,updatedAt:"2026-12-01T12:00:00Z"}));
  expect(res.status).toBe(200);
  expect(prisma.tasteSignal.upsert).not.toHaveBeenCalled();
  expect(prisma.tasteSignal.createMany).toHaveBeenCalledWith(expect.objectContaining({skipDuplicates:true}));
  expect(prisma.tasteSignal.updateMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({userId:"alice",updatedAt:{lt:new Date("2026-12-01T12:00:00Z")}})}));
  expect((await res.json()).entry.action).toBe("dislike");
});
it("rejects unknown actions and invalid movie identities before writing", async () => {
  expect((await PUT(request({ movie,action:"skip-as-dislike" }))).status).toBe(400);
  expect((await PUT(request({ movie:{...movie,tmdbId:-1},action:"love" }))).status).toBe(400);
  expect(prisma.tasteSignal.upsert).not.toHaveBeenCalled();
});
it("backfills only runtime on the authenticated account's exact saved version", async () => {
  const unknown = { ...movie, runtime: null };
  const updatedAt = new Date("2026-12-02T12:00:00Z");
  vi.mocked(prisma.tasteSignal.findUnique).mockResolvedValue({ movie: unknown, action: "save", updatedAt } as never);
  vi.mocked(prisma.tasteSignal.updateMany).mockResolvedValue({ count: 1 });
  const patch = { tmdbId: movie.tmdbId, runtime: 105, updatedAt: updatedAt.toISOString() };
  expect(await (await PATCH(request(patch))).json()).toEqual({ updated: true });
  expect(prisma.tasteSignal.updateMany).toHaveBeenCalledWith({
    where: { userId: "alice", tmdbId: movie.tmdbId, mediaType: "MOVIE", action: "save", updatedAt, movie: { equals: unknown } },
    data: { movie: { ...unknown, runtime: 105 }, updatedAt },
  });
  expect(await (await PATCH(request({ ...patch, updatedAt: "2026-12-01T12:00:00Z" }))).json()).toEqual({ updated: false });
  expect(prisma.tasteSignal.updateMany).toHaveBeenCalledTimes(1);
});
it("merges guest choices without overwriting existing account feedback", async () => {
  expect((await POST(request({ entries:[{movie,action:"save"}] }))).status).toBe(200);
  expect(prisma.tasteSignal.createMany).toHaveBeenCalledWith(expect.objectContaining({ skipDuplicates:true,data:[expect.objectContaining({userId:"alice",action:"save"})] }));
});
it("restores only the current user's preference, without deleting a historical Title", async () => {
  expect((await DELETE(request({tmdbId:movie.tmdbId,mediaType:movie.mediaType,userId:"bob"}))).status).toBe(200);
  expect(prisma.tasteSignal.deleteMany).toHaveBeenCalledWith({where:{userId:"alice",tmdbId:movie.tmdbId,mediaType:movie.mediaType}});
});

it("persists the diary with the existing signal and returns it for reload", async () => {
  const watchLog = { reaction:"liked", note:"Worth the evening", loggedAt:"2026-12-01T12:00:00.000Z" };
  vi.mocked(prisma.tasteSignal.upsert).mockResolvedValue({movie,action:"love",watchLog,updatedAt:new Date()} as never);
  const response = await PUT(request({movie,action:"love",watchLog}));
  expect(response.status).toBe(200);
  expect((await response.json()).entry.watchLog).toEqual(watchLog);
  expect(prisma.tasteSignal.upsert).toHaveBeenCalledWith(expect.objectContaining({update:expect.objectContaining({watchLog})}));
});

it("rejects invalid diary data and reactions inconsistent with the taste signal", async () => {
  const watchLog = { reaction:"liked", note:"", loggedAt:"2026-12-01T12:00:00Z" };
  expect((await PUT(request({movie,action:"pass",watchLog}))).status).toBe(400);
  expect((await PUT(request({movie,action:"love",watchLog:{...watchLog,note:"x".repeat(181)}}))).status).toBe(400);
  expect(prisma.tasteSignal.upsert).not.toHaveBeenCalled();
});

it("retains a guest's original diary date and note on signup", async () => {
  const watchLog = { reaction:"meh", note:"A quiet watch", loggedAt:"2026-12-01T12:00:00.000Z" };
  await POST(request({entries:[{movie,action:"seen",watchLog}]}));
  expect(prisma.tasteSignal.createMany).toHaveBeenCalledWith(expect.objectContaining({data:[expect.objectContaining({watchLog})],skipDuplicates:true}));
});
it("reports which bulk saves were new so an existing rating is not treated as added", async () => {
  vi.mocked(prisma.tasteSignal.createManyAndReturn).mockResolvedValue([{ tmdbId:2, mediaType:"MOVIE" }] as never);
  const res = await POST(request({ reportCreated:true, entries:[{movie:{...movie,tmdbId:1},action:"save"},{movie:{...movie,tmdbId:2},action:"save"}] }));
  expect((await res.json()).created).toEqual(["2:MOVIE"]);
  expect(prisma.tasteSignal.createManyAndReturn).toHaveBeenCalledWith(expect.objectContaining({ skipDuplicates:true }));
});
it("undoes a bulk save only while it is unchanged, returning a newer diary entry", async () => {
  const savedAt = "2026-12-01T12:00:00.000Z";
  vi.mocked(prisma.tasteSignal.deleteMany).mockResolvedValue({ count:0 });
  vi.mocked(prisma.tasteSignal.findUnique).mockResolvedValue({movie,action:"love",updatedAt:new Date("2026-12-02T12:00:00Z")} as never);
  const res = await DELETE(request({tmdbId:movie.tmdbId,mediaType:movie.mediaType,ifSavedAt:savedAt}));
  expect(prisma.tasteSignal.deleteMany).toHaveBeenCalledWith({where:{userId:"alice",tmdbId:movie.tmdbId,mediaType:movie.mediaType,action:"save",updatedAt:new Date(savedAt)}});
  expect((await res.json()).entry.action).toBe("love");
  expect((await DELETE(request({tmdbId:movie.tmdbId,mediaType:movie.mediaType,ifSavedAt:"nope"}))).status).toBe(400);
  expect(prisma.tasteSignal.deleteMany).toHaveBeenCalledTimes(1);
});
it("keeps the original choice time when importing guest choices", async () => {
  await POST(request({ entries:[{ movie,action:"love",updatedAt:"2026-10-01T12:00:00.000Z" }, { movie:STARTER_CATALOG[1],action:"love",updatedAt:"" }] }));
  const [dated, undated] = vi.mocked(prisma.tasteSignal.createMany).mock.calls[0][0]!.data as { updatedAt?: Date }[];
  expect(dated.updatedAt).toEqual(new Date("2026-10-01T12:00:00Z"));
  expect(undated).not.toHaveProperty("updatedAt");
});
