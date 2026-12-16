import "server-only";
import { prisma } from "./prisma";
import { movieKey } from "./discovery-types";
import { toTmdbMediaType } from "./dto";
import { getListItemDetails } from "./tmdb";
import type { MediaType, TrendingDTO } from "./types";

const SNAPSHOT_TTL = 30 * 60 * 1000;
const MIN_SHARED_PEERS = 3;
const MAX_LIKES = 75_000;
const MAX_NEIGHBORS = 360;
const MAX_UNCACHED_TITLES = 24;

type TitleKey = Pick<TrendingDTO, "tmdbId" | "mediaType">;
type Metadata = Pick<TrendingDTO, "title" | "releaseYear" | "releaseDate" | "voteCount" | "posterUrl" | "backdropUrl" | "genres" | "runtime"> &
  { overview: string | null; voteAverage: number | null };
type SwipeLike = TitleKey & { userId: string | null };
export type Like = SwipeLike & Metadata;

type Seed = { tmdbId: number; mediaType: MediaType; rating: number | null };

export function buildCoLikeIndex(rows: Like[], swipes: SwipeLike[] = [], version = Date.now()) {
  const byUser = new Map<string, Set<string>>();
  const byTitle = new Map<string, { title: TitleKey; users: Set<string> }>();
  const metadata = new Map<string, Promise<Metadata | null>>();
  for (const row of rows) {
    if (row.userId && !metadata.has(movieKey(row))) metadata.set(movieKey(row), Promise.resolve(row));
  }
  for (const row of [...rows, ...swipes]) {
    if (!row.userId) continue;
    const key = movieKey(row);
    const liked = byUser.get(row.userId) ?? new Set<string>();
    liked.add(key);
    byUser.set(row.userId, liked);
    const title = byTitle.get(key) ?? { title: { tmdbId: row.tmdbId, mediaType: row.mediaType }, users: new Set<string>() };
    title.users.add(row.userId);
    byTitle.set(key, title);
  }

  return {
    version,
    peerCount: byUser.size,
    async candidates(viewer: string, seeds: Seed[], excluded = new Set<string>()): Promise<TrendingDTO[]> {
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
            if (!seedKeys.has(candidate) && !excluded.has(candidate)) pairs.set(candidate, (pairs.get(candidate) ?? 0) + 1);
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

      let remainingLookups = MAX_UNCACHED_TITLES;
      const ranked = [...byCandidate].sort(([a, x], [b, y]) => y - x || a.localeCompare(b)).slice(0, MAX_NEIGHBORS);
      const resolved = await Promise.all(ranked.map(async ([key, score]) => {
        const { tmdbId, mediaType } = byTitle.get(key)!.title;
        let details = metadata.get(key);
        if (!details && remainingLookups > 0) {
          remainingLookups--;
          // Swipe payloads are client supplied; never use them as another viewer's display metadata.
          details = getListItemDetails(tmdbId, toTmdbMediaType(mediaType)).catch(() => {
            metadata.delete(key);
            return null;
          });
          metadata.set(key, details);
        }
        const item = await details;
        if (!item) return null;
        const { title, releaseYear, releaseDate, voteCount, posterUrl, backdropUrl, genres, runtime, overview, voteAverage } = item;
        return { tmdbId, mediaType, title, releaseYear, releaseDate, voteCount, posterUrl, backdropUrl, genres, runtime,
          overview: overview ?? "", voteAverage: voteAverage ?? 0, popularity: 0, alreadyAdded: null, coLikeScore: score };
      }));
      const items = resolved.filter((item) => item !== null);
      const max = items[0]?.coLikeScore ?? 1;
      return items.map((item) => ({ ...item, coLikeScore: item.coLikeScore / max }));
    },
  };
}

let snapshot: { expiresAt: number; index: Promise<ReturnType<typeof buildCoLikeIndex>> } | undefined;

export function getCoLikeIndex() {
  const now = Date.now();
  if (snapshot && snapshot.expiresAt > now) return snapshot.index;
  const index = Promise.all([prisma.$queryRaw<Like[]>`
    SELECT t."userId", t."tmdbId", t."mediaType", t.title, t."releaseYear", t."posterUrl",
           t."backdropUrl", t.genres, t.runtime, t.overview, t."voteAverage"
    FROM "Title" t
    WHERE t."userId" IS NOT NULL AND t.status = 'WATCHED' AND t.rating >= 4
      AND NOT EXISTS (
        SELECT 1 FROM "TasteSignal" s
        WHERE s."userId" = t."userId" AND s."tmdbId" = t."tmdbId" AND s."mediaType" = t."mediaType"
          AND s.action <> 'love'
      )
    ORDER BY t."addedAt" DESC, t.id DESC
    LIMIT ${MAX_LIKES}
  `, prisma.tasteSignal.findMany({
    where: { action: "love" },
    select: { userId: true, tmdbId: true, mediaType: true },
    orderBy: [{ updatedAt: "desc" }, { userId: "asc" }, { tmdbId: "asc" }, { mediaType: "asc" }],
    take: MAX_LIKES,
  })]).then(([rows, swipes]) => buildCoLikeIndex(rows, swipes, now)).catch(() => {
    snapshot = undefined;
    return buildCoLikeIndex([], [], now);
  });
  snapshot = { index, expiresAt: now + SNAPSHOT_TTL };
  return index;
}
