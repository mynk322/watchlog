import { loadMovieLens, type TasteUser } from "./movielens";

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
  const report = (users: TasteUser[], genre: string) => {
    const affinity = users.filter(({ train }) => {
      const tagged = train.filter(({ id }) => temporal.movies.get(id)?.genres.includes(genre)).length;
      return tagged >= 5 && tagged / train.length >= 0.3;
    });
    const dominant = users.filter(({ genres }) => genres[0] === genre);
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
    cohorts: Object.fromEntries(["Romance", "Horror"].map((genre) => [genre, report(accepted, genre)])),
    benchmarkOnlyExclusion: Object.fromEntries(["Romance", "Horror"].map((genre) => [
      genre, report(unseenBenchmarkUsers, genre),
    ])),
  };
}
