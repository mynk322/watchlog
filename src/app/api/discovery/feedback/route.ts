import { auth } from "@clerk/nextjs/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { isTasteAction, parseDiscoveryMovie, parseTasteEntry } from "@/lib/discovery-validation";
import { parseWatchLog, watchAction } from "@/lib/watch-log";
import { movieKey } from "@/lib/discovery-types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const jsonMovie = (movie: object) => JSON.parse(JSON.stringify(movie)) as Prisma.InputJsonValue;

// All keys are scoped to the authenticated user; user IDs from request bodies are never used.
export async function PUT(request: Request) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (body?.expectedUserId && body.expectedUserId !== userId) return Response.json({ error:"Account changed. Refresh and retry." }, { status:409 });
  const movie = parseDiscoveryMovie(body?.movie);
  if (!movie || !isTasteAction(body?.action)) return Response.json({ error: "A valid movie and taste action are required." }, { status: 400 });
  const log = parseWatchLog(body.watchLog);
  if (body.watchLog != null && (!log || watchAction(log.reaction) !== body.action || Date.parse(log.loggedAt) > Date.now() + 60_000)) return Response.json({ error: "A valid watched reaction and note (up to 180 characters) are required." }, { status: 400 });
  const watchLog = log ? jsonMovie(log) : Prisma.DbNull;
  const { tmdbId, mediaType } = movie;
  let signal;
  if (body.onlyIfNewer === true) {
    const time = typeof body.updatedAt === "string" ? Date.parse(body.updatedAt) : NaN;
    if (!Number.isFinite(time) || time > Date.now() + 60_000) return Response.json({ error:"A valid choice timestamp is required for device sync." },{status:400});
    const updatedAt = new Date(time);
    const data = {userId,tmdbId,mediaType,action:body.action,movie:jsonMovie(movie),watchLog,updatedAt};
    // Both operations are conditional in the database: concurrent device edits cannot be overwritten by a stale retry.
    await prisma.tasteSignal.createMany({data:[data],skipDuplicates:true});
    await prisma.tasteSignal.updateMany({where:{userId,tmdbId,mediaType,updatedAt:{lt:updatedAt}},data});
    signal = await prisma.tasteSignal.findUnique({where:{userId_tmdbId_mediaType:{userId,tmdbId,mediaType}}});
  } else signal = await prisma.tasteSignal.upsert({
    where: { userId_tmdbId_mediaType: { userId, tmdbId, mediaType } },
    create: { userId, tmdbId, mediaType, action: body.action, movie: jsonMovie(movie), watchLog },
    update: { action: body.action, movie: jsonMovie(movie), watchLog },
  });
  return Response.json({ ok: true, entry:signal ? {movie:signal.movie,action:signal.action,watchLog:signal.watchLog,updatedAt:signal.updatedAt.toISOString()} : undefined });
}

export async function PATCH(request: Request) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (body?.expectedUserId && body.expectedUserId !== userId) return Response.json({ error:"Account changed. Refresh and retry." }, { status:409 });
  const { tmdbId, runtime } = body ?? {};
  const time = typeof body?.updatedAt === "string" ? Date.parse(body.updatedAt) : NaN;
  if (!Number.isSafeInteger(tmdbId) || tmdbId < 1 || !Number.isInteger(runtime) || runtime < 1 || runtime >= 1500 || !Number.isFinite(time)) {
    return Response.json({ error: "A valid film runtime and choice timestamp are required." }, { status: 400 });
  }
  const identity = { userId, tmdbId, mediaType: "MOVIE" as const };
  const current = await prisma.tasteSignal.findUnique({ where: { userId_tmdbId_mediaType: identity } });
  const movie = parseDiscoveryMovie(current?.movie);
  if (!movie || movie.runtime || current?.action !== "save" || current.updatedAt.getTime() !== time) {
    return Response.json({ updated: false });
  }
  const updatedAt = current.updatedAt;
  const original = current.movie as object;
  const { count } = await prisma.tasteSignal.updateMany({
    where: { ...identity, action: "save", updatedAt, movie: { equals: jsonMovie(original) } },
    data: { movie: jsonMovie({ ...original, runtime }), updatedAt },
  });
  return Response.json({ updated: count === 1 });
}

export async function DELETE(request: Request) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (body?.expectedUserId && body.expectedUserId !== userId) return Response.json({ error:"Account changed. Refresh and retry." }, { status:409 });
  if (!Number.isSafeInteger(body?.tmdbId) || body.tmdbId < 1 || !["MOVIE", "TV"].includes(body?.mediaType)) return Response.json({ error: "A valid title is required." }, { status: 400 });
  const identity = { userId, tmdbId: body.tmdbId, mediaType: body.mediaType };
  if (body.ifSavedAt === undefined) {
    await prisma.tasteSignal.deleteMany({ where: identity });
    return Response.json({ ok: true });
  }
  const time = typeof body.ifSavedAt === "string" ? Date.parse(body.ifSavedAt) : NaN;
  if (!Number.isFinite(time)) return Response.json({ error: "A valid save timestamp is required." }, { status: 400 });
  // Undoing a save must not delete a rating or diary entry made since, on any device.
  const { count } = await prisma.tasteSignal.deleteMany({ where: { ...identity, action: "save", updatedAt: new Date(time) } });
  if (count) return Response.json({ ok: true });
  const current = await prisma.tasteSignal.findUnique({ where: { userId_tmdbId_mediaType: identity } });
  return Response.json({ ok: true, entry: current ? { movie: current.movie, action: current.action, watchLog: current.watchLog, updatedAt: current.updatedAt.toISOString() } : undefined });
}

// Merge a guest's choices on signup, without overwriting existing account feedback or Title rows.
export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (body?.expectedUserId && body.expectedUserId !== userId) return Response.json({ error:"Account changed. Refresh and retry." }, { status:409 });
  if (!Array.isArray(body?.entries) || body.entries.length > 500) return Response.json({ error: "Up to 500 guest choices may be merged at once." }, { status: 400 });
  const entries = body.entries.map(parseTasteEntry);
  if (entries.some((e: unknown) => !e)) return Response.json({ error: "Invalid guest choices." }, { status: 400 });
  const batch = {
    data: entries.map((e: NonNullable<ReturnType<typeof parseTasteEntry>>) => ({ userId, tmdbId: e.movie.tmdbId, mediaType: e.movie.mediaType, action: e.action, movie: jsonMovie(e.movie), ...(e.watchLog ? { watchLog: jsonMovie(e.watchLog) } : {}), ...(Date.parse(e.updatedAt) <= Date.now() + 60_000 ? { updatedAt: new Date(e.updatedAt) } : {}) })),
    skipDuplicates: true,
  };
  // Bulk saves need to know which rows are new, so they neither mask nor undo an existing choice.
  let created: string[] | undefined;
  if (body.reportCreated === true) created = (await prisma.tasteSignal.createManyAndReturn({ ...batch, select: { tmdbId: true, mediaType: true } })).map(movieKey);
  else await prisma.tasteSignal.createMany(batch);
  const signals = await prisma.tasteSignal.findMany({ where: { userId }, orderBy: { updatedAt: "desc" } });
  return Response.json({ created, entries: signals.map(s => ({ movie: s.movie, action: s.action, watchLog: s.watchLog, updatedAt: s.updatedAt.toISOString() })) });
}
