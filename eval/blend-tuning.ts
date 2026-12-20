import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import {
  DISCOVERY_BLEND, prepareDiscoveryRanking, rankPreparedDiscovery, type DiscoveryBlend,
} from "@/lib/discovery-ranking";
import { BLEND_DIR, BLEND_MODES, readBlendSnapshots, type BlendMode, type BlendSnapshot } from "./blend-snapshot";
import { COHORT_GENRES } from "./blend-cohort";

const BASE_BLEND: DiscoveryBlend = {
  ...DISCOVERY_BLEND,
  director: 0,
  cast: 0,
  keyword: 0,
  language: 0,
  runtime: 0,
};

const LOCKED_BLEND: DiscoveryBlend = {
  warmPopularity: 0.70, warmQuality: 0.12, warmGenre: 0.38, coLike: 0.95,
  coldPopularity: 0.95, coldConfidenceDiscount: 0.30, coldQuality: 0.20, coldGenre: 0.30,
  tmdbAffinity: 0.28, avoid: 0.23, freshness: 0.045, diversity: 0.10,
  director: 0, cast: 0, keyword: 0.10, language: 0, runtime: 0, decade: 0, narrowGenre: 0.025,
};

const CHOICE_FILE = `${BLEND_DIR}/chosen.json`;
const SEARCH_VALUES = {
  warmPopularity: [0.45, 0.60, 0.80, 0.95],
  warmQuality: [0, 0.06, 0.18, 0.24],
  warmGenre: [0.19, 0.29, 0.48, 0.60],
  coLike: [0.65, 0.80, 1.10, 1.25],
  coldPopularity: [0.80, 0.95, 1.25, 1.40],
  coldConfidenceDiscount: [0, 0.15, 0.40, 0.50],
  coldQuality: [0, 0.05, 0.15, 0.20],
  coldGenre: [0.15, 0.23, 0.38, 0.45],
  tmdbAffinity: [0, 0.07, 0.21, 0.28],
  freshness: [0, 0.0225, 0.0675, 0.09],
  diversity: [0, 0.05, 0.15, 0.20],
  keyword: [0, 0.025, 0.05, 0.10],
  decade: [0, 0.025, 0.05, 0.10],
  narrowGenre: [0, 0.025, 0.05, 0.10],
} satisfies Partial<Record<keyof DiscoveryBlend, number[]>>;
type Metric = { hit: number; ndcg: number };
type Comparison = { all: true } | { genre: string; affinity: boolean };
const EPSILON = 1e-12;

function prepare({ day, keywords, rows }: BlendSnapshot) {
  return rows.map(({ id, dominantGenre, heldOut, catalog, entries, shipped, popular }) => {
    const loves = entries.filter(({ action }) => action === "love").map(({ movie }) => movie);
    const keywordsFor = (mediaType: string, tmdbId: number) => mediaType === "MOVIE" ? keywords[tmdbId] ?? [] : [];
    const themes = new Set(loves.flatMap(({ mediaType, tmdbId }) => keywordsFor(mediaType, tmdbId)));
    const decades = new Map<number, number>();
    let dated = 0;
    for (const { releaseYear } of loves) {
      if (!releaseYear) continue;
      const decade = Math.floor(releaseYear / 10);
      decades.set(decade, (decades.get(decade) ?? 0) + 1);
      dated++;
    }
    const features = prepareDiscoveryRanking(catalog, entries, "For you", day, ({ releaseYear, mediaType, tmdbId }) => ({
      // The offline snapshot has no credits; keep both weights at zero rather than fabricate proxies.
      director: 0, cast: 0,
      keyword: Math.min(1, keywordsFor(mediaType, tmdbId).filter((keyword) => themes.has(keyword)).length / 3),
      decade: releaseYear ? (decades.get(Math.floor(releaseYear / 10)) ?? 0) / (dated + 3) : 0,
    }));
    const heldOutIds = new Set(heldOut);
    const discount = Array.from({ length: 10 }, (_, index) => 1 / Math.log2(index + 2));
    const ideal = discount.slice(0, heldOutIds.size).reduce((sum, gain) => sum + gain, 0);
    const score = (picks: number[]): Metric => {
      const dcg = picks.reduce((sum, pick, i) => sum + (heldOutIds.has(pick) ? discount[i] : 0), 0);
      return { hit: Number(dcg > 0), ndcg: dcg / ideal };
    };
    const pick = (weights: DiscoveryBlend) => rankPreparedDiscovery(features, weights, 10)
      .map(({ tmdbId, mediaType }) => mediaType === "MOVIE" ? tmdbId : -tmdbId);
    const replayShipped = rankPreparedDiscovery(prepareDiscoveryRanking(catalog, entries, "For you", day), DISCOVERY_BLEND, 10)
      .map(({ tmdbId, mediaType }) => mediaType === "MOVIE" ? tmdbId : -tmdbId);
    if (replayShipped.join(",") !== shipped.join(",")) throw new Error(`Shipped ranking parity failed for ${id}`);
    const affinity = (genre: string) => {
      const matches = loves.filter(({ genres }) => genres.includes(genre)).length;
      return matches >= 5 && matches / loves.length >= 0.3;
    };
    return { id, dominantGenre, affinity, score, pick, shipped: score(shipped), popular: score(popular) };
  });
}

type PreparedRow = ReturnType<typeof prepare>[number];
function mean(values: Metric[]): Metric {
  return {
    hit: values.reduce((sum, value) => sum + value.hit, 0) / values.length,
    ndcg: values.reduce((sum, value) => sum + value.ndcg, 0) / values.length,
  };
}

export function paired(candidate: number[], comparator: number[]) {
  if (candidate.length !== comparator.length) throw new Error("Paired observations must be aligned");
  const counts = { wins: 0, losses: 0, ties: 0 };
  candidate.forEach((value, i) => {
    const delta = value - comparator[i];
    if (delta > EPSILON) counts.wins++;
    else if (delta < -EPSILON) counts.losses++;
    else counts.ties++;
  });
  return counts;
}

export function pairedInterval(candidate: number[], comparator: number[]) {
  if (!candidate.length || candidate.length !== comparator.length) throw new Error("Invalid paired cohort");
  const differences = candidate.map((value, i) => value - comparator[i]);
  let seed = 1797371400;
  const bootstrap = Array.from({ length: 10_000 }, () => {
    let total = 0;
    for (let i = 0; i < differences.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      total += differences[Math.floor(seed / 2 ** 32 * differences.length)];
    }
    return total / differences.length;
  }).sort((a, b) => a - b);
  return [bootstrap[249], bootstrap[9749]] as const;
}

export function scoreIndependentCohort(snapshot: BlendSnapshot, members: ReadonlyMap<string, readonly string[]>) {
  const scored = prepare(snapshot).map((row) => ({ ...row, candidate: row.score(row.pick(LOCKED_BLEND)) }));
  return Object.fromEntries(["all", ...COHORT_GENRES].map((genre) => {
    const group = scored.filter(({ id }) => genre === "all" || members.get(id)?.includes(genre));
    if (!group.length) return [genre, null];
    const pairedAgainst = (baseline: "shipped" | "popular") => Object.fromEntries((["hit", "ndcg"] as const).map((metric) => {
      const candidate = group.map((row) => row.candidate[metric]);
      const comparator = group.map((row) => row[baseline][metric]);
      return [metric, { ...paired(candidate, comparator), ci95: pairedInterval(candidate, comparator) }];
    }));
    return [genre, {
      accounts: group.length,
      chosen: mean(group.map(({ candidate }) => candidate)),
      shipped: mean(group.map(({ shipped }) => shipped)),
      popularity: mean(group.map(({ popular }) => popular)),
      pairedShipped: pairedAgainst("shipped"),
      pairedPopularity: pairedAgainst("popular"),
    }];
  }));
}

const splitHash = (ids: string[]) => createHash("sha256").update(JSON.stringify(ids)).digest("hex");
const rounds = 2;

export async function tuneBlend() {
  const snapshots = await readBlendSnapshots("tune");
  const prepared = Object.fromEntries(BLEND_MODES.map((mode) => [mode, prepare(snapshots[mode])])) as Record<BlendMode, PreparedRow[]>;
  const ids = prepared.warm.map(({ id }) => id);
  const gates = {
    warm: mean(prepared.warm.map(({ shipped }) => shipped)).hit,
    cold: mean(prepared.cold.map(({ shipped }) => shipped)).hit,
  };
  const evaluate = (weights: DiscoveryBlend) => {
    const metric = (mode: BlendMode) => mean(prepared[mode].map((row) => row.score(row.pick(weights))));
    const warm = metric("warm");
    const cold = metric("cold");
    const temporal = metric("temporal");
    const temporalCold = metric("temporal-cold");
    return { objective: (temporal.ndcg + temporalCold.ndcg) / 2, warm, cold, temporal, temporalCold };
  };
  const objective = (weights: DiscoveryBlend) => {
    const result = evaluate(weights);
    if (result.warm.hit < gates.warm || result.cold.hit < gates.cold) return null;
    return result;
  };
  let weights = { ...BASE_BLEND };
  const baseline = evaluate(weights);
  let selected = objective(weights);
  let evaluated = 1;
  const tried = new Set([JSON.stringify(weights)]);
  for (let pass = 0; pass < rounds; pass++) {
    for (const [key, values] of Object.entries(SEARCH_VALUES) as [keyof DiscoveryBlend, number[]][]) {
      const origin = weights;
      for (const value of [...new Set([BASE_BLEND[key], ...values])]) {
        const candidate = { ...origin, [key]: value };
        const signature = JSON.stringify(candidate);
        if (tried.has(signature)) continue;
        tried.add(signature);
        const result = objective(candidate);
        evaluated++;
        if (result && (!selected || result.objective > selected.objective + EPSILON)) {
          weights = candidate;
          selected = result;
        }
      }
    }
  }
  if (!selected) throw new Error("No candidate blend met the shipped warm/cold hit-rate gate");
  const report = { ids, splitHash: splitHash(ids), evaluated, weights, baseline, selected };
  await writeFile(CHOICE_FILE, JSON.stringify(report, null, 2) + "\n");
  return { ...report, ids: undefined };
}

function comparisons(rows: PreparedRow[], weights: DiscoveryBlend) {
  const groups: [string, Comparison][] = [
    ["all", { all: true }],
    ...["Romance", "Horror"].flatMap((genre): [string, Comparison][] => [
      [`${genre} dominant`, { genre, affinity: false }], [`${genre} affinity`, { genre, affinity: true }],
    ]),
  ];
  const scored = rows.map((row) => ({ ...row, candidate: row.score(row.pick(weights)) }));
  return Object.fromEntries(groups.map(([label, test]) => {
    const group = "all" in test ? scored : scored.filter((row) =>
      test.affinity ? row.affinity(test.genre) : row.dominantGenre === test.genre);
    const counts = (against: "shipped" | "popular", metric: keyof Metric) =>
      paired(group.map(({ candidate }) => candidate[metric]), group.map((row) => row[against][metric]));
    return [label, group.length ? {
      accounts: group.length,
      chosen: mean(group.map(({ candidate }) => candidate)),
      shipped: mean(group.map(({ shipped }) => shipped)),
      popularity: mean(group.map(({ popular }) => popular)),
      pairedShipped: { hit: counts("shipped", "hit"), ndcg: counts("shipped", "ndcg") },
      pairedPopularity: { hit: counts("popular", "hit"), ndcg: counts("popular", "ndcg") },
    } : null];
  }));
}

export async function validateBlend() {
  // Read the locked choice before opening any validation labels.
  const choice = JSON.parse(await readFile(CHOICE_FILE, "utf8")) as { ids: string[]; splitHash: string; weights: DiscoveryBlend };
  const snapshots = await readBlendSnapshots("validation");
  const ids = snapshots.warm.rows.map(({ id }) => id);
  const tuningIds = new Set(choice.ids);
  if (tuningIds.size !== 100 || splitHash(choice.ids) !== choice.splitHash || ids.some((id) => tuningIds.has(id))) {
    throw new Error("Tune and validation cohorts are not disjoint");
  }
  const modes = Object.fromEntries(BLEND_MODES.map((mode) =>
    [mode, comparisons(prepare(snapshots[mode]), choice.weights)]));
  const noRegression = (score: NonNullable<typeof modes[string][string]>, metric: keyof Metric) =>
    score.chosen[metric] >= score.shipped[metric] - EPSILON;
  const warm = modes.temporal.all!;
  const cold = modes["temporal-cold"].all!;
  const temporalGain = (warm.chosen.ndcg - warm.shipped.ndcg + cold.chosen.ndcg - cold.shipped.ndcg) / 2;
  const releaseEligible = temporalGain > EPSILON && BLEND_MODES.every((mode) => {
    const report = modes[mode];
    return noRegression(report.all!, "hit") &&
      (!mode.startsWith("temporal") || noRegression(report.all!, "ndcg")) &&
      ["Romance affinity", "Horror affinity"].every((label) =>
        !report[label] || (noRegression(report[label]!, "hit") && noRegression(report[label]!, "ndcg")));
  });
  const report = { splitHash: splitHash(ids), tuneSplitHash: choice.splitHash, weights: choice.weights, temporalGain, releaseEligible, modes };
  await writeFile(`${BLEND_DIR}/validation-report.json`, JSON.stringify(report, null, 2) + "\n");
  return report;
}
