import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { loadMovieLens, splitTasteUser, type Rating, type TasteUser } from "./movielens";

export const COHORT_FILE = "eval/.data/ml32m-cohort.json";
export const COHORT_GENRES = ["Romance", "Horror"] as const;
export const COHORT_TARGET = { Romance: 60, Horror: 40 };
type Genre = typeof COHORT_GENRES[number];
type CohortRow = { id: string; ratings: Record<string, Rating>; genres: Genre[] };

function genreMembership(user: TasteUser, genre: Genre, movies: ReturnType<typeof loadMovieLens>["movies"]) {
  const tagged = user.train.filter(({ id }) => movies.get(id)?.genres.includes(genre)).length;
  return { affinity: tagged >= 5 && tagged / user.train.length >= 0.3, dominant: user.genres[0] === genre };
}

export async function selectIndependentCohort(seed: number, peerCutoff: number) {
  const { movies } = loadMovieLens(0, seed);
  const pools: Record<Genre, { available: number; rows: (CohortRow & { hash: string })[] }> = {
    Romance: { available: 0, rows: [] }, Horror: { available: 0, rows: [] },
  };
  let candidates = 0;
  let eligible = 0;
  const input = createReadStream("eval/.data/cohort-candidates.jsonl");
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    candidates++;
    const [sourceId, ratings] = JSON.parse(line) as [string, CohortRow["ratings"]];
    const id = `ml32m-${sourceId}`;
    const standard = splitTasteUser(sourceId, ratings, movies, seed);
    const historical = splitTasteUser(sourceId, ratings, movies, seed, { peerCutoff, chronologicalUsers: true });
    if (!standard || !historical) continue;
    eligible++;
    for (const genre of COHORT_GENRES) {
      const { affinity, dominant } = genreMembership(historical, genre, movies);
      if (!affinity && !dominant) continue;
      const pool = pools[genre];
      pool.available++;
      const hash = createHash("sha256").update(`watchlog-ml32m-cohort-v1:${id}`).digest("hex");
      if (pool.rows.length === COHORT_TARGET[genre] && hash > pool.rows.at(-1)!.hash) continue;
      pool.rows.push({ id, ratings, genres: [genre], hash });
      pool.rows.sort((a, b) => a.hash.localeCompare(b.hash));
      if (pool.rows.length > COHORT_TARGET[genre]) pool.rows.pop();
    }
  }
  const selected = new Map<string, CohortRow>();
  for (const genre of COHORT_GENRES) {
    for (const { id, ratings } of pools[genre].rows) {
      const row = selected.get(id);
      if (row) row.genres.push(genre);
      else selected.set(id, { id, ratings, genres: [genre] });
    }
  }
  const cohort = [...selected.values()];
  await writeFile(COHORT_FILE, JSON.stringify(cohort) + "\n");
  return {
    candidates, eligible, selected: cohort.length,
    cohortHash: cohortHash(cohort),
    genres: Object.fromEntries(COHORT_GENRES.map((genre) => [genre, {
      available: pools[genre].available, selected: pools[genre].rows.length,
    }])),
  };
}

export function cohortHash(rows: CohortRow[]) {
  return createHash("sha256").update(JSON.stringify(rows)).digest("hex");
}

export async function readIndependentCohort() {
  const cohort = JSON.parse(await readFile(COHORT_FILE, "utf8")) as CohortRow[];
  if (!cohort.length || cohort.some(({ id }) => !/^ml32m-\d+$/.test(id)) ||
      new Set(cohort.map(({ id }) => id)).size !== cohort.length) throw new Error("Invalid independent cohort");
  return cohort;
}

export function independentAccounts(accountIds: string[], ...excluded: ReadonlySet<string>[]) {
  return accountIds.filter((id) => excluded.every((group) => !group.has(id)));
}

export function auditBlendCohort(benchmarkCount: number, seed: number) {
  const temporal = loadMovieLens(benchmarkCount, seed, {
    peerCutoff: Date.parse("2011-01-01T00:00:00Z") / 1000, chronologicalUsers: true,
  });
  const benchmarkIds = new Set(temporal.users.map(({ id }) => id));
  const standard = loadMovieLens(benchmarkCount, seed, undefined, [...benchmarkIds]);
  const standardPeerIds = new Set(standard.peerLikes.map(({ userId }) => userId));
  const temporalPeerIds = new Set(temporal.peerLikes.map(({ userId }) => userId));
  const outside = independentAccounts(standard.accountIds, benchmarkIds);
  const independent = independentAccounts(outside, standardPeerIds, temporalPeerIds);
  const standardEligible = new Set(standard.eligibleUsers().map(({ id }) => id));
  const temporalEligible = temporal.eligibleUsers();
  const independentIds = new Set(independent);
  const unseenBenchmarkUsers = temporalEligible.filter(({ id }) => !benchmarkIds.has(id) && standardEligible.has(id));
  const report = (users: TasteUser[], genre: Genre) => {
    const affinity = users.filter((user) => genreMembership(user, genre, temporal.movies).affinity);
    const dominant = users.filter((user) => genreMembership(user, genre, temporal.movies).dominant);
    return { affinity: affinity.length, dominant: dominant.length, either: new Set([...affinity, ...dominant]).size };
  };
  const accepted = unseenBenchmarkUsers.filter(({ id }) => independentIds.has(id));
  return {
    sourceAccounts: standard.accountIds.length,
    benchmarkAccounts: benchmarkIds.size,
    standardPeers: standardPeerIds.size,
    temporalPeers: temporalPeerIds.size,
    bothSplitsEligibleOutsideBenchmark: unseenBenchmarkUsers.length,
    outsideBenchmarkAndBothPeerPools: independent.length,
    independentStandardEligible: independent.filter((id) => standardEligible.has(id)).length,
    independentBothSplitsEligible: accepted.length,
    cohorts: Object.fromEntries(COHORT_GENRES.map((genre) => [genre, report(accepted, genre)])),
    benchmarkOnlyExclusion: Object.fromEntries(COHORT_GENRES.map((genre) => [
      genre, report(unseenBenchmarkUsers, genre),
    ])),
  };
}
