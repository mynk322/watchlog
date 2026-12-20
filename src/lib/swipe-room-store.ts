import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { takePollBudget } from "./movie-night-poll-store";
import { prisma } from "./prisma";
import { loadRoomDeck } from "./swipe-room-deck";
import { ROOM_LIFETIME_MS, ROOM_MAX_PEOPLE, type parseRoomCreate, type RoomState } from "./swipe-room";
import { isWatchCountry } from "./watch-providers";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const MINUTE = 60_000;
export const newRoomToken = () => randomBytes(32).toString("hex");
const budget = (action: string, limit: number, window = MINUTE) => takePollBudget(`swipe:${action}`, limit, window);

async function cleanupExpired() {
  const now = new Date();
  await prisma.$transaction([
    prisma.$executeRaw`DELETE FROM "SwipeRoom" WHERE "id" IN (
      SELECT "id" FROM "SwipeRoom" WHERE "expiresAt" <= ${now}
      ORDER BY "expiresAt" LIMIT 40 FOR UPDATE SKIP LOCKED)`,
    prisma.$executeRaw`DELETE FROM "RateLimit" WHERE "key" IN (
      SELECT "key" FROM "RateLimit" WHERE "expiresAt" <= ${now} AND "key" LIKE 'poll:swipe:%'
      ORDER BY "expiresAt" LIMIT 1500 FOR UPDATE SKIP LOCKED)`,
  ]);
}

export async function createRoom({ country, title, seedIds }: NonNullable<ReturnType<typeof parseRoomCreate>>, address?: string) {
  // Rate limits are database-backed and checked BEFORE any upstream requests, failing closed on errors.
  if (address) {
    const secret = process.env.TMDB_API_KEY;
    if (!secret) throw new Error("Room availability is not configured");
    const window = Math.floor(Date.now() / (10 * MINUTE));
    const bucket = createHmac("sha256", secret).update(`swipe-create:${window}:${address}`).digest("hex");
    if (!await budget(`create-client:${bucket}`, 5, 10 * MINUTE)) return { status: "limited" } as const;
  }
  if (!await budget("create", 20, 10 * MINUTE)) return { status: "limited" } as const;
  await cleanupExpired();
  const films = await loadRoomDeck(country, seedIds);
  if (films.length < 3) return { status: "not-enough" } as const;
  const id = randomBytes(16).toString("hex");
  const deleteToken = newRoomToken();
  await prisma.swipeRoom.create({ data: {
    id, country, title, deleteTokenHash: hash(deleteToken), expiresAt: new Date(Date.now() + ROOM_LIFETIME_MS),
    films: { create: films.map((film, position) => ({ ...film, position })) },
  } });
  return { status: "created", id, deleteToken } as const;
}

export async function readRoom(id: string, token?: string): Promise<RoomState | "limited" | null> {
  const allowed = await budget("read", 6000);
  if (!allowed) return "limited";
  if (allowed === 1) await cleanupExpired();
  const room = await prisma.swipeRoom.findUnique({
    where: { id, expiresAt: { gt: new Date() } },
    select: { title: true, country: true, expiresAt: true, matchId: true,
      _count: { select: { participants: true } },
      films: { orderBy: { position: "asc" }, select: {
        tmdbId: true, title: true, posterUrl: true, overview: true, releaseYear: true, rating: true, watchUrl: true, offers: true,
      } },
      participants: { where: { participantHash: token ? hash(token) : "" },
        select: { swipes: { select: { tmdbId: true, liked: true } } } },
    },
  });
  if (!room || !isWatchCountry(room.country)) return null;
  // Missing random ids cannot fill the counter table with arbitrary per-room keys.
  if (!await budget(`read:${id}`, 900)) return "limited";
  return { title: room.title, country: room.country, expiresAt: room.expiresAt.toISOString(), matchId: room.matchId,
    people: room._count.participants, joined: room.participants.length > 0,
    films: room.films, choices: room.participants[0]?.swipes ?? [] };
}

export async function joinRoom(roomId: string, token: string) {
  if (!await budget("join", 300) || !await budget(`join:${roomId}`, 60)) return "limited";
  const participantHash = hash(token);
  return prisma.$transaction(async tx => {
    const active = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "SwipeRoom"
      WHERE "id" = ${roomId} AND "expiresAt" > ${new Date()} FOR UPDATE`;
    if (!active.length) return "missing";
    const where = { roomId_participantHash: { roomId, participantHash } };
    if (await tx.swipeRoomParticipant.findUnique({ where })) return "joined";
    if (await tx.swipeRoomParticipant.count({ where: { roomId } }) >= ROOM_MAX_PEOPLE) return "full";
    await tx.swipeRoomParticipant.create({ data: { roomId, participantHash } });
    return "joined";
  });
}

export async function swipeRoom(roomId: string, tmdbId: number, token: string, liked: boolean) {
  if (!await budget("swipe", 1200)) return "limited";
  const participantHash = hash(token);
  return prisma.$transaction(async tx => {
    // One room lock serializes duplicate/retried/concurrent swipes and preserves its first match forever.
    const active = await tx.$queryRaw<{ id: string; matchId: number | null }[]>`SELECT "id", "matchId" FROM "SwipeRoom"
      WHERE "id" = ${roomId} AND "expiresAt" > ${new Date()} FOR UPDATE`;
    if (!active.length) return "missing";
    if (!await takePollBudget(`swipe:room:${roomId}`, 180, MINUTE, tx) ||
      !await takePollBudget(`swipe:person:${roomId}:${participantHash}`, 30, MINUTE, tx)) return "limited";
    if (!await tx.swipeRoomParticipant.findUnique({ where: { roomId_participantHash: { roomId, participantHash } } })) return "join";
    if (active[0].matchId !== null) return "saved";
    if (!await tx.swipeRoomFilm.findUnique({ where: { roomId_tmdbId: { roomId, tmdbId } } })) return "missing";
    // First choice wins: a retry cannot create another vote or change an already announced match.
    await tx.swipeRoomSwipe.upsert({ where: { roomId_tmdbId_participantHash: { roomId, tmdbId, participantHash } },
      create: { roomId, tmdbId, participantHash, liked }, update: {} });
    if (liked && await tx.swipeRoomSwipe.count({ where: { roomId, tmdbId, liked: true } }) >= 2) {
      await tx.swipeRoom.update({ where: { id: roomId }, data: { matchId: tmdbId } });
    }
    return "saved";
  });
}

export async function deleteRoom(id: string, token: string) {
  if (!await budget("delete", 120)) return "limited";
  const result = await prisma.swipeRoom.deleteMany({ where: { id, deleteTokenHash: hash(token) } });
  return result.count ? "deleted" : "missing";
}
