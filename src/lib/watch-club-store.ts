import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { takePollBudget } from "./movie-night-poll-store";
import { prisma } from "./prisma";
import {
  emptyClubReactions, WATCH_CLUB_LIFETIME_MS, WATCH_CLUB_MAX_FILMS, WATCH_CLUB_MAX_MEMBERS,
  type ClubAction, type ClubState,
} from "./watch-club";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const MINUTE = 60_000;
const CREATE_WINDOW = 10 * MINUTE;
export const newClubToken = () => randomBytes(32).toString("hex");
const budget = (action: string, limit: number, window = MINUTE, db: Pick<typeof prisma, "$queryRaw"> = prisma) =>
  takePollBudget(`club:${action}`, limit, window, db);

async function cleanupExpired() {
  const now = new Date();
  await prisma.$transaction([
    prisma.$executeRaw`DELETE FROM "WatchClub" WHERE "id" IN (
      SELECT "id" FROM "WatchClub" WHERE "expiresAt" <= ${now}
      ORDER BY "expiresAt" LIMIT 40 FOR UPDATE SKIP LOCKED)`,
    prisma.$executeRaw`DELETE FROM "RateLimit" WHERE "key" IN (
      SELECT "key" FROM "RateLimit" WHERE "expiresAt" <= ${now} AND "key" LIKE 'poll:club:%'
      ORDER BY "expiresAt" LIMIT 1500 FOR UPDATE SKIP LOCKED)`,
  ]);
}

async function activeClub(tx: Prisma.TransactionClient, clubId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "WatchClub"
    WHERE "id" = ${clubId} AND "expiresAt" > ${new Date()} FOR UPDATE`;
  return rows.length > 0;
}

export async function createClub({ name, displayName }: { name: string; displayName: string }, token: string, address?: string) {
  if (address) {
    const secret = process.env.TMDB_API_KEY || process.env.DATABASE_URL;
    if (!secret) throw new Error("Live Watch Clubs are not configured");
    const now = Date.now();
    const bucket = createHmac("sha256", secret).update(`club-create:${Math.floor(now / CREATE_WINDOW)}:${address}`).digest("hex");
    if (!await takePollBudget(`club:create-client:${bucket}`, 5, CREATE_WINDOW, prisma, now)) return null;
  }
  const allowed = await budget("create", 20, CREATE_WINDOW);
  if (!allowed) return null;
  await cleanupExpired();
  const id = randomBytes(16).toString("hex");
  const deleteToken = newClubToken();
  await prisma.watchClub.create({ data: {
    id, name, deleteTokenHash: hash(deleteToken), expiresAt: new Date(Date.now() + WATCH_CLUB_LIFETIME_MS),
    members: { create: { displayName, memberHash: hash(token) } },
  } });
  return { id, deleteToken };
}

export async function readClub(id: string, token?: string): Promise<ClubState | "limited" | null> {
  const allowed = await budget("read", 6000);
  if (!allowed) return "limited";
  if (allowed === 1) await cleanupExpired();
  const club = await prisma.$transaction(tx => tx.watchClub.findUnique({
    where: { id, expiresAt: { gt: new Date() } },
    select: {
      name: true, expiresAt: true,
      members: { orderBy: [{ joinedAt: "asc" }, { memberHash: "asc" }], select: { memberHash: true, displayName: true } },
      films: {
        orderBy: [{ addedAt: "asc" }, { tmdbId: "asc" }],
        select: {
          tmdbId: true, title: true, posterUrl: true, releaseYear: true, rating: true, genres: true,
          addedByHash: true, addedByName: true, watchedAt: true,
          reactions: { select: { kind: true, memberHash: true } },
        },
      },
    },
  }), { isolationLevel: "RepeatableRead" });
  if (!club) return null;
  if (!await budget(`read:${id}`, 900)) return "limited";
  const memberIds = new Map(club.members.map((member, index) => [member.memberHash, index]));
  const myHash = token ? hash(token) : "";
  return {
    name: club.name, expiresAt: club.expiresAt.toISOString(), me: memberIds.get(myHash) ?? null,
    members: club.members.map(({ displayName }, id) => ({ displayName, id })),
    films: club.films.map(({ addedByHash, reactions, watchedAt, ...film }) => {
      const counts = emptyClubReactions();
      for (const { kind } of reactions) counts[kind]++;
      return {
        ...film, addedBy: memberIds.get(addedByHash) ?? -1, watchedAt: watchedAt?.toISOString() ?? null,
        reactions: counts, myReaction: reactions.find(reaction => reaction.memberHash === myHash)?.kind ?? null,
      };
    }),
  };
}

export async function joinClub(clubId: string, token: string, displayName: string) {
  if (!await budget("join", 300)) return "limited";
  const memberHash = hash(token);
  return prisma.$transaction(async tx => {
    if (!await activeClub(tx, clubId)) return "missing";
    if (!await budget(`join:${clubId}`, 60, MINUTE, tx)) return "limited";
    const where = { clubId_memberHash: { clubId, memberHash } };
    if (await tx.watchClubMember.findUnique({ where })) return "joined";
    if (await tx.watchClubMember.count({ where: { clubId } }) >= WATCH_CLUB_MAX_MEMBERS) return "full";
    await tx.watchClubMember.create({ data: { clubId, memberHash, displayName } });
    return "joined";
  });
}

export async function mutateClub(clubId: string, token: string, action: ClubAction) {
  if (!await budget("write", 1200)) return "limited";
  const memberHash = hash(token);
  return prisma.$transaction(async tx => {
    if (!await activeClub(tx, clubId)) return "missing";
    const member = await tx.watchClubMember.findUnique({ where: { clubId_memberHash: { clubId, memberHash } } });
    if (!member) return "join";
    if (!await budget(`write:${clubId}:${memberHash}`, 120, MINUTE, tx)) return "limited";
    const tmdbId = action.type === "add_film" ? action.film.tmdbId : action.tmdbId;
    if (action.type === "remove_film") {
      await tx.watchClubFilm.deleteMany({ where: { clubId, tmdbId, watchedAt: null } });
      return "saved";
    }
    const where = { clubId_tmdbId: { clubId, tmdbId } };
    const film = await tx.watchClubFilm.findUnique({ where, select: { watchedAt: true } });
    if (action.type === "add_film") {
      if (film) return "saved";
      if (await tx.watchClubFilm.count({ where: { clubId } }) >= WATCH_CLUB_MAX_FILMS) return "full";
      await tx.watchClubFilm.create({ data: { ...action.film, clubId, addedByHash: memberHash, addedByName: member.displayName } });
    } else if (!film) return "film-missing";
    else if (action.type === "toggle_watched") {
      if (Boolean(film.watchedAt) !== action.watched) {
        await tx.watchClubFilm.update({ where, data: { watchedAt: action.watched ? new Date() : null } });
      }
    } else {
      if (!film.watchedAt) return "unwatched";
      await tx.watchClubReaction.upsert({
        where: { clubId_tmdbId_memberHash: { clubId, tmdbId, memberHash } },
        create: { clubId, tmdbId, memberHash, kind: action.kind }, update: { kind: action.kind },
      });
    }
    return "saved";
  });
}

export async function deleteClub(id: string, token: string) {
  if (!await budget("delete", 120)) return "limited";
  const result = await prisma.watchClub.deleteMany({ where: { id, deleteTokenHash: hash(token) } });
  return result.count ? "deleted" : "missing";
}
