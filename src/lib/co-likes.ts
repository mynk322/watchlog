import "server-only";
import { prisma } from "./prisma";
import { movieKey } from "./discovery-types";
import type { MediaType, TrendingDTO } from "./types";

const SNAPSHOT_TTL = 30 * 60 * 1000;
const MIN_SHARED_PEERS = 3;
const MAX_LIKES = 75_000;
const MAX_NEIGHBORS = 200;

export type Like = Pick<TrendingDTO, "tmdbId" | "mediaType" | "title" | "releaseYear" | "posterUrl" |
  "backdropUrl" | "genres" | "runtime"> & { userId: string | null; overview: string | null; voteAverage: number | null };

type Seed = { tmdbId: number; mediaType: MediaType; rating: number | null };

export function buildCoLikeIndex(rows: Like[], version = Date.now()) {
  const byUser = new Map<string, Set<string>>();
  const byTitle = new Map<string, { metadata: Like; users: Set<string> }>();
  for (const row of rows) {
    if (!row.userId) continue;
    const key = movieKey(row);
    const liked = byUser.get(row.userId) ?? new Set<string>();
    liked.add(key);
    byUser.set(row.userId, liked);
    const title = byTitle.get(key) ?? { metadata: row, users: new Set<string>() };
    title.users.add(row.userId);
    byTitle.set(key, title);
  }

  return {
    version,
    peerCount: byUser.size,
    candidates(viewer: string, seeds: Seed[]): TrendingDTO[] {
      const byCandidate = new Map<string, number>();
      const seedKeys = new Set(seeds.map(movieKey));
      const viewerLikes = byUser.get(viewer);
      for (const seed of seeds) {
        const key = movieKey(seed);
        const peers = byTitle.get(key)?.users;
        if (!peers) continue;
        const support = peers.size - Number(peers.has(viewer));
        if (support < MIN_SHARED_PEERS) continue;
        const pairs = new Map<string, number>();
        for (const peer of peers) {
          if (peer === viewer) continue;
          for (const candidate of byUser.get(peer)!) {
            if (!seedKeys.has(candidate)) pairs.set(candidate, (pairs.get(candidate) ?? 0) + 1);
          }
        }
        for (const [candidate, shared] of pairs) {
          if (shared < MIN_SHARED_PEERS) continue;
          const candidateSupport = byTitle.get(candidate)!.users.size - Number(viewerLikes?.has(candidate) ?? false);
          const similarity = shared / Math.sqrt(support * candidateSupport);
          const weight = shared / (shared + 5);
          const score = similarity * weight * ((seed.rating ?? 4) / 5);
          byCandidate.set(candidate, (byCandidate.get(candidate) ?? 0) + score);
        }
      }

      const ranked = [...byCandidate].sort(([a, x], [b, y]) => y - x || a.localeCompare(b)).slice(0, MAX_NEIGHBORS);
      const max = ranked[0]?.[1] ?? 1;
      return ranked.map(([key, score]) => {
        const { tmdbId, mediaType, title, releaseYear, posterUrl, backdropUrl, genres, runtime, overview, voteAverage } =
          byTitle.get(key)!.metadata;
        return {
          tmdbId, mediaType, title, releaseYear, posterUrl, backdropUrl, genres, runtime,
          overview: overview ?? "",
          voteAverage: voteAverage ?? 0,
          popularity: 0,
          alreadyAdded: null,
          coLikeScore: score / max,
        };
      });
    },
  };
}

let snapshot: { expiresAt: number; index: Promise<ReturnType<typeof buildCoLikeIndex>> } | undefined;

export function getCoLikeIndex() {
  const now = Date.now();
  if (snapshot && snapshot.expiresAt > now) return snapshot.index;
  const index = prisma.title.findMany({
    where: { userId: { not: null }, status: "WATCHED", rating: { gte: 4 } },
    select: { userId: true, tmdbId: true, mediaType: true, title: true, releaseYear: true, posterUrl: true,
      backdropUrl: true, genres: true, runtime: true, overview: true, voteAverage: true },
    orderBy: [{ addedAt: "desc" }, { id: "desc" }],
    take: MAX_LIKES,
  }).then((rows) => buildCoLikeIndex(rows, now)).catch(() => {
    snapshot = undefined;
    return buildCoLikeIndex([], now);
  });
  snapshot = { index, expiresAt: now + SNAPSHOT_TTL };
  return index;
}
