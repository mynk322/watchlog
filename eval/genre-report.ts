import { pairedInterval } from "./blend-tuning";
import { COMPARATORS, GENRES, MODES, type Hybrid, type Split, type scoreTop10 } from "./genre-hybrid";

type Metrics = ReturnType<typeof scoreTop10>;
type Scores = Record<string, Metrics>;
export const METRICS = ["ndcg", "hit", "recall"] as const;
const average = (values: number[]) => values.reduce((sum, n) => sum + n, 0) / values.length;

export function estimate(values: number[], versus = values.map(() => 0)) {
  return { mean: average(values.map((value, i) => value - versus[i])), ci95: pairedInterval(values, versus) };
}

export function chooseHybrid(tuning: { accounts: Record<string, Scores>; members: string[] }[], hybrids: Hybrid[]) {
  return hybrids.map(hybrid => {
    const margins = tuning.map(({ accounts, members }) => {
      const ndcg = (name: string) => average(members.map(id => accounts[id][name].ndcg));
      return ndcg(hybrid) - Math.max(ndcg("popular"), ndcg("trending"));
    });
    return { hybrid, worstMargin: Math.min(...margins), macroMargin: average(margins) };
  }).sort((a, b) => b.worstMargin - a.worstMargin || b.macroMargin - a.macroMargin || a.hybrid.localeCompare(b.hybrid));
}

export function summarizeCohort(accounts: Scores[], hybrid: Hybrid) {
  return Object.fromEntries(METRICS.map(metric => {
    const candidate = accounts.map(account => account[hybrid][metric]);
    const scores = Object.fromEntries([hybrid, ...COMPARATORS].map(name =>
      [name, estimate(accounts.map(account => account[name][metric]))]));
    const paired = Object.fromEntries(COMPARATORS.map(name =>
      [name, estimate(candidate, accounts.map(account => account[name][metric]))]));
    return [metric, { scores, paired }];
  }));
}

export function gateCohort(report: ReturnType<typeof summarizeCohort>) {
  const baselineWins = ["popular", "trending"].every(name => report.ndcg.paired[name].ci95[0] > 0);
  const shippedNoRegression = METRICS.every(metric => report[metric].paired.shipped.ci95[1] >= 0);
  return { baselineWins, shippedNoRegression, pass: baselineWins && shippedNoRegression };
}

export function cohortGroups(split: Split) {
  return MODES.flatMap(mode => GENRES.map(genre => ({ mode, genre, members: split.cohorts[genre] })));
}
