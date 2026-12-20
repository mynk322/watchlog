import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { NextRequest } from "next/server";
import { expect, test, vi } from "vitest";
import { POST } from "@/app/api/titles/route";
import { PATCH } from "@/app/api/titles/[id]/route";
import { GET } from "@/app/api/recommendations/route";
import { DiscoveryPage } from "@/components/discovery-page";
import { rankDiscovery, MOODS } from "@/lib/discovery-ranking";
import { rankDiscoveryPicks } from "@/lib/discovery-picks";
import { DEFAULT_DISCOVERY_FILTERS, discoveryShelf } from "@/lib/discovery-filters";
import { isRecommendationEligible } from "@/lib/pick-eligibility";
import { STARTER_CATALOG } from "@/lib/starter-catalog";
import { movieKey, type DiscoveryLibraryItem, type DiscoveryMovie, type TasteEntry } from "@/lib/discovery-types";
import type { TrendingDTO } from "@/lib/types";
import { hitAt10Interval, loadMovieLens, splitTasteUser, summarize, weeklyPeerTrending, type TasteUser } from "./movielens";
import { blendListResponses, budgetedTmdb } from "./live-tmdb";
import { observeLiveQuality, summarizeLiveQuality } from "./live-quality";
import { mockTmdb } from "./tmdb-fixture";
import { blendSplit, writeBlendSnapshots } from "./blend-snapshot";
import { paired, pairedInterval, scoreIndependentCohort, tuneBlend, validateBlend } from "./blend-tuning";
import { auditBlendCohort, cohortHash, independentAccounts, readIndependentCohort, selectIndependentCohort } from "./blend-cohort";

const identity = new AsyncLocalStorage<string | null>();
vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: identity.getStore() ?? null }),
  clerkClient: async () => ({
    users: { getUser: async (userId: string) => ({ fullName: userId, username: userId }) },
  }),
}));
vi.mock("@/components/discovery-workspace", () => ({ DiscoveryWorkspace: () => null }));

const DAY = "2026-07-16";
const ACCOUNT_COUNT = 200;
const SEED = 1797371400;
const MODE = process.env.REC_EVAL_MODE ?? "warm";
const TMDB_SOURCE = process.env.REC_EVAL_TMDB_SOURCE ?? "fixture";
const MATCHED_TMDB_SAMPLE = TMDB_SOURCE !== "fixture";
const MATCHED_ACCOUNT_COUNT = 50;
const LIVE_QUALITY = process.env.REC_EVAL_LIVE_QUALITY === "1";
const CAPTURE_BLEND = process.env.REC_EVAL_CAPTURE_BLEND === "1";
const INDEPENDENT_COHORT = process.env.REC_EVAL_INDEPENDENT_COHORT === "1";
const SHARED_CUTOFF = process.env.REC_EVAL_TEMPORAL_SHARED === "1";
const TEMPORAL_CUTOFF = Date.parse(SHARED_CUTOFF ? "2017-01-01T00:00:00Z" : "2011-01-01T00:00:00Z") / 1000;

async function localRoutes() {
  const server = createServer(async (req, res) => {
    try {
      const path = req.url ?? "/";
      const userId = req.headers["x-fixture-user"];
      const response = await identity.run(typeof userId === "string" ? userId : null, async () => {
        if (req.method === "GET" && path === "/api/recommendations") return GET();
        const body = [];
        for await (const chunk of req) body.push(chunk as Buffer);
        const request = new NextRequest(`http://127.0.0.1${path}`, {
          method: req.method,
          headers: { "Content-Type": "application/json" },
          body: body.length ? Buffer.concat(body).toString() : undefined,
        });
        if (req.method === "POST" && path === "/api/titles") return POST(request);
        const title = /^\/api\/titles\/([\w-]+)$/.exec(path);
        if (req.method === "PATCH" && title) return PATCH(request, { params: Promise.resolve({ id: title[1] }) });
        return Response.json({ error: "Unknown fixture request" }, { status: 404 });
      });
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (err) {
      console.error(err);
      res.writeHead(500).end();
    }
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    async close() {
      await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
    },
  };
}

function guestReplays(catalog: DiscoveryMovie[]) {
  const replays: { taste: string; love: number[]; save: number[]; skip: number[]; focus?: string }[] = [
    { taste: "Horror", love: [503919], save: [210577], skip: [424694, 278] },
    { taste: "Rom-com", love: [313369], save: [120467], skip: [78, 640146] },
    { taste: "Animation", love: [129, 10681, 508442, 324857], save: [545611], skip: [1124, 424694] },
    { taste: "Mixed", love: [157336, 120467, 313369, 10681, 680, 508442, 503919], save: [129, 324857], skip: [] },
    { taste: "Horror (concentrated)", love: [346364, 348, 19908], save: [], skip: [], focus: "Horror" },
    { taste: "Rom-com (concentrated)", love: [13, 313369, 82693], save: [], skip: [], focus: "Romance" },
  ];
  return replays.map(({ taste, love, save, skip, focus }) => {
    const entries: TasteEntry[] = STARTER_CATALOG.map((movie) => ({
      movie, updatedAt: DAY, action: love.includes(movie.tmdbId) ? "love" :
        save.includes(movie.tmdbId) ? "save" : skip.includes(movie.tmdbId) ? "pass" : "dislike",
    }));
    const consumed = new Set(entries.map(({ movie }) => movie.tmdbId));
    const picks = rankDiscovery(catalog, entries, "For you", DAY);
    expect(picks.every((pick) => !consumed.has(pick.tmdbId))).toBe(true);
    expect(rankDiscovery(STARTER_CATALOG, entries, "For you", DAY)).toHaveLength(0);
    const moods = MOODS.map((mood) => rankDiscovery(catalog, entries, mood, DAY).length);
    expect(moods.every((count) => count > 0)).toBe(true);
    if (focus) {
      expect(entries.filter(({ action, movie }) => action === "love" && movie.genres.includes(focus))).toHaveLength(love.length);
      if (picks.some((movie) => movie.genres.includes(focus))) {
        expect(picks.slice(0, 3).some((movie) => movie.genres.includes(focus))).toBe(true);
      }
    }
    return { taste, top: picks.slice(0, 3).map((m) => ({ title: m.title, genres: m.genres })), moods };
  });
}

function expectDisposableDatabase() {
  const dbUrl = new URL(process.env.DATABASE_URL ?? "http://invalid");
  expect(dbUrl.protocol === "postgresql:" && dbUrl.hostname === "127.0.0.1" &&
    dbUrl.username === "watchlog_eval" && dbUrl.pathname === "/watchlog_rec_eval").toBe(true);
}

test("evaluates taste accounts against held-out MovieLens likes", async () => {
  expect(["cold", "warm", "temporal", "temporal-cold"]).toContain(MODE);
  expect(["fixture", "matched-fixture", "live"]).toContain(TMDB_SOURCE);
  if (MATCHED_TMDB_SAMPLE) expect(MODE).toBe("cold");
  if (LIVE_QUALITY) expect(TMDB_SOURCE).toBe("live");
  if (CAPTURE_BLEND || INDEPENDENT_COHORT) expect(TMDB_SOURCE === "fixture" && !SHARED_CUTOFF).toBe(true);
  expect(CAPTURE_BLEND && INDEPENDENT_COHORT).toBe(false);
  expectDisposableDatabase();
  const { prisma } = await import("@/lib/prisma");
  const { getCoLikeIndex } = await import("@/lib/co-likes");
  const temporal = MODE.startsWith("temporal");
  const usePeers = MODE === "warm" || MODE === "temporal";
  const chronological = CAPTURE_BLEND || INDEPENDENT_COHORT ? loadMovieLens(ACCOUNT_COUNT, SEED, {
    peerCutoff: TEMPORAL_CUTOFF, chronologicalUsers: true,
  }) : null;
  const dataset = (temporal && chronological) || loadMovieLens(ACCOUNT_COUNT, SEED, temporal ? {
    peerCutoff: TEMPORAL_CUTOFF,
    chronologicalUsers: !SHARED_CUTOFF,
  } : undefined, chronological?.users.map(({ id }) => id));
  const { movies, popular, peerLikes } = dataset;
  const trending = weeklyPeerTrending(popular, peerLikes, temporal ? TEMPORAL_CUTOFF : undefined);
  const cohort = INDEPENDENT_COHORT ? await readIndependentCohort() : null;
  const users = cohort ? cohort.map(({ id, ratings }) => {
    const user = splitTasteUser(id.slice("ml32m-".length), ratings, movies, SEED,
      temporal ? { peerCutoff: TEMPORAL_CUTOFF, chronologicalUsers: true } : undefined);
    if (!user) throw new Error(`Frozen cohort account ${id} is not eligible`);
    expect(dataset.accountIds).not.toContain(id);
    return { ...user, id };
  }) : MATCHED_TMDB_SAMPLE ? dataset.users.slice(0, MATCHED_ACCOUNT_COUNT) : dataset.users;
  const selectedSeeds = MATCHED_TMDB_SAMPLE ? new Map(users.map((user) => [
    `rec-eval-${user.id}`, new Set(user.train.toSorted((a, b) => b.rating - a.rating ||
      b.timestamp - a.timestamp || b.id - a.id).slice(0, 2).map(({ id }) => id)),
  ])) : null;
  const historicalIds = new Set(popular);
  const freeze = (catalog: DiscoveryMovie[]) => !temporal ? catalog : catalog
    .filter((movie) => movie.mediaType === "MOVIE" && historicalIds.has(movie.tmdbId))
    .map((movie) => {
      const stat = dataset.stats.get(movie.tmdbId);
      return {
        ...movie,
        voteAverage: stat ? 2 * (stat.sum + 15) / (stat.ratings + 5) : 6,
        popularity: movie.livePopularity ? stat?.likes ?? 0 : 0,
      };
    });
  const upstream = mockTmdb(dataset);
  const nativeFetch = globalThis.fetch;
  const live = TMDB_SOURCE === "live" ? await budgetedTmdb(nativeFetch) : null;
  const server = await localRoutes();
  vi.stubEnv("TMDB_API_KEY", "offline-fixture");
  vi.stubEnv("CLERK_SECRET_KEY", "offline-fixture");
  vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "offline-fixture");
  vi.stubGlobal("fetch", (input: URL | string, init?: RequestInit) => {
    const url = new URL(input);
    if (url.hostname === "api.themoviedb.org") {
      const seed = selectedSeeds && /^\/3\/movie\/(\d+)\/recommendations$/.exec(url.pathname);
      if (seed) {
        const seeds = selectedSeeds.get(identity.getStore() ?? "");
        if (!seeds?.has(Number(seed[1])) || url.searchParams.get("page") !== "1") {
          return Promise.resolve(Response.json({ results: [] }));
        }
        if (live) {
          const similar = new URL(url);
          similar.pathname = similar.pathname.replace(/recommendations$/, "similar");
          return Promise.all([live.respond(url), live.respond(similar)])
            .then(([recommendations, similarTitles]) => blendListResponses(recommendations, similarTitles));
        }
      }
      if (live && (url.pathname === "/3/discover/movie" || url.pathname === "/3/trending/all/week")) return live.respond(url);
      return Promise.resolve(upstream.respond(url));
    }
    if (url.origin === server.base) return nativeFetch(input, init);
    throw new Error(`Unexpected network destination: ${url.origin}`);
  });
  async function request<T>(method: string, api: string, userId: string, data?: object) {
    const response = await fetch(server.base + api, {
      method, headers: { "x-fixture-user": userId }, body: data ? JSON.stringify(data) : undefined,
    });
    if (!response.ok) throw new Error(`${method} ${api} for ${userId}: ${response.status} ${await response.text()}`);
    return await response.json() as T;
  }
  const add = (userId: string, tmdbId: number, status: "WATCHED" | "WATCHLIST") =>
    request<{ title: DiscoveryLibraryItem }>("POST", "/api/titles", userId, { tmdbId, mediaType: "MOVIE", status });
  const recommend = (userId: string) =>
    request<{ items: TrendingDTO[]; personalized: boolean }>("GET", "/api/recommendations", userId);
  const ids = (items: Pick<DiscoveryMovie, "tmdbId" | "mediaType">[]) =>
    items.map(({ tmdbId, mediaType }) => mediaType === "MOVIE" ? tmdbId : -tmdbId);
  const starters = new Set(ids(STARTER_CATALOG));
  const scoredStarterCatalog = freeze(STARTER_CATALOG);
  const starterPopular = popular.filter((id) => starters.has(id));
  const shelf = (catalog: DiscoveryMovie[], entries: TasteEntry[], day: string) =>
    discoveryShelf(rankDiscoveryPicks(catalog, entries, "For you", day), DEFAULT_DISCOVERY_FILTERS, day).items;
  const unseen = (pool: number[], user: TasteUser) => {
    const owned = new Set(user.train.map((r) => r.id));
    return pool.filter((id) => !owned.has(id)).slice(0, 20);
  };
  async function runUser(user: TasteUser) {
    const userId = `rec-eval-${user.id}`;
    for (const [order, { id, rating, timestamp }] of user.train.entries()) {
      const { title } = await add(userId, id, "WATCHED");
      const updated = await request<{ title: DiscoveryLibraryItem }>("PATCH", `/api/titles/${title.id}`, userId, { rating });
      expect(updated.title.rating).toBe(rating);
      if (MATCHED_TMDB_SAMPLE) {
        await prisma.title.update({ where: { id: title.id }, data: { watchedAt: new Date(timestamp * 1000 + order) } });
      }
    }
    const result = await recommend(userId);
    if (!MATCHED_TMDB_SAMPLE) expect(result.personalized).toBe(true);
    expect(new Set(ids(result.items)).size).toBe(result.items.length);
    expect(ids(result.items).filter((id) => user.train.some((r) => r.id === id))).toEqual([]);
    const page = await identity.run(userId, () => DiscoveryPage({}));
    const { catalog, library } = page.props as { catalog: DiscoveryMovie[]; library: DiscoveryLibraryItem[] };
    expect(library.length).toBe(user.train.length);
    const entries: TasteEntry[] = library.map((movie) => ({ movie, action: "love", updatedAt: DAY }));
    const scoredCatalog = freeze(catalog);
    const ranked = shelf(scoredCatalog, entries, DAY);
    const full = ids(ranked);
    const unfiltered = temporal ? ids(shelf(catalog, entries, DAY)) : full;
    const nextDay = new Set(ids(shelf(scoredCatalog, entries, "2026-07-17")).slice(0, 10));
    const top10 = MATCHED_TMDB_SAMPLE ? ranked.slice(0, 10) : [];
    const owned = new Set(entries.map(({ movie }) => movieKey(movie)));
    const unseenCandidates = scoredCatalog.filter(movie => !owned.has(movieKey(movie)));
    const eligible = unseenCandidates.filter(movie => isRecommendationEligible(movie, DAY));
    const voteFloorDrops = unseenCandidates.filter(movie => movie.voteCount !== undefined && movie.voteCount < 500 &&
      isRecommendationEligible({ ...movie, voteCount: 500 }, DAY));
    const eligibleKeys = new Set(eligible.map(movieKey));
    expect(ranked.every(movie => eligibleKeys.has(movieKey(movie)))).toBe(true);
    return {
      user, api: ids(result.items), full, unfiltered, candidates: ids(eligible), voteFloorDrops: ids(voteFloorDrops),
      top10, entries: LIVE_QUALITY ? entries : [],
      blend: CAPTURE_BLEND || INDEPENDENT_COHORT ? {
        catalog: scoredCatalog, entries, shipped: ids(rankDiscovery(scoredCatalog, entries, "For you", DAY)).slice(0, 10),
      } : null,
      personalized: result.personalized,
      dayChange: full.slice(0, 10).filter((id) => !nextDay.has(id)).length / 10,
      usedCoLikes: result.items.some((item) => item.coLikeScore !== undefined),
      starter: ids(shelf(scoredStarterCatalog, entries, DAY)),
      popular: unseen(popular, user), trending: unseen(trending.ids, user), starterPopular: unseen(starterPopular, user),
      metadata: catalog.filter((m) => !starters.has(m.tmdbId) && m.genres.length > 0).length,
      liveItems: catalog.filter((m) => !starters.has(m.tmdbId)).length,
    };
  }

  try {
    expect(await prisma.profile.count()).toBe(0);
    expect((await fetch(server.base + "/api/recommendations")).status).toBe(401);
    if (temporal) {
      if (!SHARED_CUTOFF && !cohort) expect(users).toHaveLength(ACCOUNT_COUNT);
      expect(users.every(({ train, holdoutStart }) => holdoutStart !== undefined &&
        holdoutStart >= TEMPORAL_CUTOFF && train.every(({ timestamp }) => timestamp < holdoutStart))).toBe(true);
    }
    const ratings = usePeers ? peerLikes.filter(({ userId }) => Number(userId) % 2 === 0) : [];
    const swipes = usePeers ? peerLikes.filter(({ userId }) => Number(userId) % 2 !== 0) : [];
    if (usePeers) {
      const evalIds = new Set(users.map(({ id }) => id));
      expect(peerLikes.every(({ userId, timestamp }) => !evalIds.has(userId) && (!temporal || timestamp < TEMPORAL_CUTOFF))).toBe(true);
      for (let i = 0; i < ratings.length; i += 500) {
        await prisma.title.createMany({
          data: ratings.slice(i, i + 500).map(({ id, userId, timestamp, rating }) => {
            const stat = dataset.stats.get(id)!;
            return {
              ...movies.get(id)!, userId: `peer-${userId}`, mediaType: "MOVIE", rating, status: "WATCHED",
              addedAt: new Date(timestamp * 1000), watchedAt: new Date(timestamp * 1000),
              voteAverage: 2 * (stat.sum + 15) / (stat.ratings + 5),
            };
          }),
        });
      }
      for (let i = 0; i < swipes.length; i += 500) {
        await prisma.tasteSignal.createMany({
          data: swipes.slice(i, i + 500).map(({ id, userId, timestamp }) => ({
            userId: `peer-${userId}`, tmdbId: id, mediaType: "MOVIE", action: "love",
            movie: movies.get(id)!, updatedAt: new Date(timestamp * 1000),
          })),
        });
      }
    }
    const trained = await getCoLikeIndex();
    expect(trained.peerCount).toBe(usePeers ? new Set(peerLikes.map(({ userId }) => userId)).size : 0);
    const results: Awaited<ReturnType<typeof runUser>>[] = [];
    let next = 0;
    // Per-account mutations are ordered; eight independent agents share the local server.
    const agents = await Promise.allSettled(Array.from({ length: 8 }, async () => {
      while (next < users.length) {
        const index = next++;
        try {
          results[index] = await runUser(users[index]);
        } catch (error) {
          next = users.length;
          throw error;
        }
      }
    }));
    const failure = agents.find((agent) => agent.status === "rejected");
    if (failure) throw failure.reason;
    expect(await prisma.profile.count()).toBe(users.length);
    const watched = users.reduce((sum, user) => sum + user.train.length, 0);
    expect(await prisma.title.count()).toBe(watched + ratings.length);
    expect(await prisma.tasteSignal.count()).toBe(swipes.length);
    expect(await getCoLikeIndex()).toBe(trained);
    const usingCoLikes = results.filter((row) => row.usedCoLikes).length;
    expect(usePeers ? usingCoLikes > 0 : usingCoLikes === 0).toBe(true);
    if (chronological) {
      const snapshot = {
        day: DAY,
        keywords: dataset.keywords(),
        rows: results.map(({ user, blend, popular }) => ({
          ...blend!, id: user.id, dominantGenre: user.genres[0] ?? "Unknown",
          heldOut: [...user.heldOut], popular: popular.slice(0, 10),
        })),
      };
      if (cohort) {
        const scores = scoreIndependentCohort(snapshot, new Map(cohort.map(({ id, genres }) => [id, genres])));
        console.log("Independent blend cohort:", JSON.stringify({
          mode: MODE, cohortHash: cohortHash(cohort), peers: trained.peerCount, scores,
        }));
      } else {
        await writeBlendSnapshots(MODE, blendSplit(chronological.users), snapshot);
      }
      return;
    }
    const columns = ["api", "full", "popular", "trending", "starter", "starterPopular"] as const;
    console.log("Baseline dataset:", JSON.stringify({
      mode: MODE, accounts: users.length, peers: trained.peerCount, coLikeAccounts: usingCoLikes,
      personalized: results.filter((row) => row.personalized).length,
      ratingPeers: new Set(ratings.map(({ userId }) => userId)).size,
      swipePeers: new Set(swipes.map(({ userId }) => userId)).size,
      watched, heldOut: users.reduce((sum, user) => sum + user.heldOut.size, 0),
      movies: movies.size, starter: starters.size, starterMapped: starterPopular.length,
      cohorts: Object.fromEntries([...new Set(users.map((user) => user.genres[0]))].map((genre) =>
        [genre, users.filter((user) => user.genres[0] === genre).length])),
    }));
    console.table(Object.fromEntries(columns.map((column) => [
      column, summarize(results.map((row) => ({ user: row.user, recommendations: row[column], popular: row.popular })),
        movies, new Map(popular.map((id, index) => [id, index + 1]))),
    ])));
    const popularity = new Map(popular.map((id, index) => [id, index + 1]));
    const { titles: fixtureTitles, atLeast500 } = upstream.voteCountCoverage();
    console.log("Vote-floor audit:", JSON.stringify({
      fixtureTitles, fixtureTitlesBelowFloor: fixtureTitles - atLeast500,
      uniqueShelfCandidatesDroppedByVoteFloor: new Set(results.flatMap(row => row.voteFloorDrops)).size,
      shelfCandidateExposuresDroppedByVoteFloor: results.reduce((sum, row) => sum + row.voteFloorDrops.length, 0),
    }));
    const hitReport = (group: typeof results) => Object.fromEntries((["full", "popular", "trending"] as const).map(column =>
      [column, hitAt10Interval(group.map(row => ({ user: row.user, recommendations: row[column] })))]));
    console.log("Hit@10 with Wilson intervals:", JSON.stringify({
      all: { accounts: results.length, ...hitReport(results) },
      trendingProxy: { recentPeerLikes: trending.observations, recentTitles: trending.titles },
      affinity: Object.fromEntries(["Romance", "Horror"].map(genre => {
        const group = results.filter(({ user }) => {
          const count = user.train.filter(({ id }) => movies.get(id)?.genres.includes(genre)).length;
          return count >= 5 && count / user.train.length >= 0.30;
        });
        return [genre, { accounts: group.length, ...hitReport(group) }];
      })),
    }));
    if (temporal) {
      const hash = createHash("sha256").update(JSON.stringify(users.map(({ id, train, heldOut }) => [id, train, [...heldOut]]))).digest("hex");
      expect(results.every(({ full }) => full.every((id) => historicalIds.has(id)))).toBe(true);
      console.log("Temporal candidate audit:", JSON.stringify({
        cohortHash: hash, snapshot: new Date(TEMPORAL_CUTOFF * 1000).toISOString().slice(0, 10),
        split: SHARED_CUTOFF ? "shared" : "per-user",
        lateHoldoutLikes: users.reduce((sum, { heldOut }) => sum + [...heldOut].filter((id) => !historicalIds.has(id)).length, 0),
        heldOutInCandidates: results.reduce((sum, { user, candidates }) => sum + candidates.filter((id) => user.heldOut.has(id)).length, 0),
        preFilterUnavailableTop10: results.reduce((sum, { unfiltered }) => sum + unfiltered.slice(0, 10).filter((id) => !historicalIds.has(id)).length, 0),
        unfiltered: summarize(results.map((row) => ({ user: row.user, recommendations: row.unfiltered, popular: row.popular })), movies, popularity),
        hitMask: results.map(({ user, full }) => Number(full.slice(0, 10).some((id) => user.heldOut.has(id)))).join(""),
      }));
    }
    console.log("By dominant training genre:", JSON.stringify(Object.fromEntries(
      [...new Set(users.map((user) => user.genres[0]))].map((genre) => {
        const group = results.filter((row) => row.user.genres[0] === genre);
        const score = (column: "full" | "popular") => {
          const { hitRate10, ndcg10, popularOverlap10 } = summarize(
            group.map((row) => ({ user: row.user, recommendations: row[column], popular: row.popular })), movies, popularity);
          const genreShare = group.reduce((n, row) => n + row[column].slice(0, 10)
            .filter((id) => movies.get(id)?.genres.includes(genre)).length, 0) / (group.length * 10);
          return { hitRate10, ndcg10, popularOverlap10, dominantGenreShare10: (genreShare * 100).toFixed(2) + "%" };
        };
        return [genre, { accounts: group.length, discover: score("full"), popularity: score("popular") }];
      }),
    )));
    const romance = (id: number) => movies.get(id)?.genres.includes("Romance") ?? false;
    const romanceCohort = results.filter(({ user }) => {
      const count = user.train.filter(({ id }) => romance(id)).length;
      return count >= 5 && count / user.train.length >= 0.30;
    });
    if (romanceCohort.length > 0) {
      const report = (column: "full" | "popular") => summarize(
        romanceCohort.map((row) => ({ user: row.user, recommendations: row[column], popular: row.popular })), movies, popularity);
      console.log("Romance-affinity audit:", JSON.stringify({
        accounts: romanceCohort.length,
        romanceHeldOut: romanceCohort.reduce((sum, { user }) => sum + [...user.heldOut].filter(romance).length, 0),
        availableRomanceHeldOut: romanceCohort.reduce((sum, { user }) =>
          sum + [...user.heldOut].filter((id) => historicalIds.has(id) && romance(id)).length, 0),
        candidateRomanceHits: romanceCohort.reduce((sum, { user, candidates }) =>
          sum + candidates.filter((id) => user.heldOut.has(id) && romance(id)).length, 0),
        top10RomanceHits: romanceCohort.reduce((sum, { user, full }) =>
          sum + full.slice(0, 10).filter((id) => user.heldOut.has(id) && romance(id)).length, 0),
        discover: report("full"),
        popularity: report("popular"),
      }));
    }
    if (MATCHED_TMDB_SAMPLE) {
      const exposures = results.flatMap(({ top10 }) => top10);
      const mapped = exposures.filter((movie) => movie.mediaType === "MOVIE" && movies.has(movie.tmdbId));
      const jaccards = mapped.map((movie) => {
        const reference = movies.get(movie.tmdbId)!.genres;
        const genres = new Set(movie.genres);
        return reference.filter((genre) => genres.has(genre)).length / (new Set([...genres, ...reference]).size || 1);
      });
      const diagnostics = live?.summary();
      console.log("TMDB source audit:", JSON.stringify({
        source: TMDB_SOURCE,
        cohortHash: createHash("sha256").update(JSON.stringify(users.map(({ id, train, heldOut }) =>
          [id, train, [...heldOut]]))).digest("hex"),
        personalized: results.filter((row) => row.personalized).length,
        exposures: exposures.length,
        exposuresWithGenres: exposures.filter((movie) => movie.genres.length > 0).length,
        mappedExposures: mapped.length,
        meanMappedGenreJaccard: jaccards.reduce((sum, value) => sum + value, 0) / (jaccards.length || 1),
        top10: results.map(({ top10 }) => top10.map(({ tmdbId, mediaType }) => `${mediaType}:${tmdbId}`)),
        transport: diagnostics,
      }));
      if (diagnostics) {
        expect(diagnostics.transportErrors, "Live TMDB needs a readable cache or an injected test token within the request budget").toBe(0);
        expect(Object.keys(diagnostics.failures).filter((status) => status !== "404")).toEqual([]);
        expect(diagnostics.unique).toBeGreaterThan(0);
      }
      if (LIVE_QUALITY && live) {
        const { getTrending } = await import("@/lib/tmdb");
        const trending = (await getTrending("week", 5)).map((movie): DiscoveryMovie => ({
          ...movie, mediaType: movie.mediaType === "tv" ? "TV" : "MOVIE",
        }));
        const trends = new Set(trending.map(movieKey));
        const mappedIds = new Set(movies.keys());
        const snapshot = await live.snapshot();
        const observations = (column: "watchlog" | "trending") => results.map(({ user, entries, top10 }) => {
          const seen = new Set(entries.map(({ movie }) => movieKey(movie)));
          const picks = column === "watchlog" ? top10 : trending.filter((movie) => !seen.has(movieKey(movie))).slice(0, 10);
          const recommendations = new Map([...selectedSeeds!.get(`rec-eval-${user.id}`)!].flatMap((id) => {
            const key = `${id}:MOVIE`;
            const neighbors = snapshot.recommendations.get(key);
            return neighbors ? [[key, neighbors] as const] : [];
          }));
          expect(picks).toHaveLength(10);
          return observeLiveQuality({ ...snapshot, recommendations, date: DAY, entries, profile: user, mappedIds, picks, trends });
        });
        expect(live.summary()).toEqual(diagnostics);
        console.log("Live quality audit:", JSON.stringify({
          watchlog: summarizeLiveQuality(observations("watchlog")),
          trending: summarizeLiveQuality(observations("trending")),
        }));
      }
      expect(exposures.length).toBeGreaterThan(0);
      return;
    }
    const { user, api } = results[0];
    const inspectUser = `rec-eval-${user.id}`;
    const originalTop = api.find((id) => movies.has(id))!;
    await add(inspectUser, originalTop, "WATCHLIST");
    const requestCount = upstream.requests;
    const afterSave = await recommend(inspectUser);
    const upstreamRequestsAfterSave = upstream.requests - requestCount;
    expect(ids(afterSave.items)).not.toContain(originalTop);
    expect(upstreamRequestsAfterSave).toBe(0);
    expect(results.reduce((n, row) => n + row.metadata, 0)).toBeGreaterThan(0);
    const guest = await DiscoveryPage({});
    console.log("Ranking probes:", JSON.stringify({
      savedStillRecommended: ids(afterSave.items).includes(originalTop),
      upstreamRequestsAfterSave,
      nonStarterWithGenres: results.reduce((n, row) => n + row.metadata, 0),
      nonStarterExposures: results.reduce((n, row) => n + row.liveItems, 0),
      dayOverDayTop10Change: (100 * results.reduce((n, row) => n + row.dayChange, 0) / results.length).toFixed(2) + "%",
      guests: guestReplays(guest.props.catalog as DiscoveryMovie[]),
    }));
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await server.close();
    await prisma.$disconnect();
  }
}, 180_000);

test("scores a seven-day peer trending proxy and reports uncertainty for single-account cohorts", () => {
  const cutoff = 10 * 86_400;
  const likes = [[1, 0], [2, cutoff - 1], [2, cutoff - 7 * 86_400], [3, cutoff - 2], [4, cutoff]]
    .map(([id, timestamp]) => ({ id, rating: 5, timestamp }));
  expect(weeklyPeerTrending([1, 3, 2, 4], likes, cutoff)).toEqual({ ids: [2, 3, 1, 4], observations: 3, titles: 2 });
  const user: TasteUser = { id: "test", train: [], heldOut: new Set([2]), dislikes: new Set(), genres: [] };
  expect(hitAt10Interval([{ user, recommendations: [2] }])).toEqual({ hits: 1, percent: 100, wilson95: [20.65, 100] });
  expect(hitAt10Interval([])).toBeNull();
});

test("blend tuning aligns deterministic disjoint splits and counts paired outcomes", () => {
  const accounts = Array.from({ length: 200 }, (_, index) => ({
    id: String(index), genres: [index < 7 ? "Romance" : "Horror"],
  }));
  const { tune, validation } = blendSplit(accounts);
  expect(blendSplit(accounts.toReversed())).toEqual({ tune, validation });
  expect(tune).toHaveLength(100);
  expect(validation).toHaveLength(100);
  expect(new Set([...tune, ...validation]).size).toBe(200);
  expect(paired([1, 0, 0.5, 0.3], [0, 1, 0.25, 0.1 + 0.2])).toEqual({ wins: 2, losses: 1, ties: 1 });
});

test.skipIf(process.env.REC_EVAL_BLEND_PHASE !== "tune")("searches the tune-only blend", async () => {
  console.log("Blend tune:", JSON.stringify(await tuneBlend()));
}, 240_000);

test.skipIf(process.env.REC_EVAL_BLEND_PHASE !== "validate")("scores the locked blend on validation", async () => {
  console.log("Blend validation:", JSON.stringify(await validateBlend()));
}, 60_000);

test("excludes anyone in the original benchmark or either peer pool from the extended cohort", () => {
  expect(independentAccounts(["bench", "standard", "temporal", "both", "new"],
    new Set(["bench"]), new Set(["standard", "both"]), new Set(["temporal", "both"]))).toEqual(["new"]);
});

test.skipIf(process.env.REC_EVAL_BLEND_PHASE !== "cohort-preflight")("audits independent genre cohort feasibility before scoring", () => {
  console.log("Blend cohort preflight:", JSON.stringify(auditBlendCohort(ACCOUNT_COUNT, SEED)));
});

test("bootstraps aligned account deltas, not unrelated scores", () => {
  expect(pairedInterval([1, 0.5, 0], [1, 0.5, 0])).toEqual([0, 0]);
  expect(pairedInterval([1, 1, 1], [0, 0, 0])).toEqual([1, 1]);
  expect(() => pairedInterval([1], [])).toThrow("Invalid paired cohort");
});

test.skipIf(process.env.REC_EVAL_BLEND_PHASE !== "cohort-select")("freezes the independent 32M genre cohort before scoring", async () => {
  console.log("Independent cohort selection:", JSON.stringify(await selectIndependentCohort(SEED, TEMPORAL_CUTOFF)));
}, 120_000);

test("scores an unmapped live movie using fit and consensus without counting it as a labeled miss", () => {
  const film = (tmdbId: number, releaseYear: number): DiscoveryMovie => ({
    tmdbId, mediaType: "MOVIE", title: `Movie ${tmdbId}`, releaseYear, genres: ["Romance"],
    overview: "", posterUrl: null, backdropUrl: null, runtime: null, voteAverage: 7,
  });
  const old = film(1, 2020);
  const second = film(2, 2022);
  const pick = film(3, 2025);
  const score = observeLiveQuality({
    date: DAY,
    entries: [old, second].map((movie) => ({ movie, action: "love", updatedAt: DAY })),
    profile: { id: "test", train: [], heldOut: new Set(), dislikes: new Set(), genres: ["Romance"] },
    mappedIds: new Set([1, 2]),
    picks: [pick],
    trends: new Set(),
    recommendations: new Map([[movieKey(old), new Set([movieKey(pick)])], [movieKey(second), new Set([movieKey(pick)])]]),
    metadata: new Map([[movieKey(pick), { vote_average: 7, vote_count: 101 }]]),
  });
  expect(score).toMatchObject({
    mappedHeldOutPrecision: { yes: 0, known: 0 }, genreFit: { yes: 1, known: 1 },
    eraFit: { yes: 1, known: 1 }, moodFit: { yes: 1, known: 1 }, recent: { yes: 1, known: 1 },
    consensus: { yes: 1, known: 1 }, reasonValidity: { yes: 1, known: 1 }, voteCount: { yes: 101, known: 1 },
  });
});

test("collaborative peers cannot contribute a historical rating overridden by a dislike", async () => {
  expectDisposableDatabase();
  vi.resetModules();
  const { prisma } = await import("@/lib/prisma");
  const { getCoLikeIndex } = await import("@/lib/co-likes");
  const peerIds = ["override-peer-a", "override-peer-b", "override-peer-c"];
  const seed = 2_000_001;
  const disputed = 2_000_002;
  const control = 2_000_003;
  const dislike = { userId: peerIds[0], tmdbId: disputed, mediaType: "MOVIE" as const, action: "dislike", movie: {} };
  try {
    await prisma.title.createMany({ data: peerIds.flatMap((userId) => [seed, disputed, control].map((tmdbId) => ({
      userId, tmdbId, title: String(tmdbId), mediaType: "MOVIE" as const, status: "WATCHED" as const, rating: 5,
    }))) });
    await prisma.tasteSignal.create({ data: dislike });
    const index = await getCoLikeIndex();
    const candidates = await index.candidates("override-viewer", [{ tmdbId: seed, mediaType: "MOVIE", rating: 5 }]);
    expect(candidates.map(({ tmdbId }) => tmdbId)).toEqual([control]);
  } finally {
    await prisma.tasteSignal.deleteMany({ where: { userId: { in: peerIds } } });
    await prisma.title.deleteMany({ where: { userId: { in: peerIds } } });
    await prisma.$disconnect();
  }
});
