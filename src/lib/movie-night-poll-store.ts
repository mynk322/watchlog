import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { homeWatchOffers } from "./blend-watchability";
import { POLL_LIFETIME_MS, type parsePollCreate, type PollChoice, type PollResult } from "./movie-night-poll";
import { prisma } from "./prisma";
import { getListItemDetails } from "./tmdb";
import { getWatchAvailability } from "./tmdb-watch-providers";
import { isWatchCountry } from "./watch-providers";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const MINUTE = 60_000;
const CREATE_WINDOW = 10 * MINUTE;
const MAX_VOTES = 500;
const CLEANUP_BATCH = 40;
export const newPollToken = () => randomBytes(32).toString("hex");

export async function takePollBudget(
  action: string, limit: number, windowMs: number, db: Pick<typeof prisma, "$queryRaw"> = prisma, now = Date.now(),
) {
  const windowStart = Math.floor(now / windowMs) * windowMs;
  const key = `poll:${action}:${windowStart}`;
  const expiresAt = new Date(windowStart + windowMs);
  const [row] = await db.$queryRaw<{ count: number }[]>`INSERT INTO "RateLimit" ("key", "count", "expiresAt")
    VALUES (${key}, 1, ${expiresAt}) ON CONFLICT ("key")
    DO UPDATE SET "count" = "RateLimit"."count" + 1 WHERE "RateLimit"."count" < ${limit} RETURNING "count"`;
  return row?.count ?? 0;
}

async function cleanupExpired() {
  const now = new Date();
  await prisma.$transaction([
    prisma.$executeRaw`DELETE FROM "MovieNightPoll" WHERE "id" IN (
      SELECT "id" FROM "MovieNightPoll" WHERE "expiresAt" <= ${now}
      ORDER BY "expiresAt" LIMIT ${CLEANUP_BATCH} FOR UPDATE SKIP LOCKED)`,
    prisma.$executeRaw`DELETE FROM "RateLimit" WHERE "key" IN (
      SELECT "key" FROM "RateLimit" WHERE "expiresAt" <= ${now} AND "key" LIKE 'poll:%'
      ORDER BY "expiresAt" LIMIT 1500 FOR UPDATE SKIP LOCKED)`,
  ]);
}

export async function createPoll({ filmIds, country, title }: NonNullable<ReturnType<typeof parsePollCreate>>, address?: string) {
  if (address) {
    const secret = process.env.TMDB_API_KEY;
    if (!secret) throw new Error("Poll availability is not configured");
    const now = Date.now();
    const bucket = createHmac("sha256", secret).update(`poll-create:${Math.floor(now / CREATE_WINDOW)}:${address}`).digest("hex");
    if (!await takePollBudget(`create-client:${bucket}`, 5, CREATE_WINDOW, prisma, now)) return { status: "limited" } as const;
  } else if (!await takePollBudget("create", 40, CREATE_WINDOW)) {
    return { status: "limited" } as const;
  }
  await cleanupExpired();
  const today = new Date().toISOString().slice(0, 10);
  const candidates = await Promise.all(filmIds.map(async (tmdbId, position) => {
    const availability = await getWatchAvailability(tmdbId, "MOVIE", country);
    if (!availability.link || availability.link.length > 500 || !homeWatchOffers(availability).length) return null;
    const film = await getListItemDetails(tmdbId, "movie");
    if (film.tmdbId !== tmdbId || !film.title.trim() || (film.releaseDate && film.releaseDate > today)) return null;
    return { tmdbId, position, title: [...film.title].slice(0, 150).join(""), watchUrl: availability.link };
  }));
  const confirmed = candidates.filter(candidate => candidate !== null);
  if (confirmed.length < 3) return { status: "not-enough" } as const;
  if (address && !await takePollBudget("create", 40, CREATE_WINDOW)) return { status: "limited" } as const;
  const id = randomBytes(16).toString("hex");
  const deleteToken = newPollToken();
  await prisma.movieNightPoll.create({ data: {
    id, title, country, deleteTokenHash: hash(deleteToken), expiresAt: new Date(Date.now() + POLL_LIFETIME_MS),
    candidates: { create: confirmed },
  } });
  return { status: "created", id, deleteToken } as const;
}

export async function readPoll(id: string, voterToken?: string): Promise<PollResult | null> {
  const poll = await prisma.movieNightPoll.findUnique({
    where: { id, expiresAt: { gt: new Date() } },
    select: { title: true, country: true, expiresAt: true, candidates: {
      orderBy: { position: "asc" }, select: { tmdbId: true, title: true, watchUrl: true,
        votes: { select: { voterHash: true, choice: true } },
      },
    } },
  });
  if (!poll || !isWatchCountry(poll.country)) return null;
  const voterHash = voterToken ? hash(voterToken) : undefined;
  return {
    title: poll.title, country: poll.country, expiresAt: poll.expiresAt.toISOString(),
    candidates: poll.candidates.map(({ votes, ...candidate }) => ({
      ...candidate, upvotes: votes.filter(vote => vote.choice === "UPVOTE").length,
      vetoes: votes.filter(vote => vote.choice === "VETO").length,
      choice: votes.find(vote => vote.voterHash === voterHash)?.choice ?? null,
    })),
  };
}

export async function setPollVote(pollId: string, tmdbId: number, token: string, choice: PollChoice | null) {
  const budget = await takePollBudget("vote", 600, MINUTE);
  if (!budget) return "limited";
  if (budget === 1) await cleanupExpired();
  const voterHash = hash(token);
  return prisma.$transaction(async tx => {
    const active = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "MovieNightPoll"
      WHERE "id" = ${pollId} AND "expiresAt" > ${new Date()} FOR UPDATE`;
    if (!active.length) return "missing";
    const film = await tx.movieNightPollCandidate.findUnique({ where: { pollId_tmdbId: { pollId, tmdbId } }, select: { tmdbId: true } });
    if (!film) return "missing";
    if (!await takePollBudget(`vote:${pollId}`, 120, MINUTE, tx)) return "limited";
    if (!await takePollBudget(`voter:${pollId}:${voterHash}`, 30, MINUTE, tx)) return "limited";
    const vote = { pollId, tmdbId, voterHash };
    if (!choice) {
      await tx.movieNightPollVote.deleteMany({ where: vote });
      return "saved";
    }
    const where = { pollId_tmdbId_voterHash: vote };
    const existing = await tx.movieNightPollVote.findUnique({ where, select: { choice: true } });
    if (existing) await tx.movieNightPollVote.update({ where, data: { choice } });
    else {
      if (await tx.movieNightPollVote.count({ where: { pollId } }) >= MAX_VOTES) return "full";
      await tx.movieNightPollVote.create({ data: { ...vote, choice } });
    }
    return "saved";
  });
}

export async function deletePoll(id: string, token: string) {
  if (!await takePollBudget("delete", 120, MINUTE)) return "limited";
  const { count } = await prisma.movieNightPoll.deleteMany({ where: { id, deleteTokenHash: hash(token) } });
  return count ? "deleted" : "missing";
}
