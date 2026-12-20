import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import {
  createGenreRankers, GENRES, historySignals, HYBRIDS, MODES, scoreTop10,
  type Hybrid, type Metadata, type PeerData, type RatingRow, type Split,
} from "./genre-hybrid";
import { chooseHybrid, cohortGroups, estimate, gateCohort, summarizeCohort } from "./genre-report";

const root = "eval/.data";
const snapshot = "eval/tmdb-genre-metadata.json";
const phase = process.env.REC_EVAL_GENRE_PHASE;
const choices = Object.keys(HYBRIDS) as Hybrid[];
const digest = (text: string) => createHash("sha256").update(text).digest("hex");

test("keeps warm ratings honest and truncates sparse cold-start history", () => {
  const history: RatingRow[] = [[1, 5, 10], [2, 2.5, 11], [3, 4, 12], [4, 3, 13], [5, 4.5, 14], [6, 2, 15], [7, 5, 16]];
  expect(historySignals(history, "warm").map(([id]) => id)).toEqual([1, 2, 3, 5, 6, 7]);
  expect(historySignals(history, "cold").map(([id]) => id)).toEqual([7, 5, 3, 6]);
});

test("counts unreachable labels in the ideal ranking and recall denominators", () => {
  const metrics = scoreTop10([9, 1, 3], new Set([1, 2]));
  expect(metrics).toEqual({ ndcg: Math.log2(2) / (Math.log2(3) + Math.log2(2)), hit: 1, recall: 0.5 });
});

test("ranks matched credits and low-rating avoidance without pretending missing credits are evidence", async () => {
  const candidates = [5, 11, 12, 13, 14, 15, 16, 18, 19, 20, 22];
  const [seed, dislike, dislike2, target] = [101, 102, 103, 22];
  const movies: PeerData["movies"] = Object.fromEntries(candidates.map(id =>
    [id, [String(id), 2000, id === target ? ["Comedy"] : ["Drama"]]]));
  movies[seed] = ["Seed", 2000, []];
  movies[dislike] = ["Dislike", 2000, ["Drama"]];
  movies[dislike2] = ["Dislike 2", 2000, ["Drama"]];
  const stats: PeerData["stats"] = Object.fromEntries(candidates.map(id => [id, [10, 40, id === target ? 10 : 20, 1]]));
  const fixture = { movies, stats, keywords: {}, peers: [] };
  const plain = createGenreRankers(fixture, {});
  const enriched = createGenreRankers(fixture, {
    [seed]: { directors: [100], cast: [300], keywords: ["music"], language: "fr", runtime: 95 },
    [target]: { directors: [100], cast: [300], keywords: ["music"], language: "fr", runtime: 98 },
  });
  const history: RatingRow[] = [[seed, 5, 1]];
  expect((await plain.rank("warm", [history, [target]], ["balanced"])).scores.balanced.hit).toBe(0);
  const credits = await enriched.rank("warm", [history, [target]], ["balanced"]);
  expect(credits.scores.balanced.ndcg).toBe(1);
  expect(credits.scores.popular.hit).toBe(0);
  const negative = await plain.rank("warm", [[...history, [dislike, 2.5, 2], [dislike2, 2, 3]], [target]], ["balanced"]);
  expect(negative.scores.balanced.ndcg).toBe(1);
});

test("chooses the tune profile by worst cohort margin, then macro margin", () => {
  const metrics = (ndcg: number) => ({ ndcg, hit: 0, recall: 0 });
  const scores = (light: number, balanced: number) =>
    ({ light: metrics(light), balanced: metrics(balanced), popular: metrics(0.2), trending: metrics(0.1) });
  const ranked = chooseHybrid([
    { accounts: { a: scores(0.9, 0.4) }, members: ["a"] },
    { accounts: { b: scores(0.1, 0.3) }, members: ["b"] },
  ], ["light", "balanced"]);
  expect(ranked[0].hybrid).toBe("balanced");
});

test("gates use paired intervals, require both wins and reject secondary shipped regressions", () => {
  expect(estimate([0.3, 0.4, 0.5], [0.1, 0.2, 0.3]).ci95).toEqual([expect.closeTo(0.2), expect.closeTo(0.2)]);
  const metrics = (ndcg: number, hit: number) => ({ ndcg, hit, recall: 0 });
  const row = { light: metrics(0.5, 0), popular: metrics(0.2, 0), trending: metrics(0.3, 0), shipped: metrics(0.3, 1) };
  expect(gateCohort(summarizeCohort([row], "light"))).toEqual({ baselineWins: true, shippedNoRegression: false, pass: false });
  row.shipped = metrics(0.3, 0);
  expect(gateCohort(summarizeCohort([row], "light")).pass).toBe(true);
  row.trending = metrics(0.5, 0);
  expect(gateCohort(summarizeCohort([row], "light")).pass).toBe(false);
});

test("reuses complete cached metadata unless legacy or explicit refresh", () => {
  const cwd = mkdtempSync(join(tmpdir(), "watchlog-genre-metadata-"));
  const capture = fileURLToPath(new URL("./capture-genre-metadata.mjs", import.meta.url));
  const mock = `globalThis.fetch = async (url) => {
    if (url.href !== "https://api.themoviedb.org/3/movie/11?append_to_response=credits%2Ckeywords") {
      throw new Error("Unexpected metadata request");
    }
    return Response.json({
      id: 11, original_language: "en", runtime: 121,
      credits: { crew: [{ id: 10, job: "Director" }], cast: [{ id: 20 }] },
      keywords: { keywords: [{ name: " Fresh " }] },
    });
  };`;
  const preload = `data:text/javascript,${encodeURIComponent(mock)}`;
  const run = (...args: string[]) => JSON.parse(execFileSync(process.execPath, ["--import", preload, capture, ...args], {
    cwd, encoding: "utf8", env: { NODE_ENV: "test", TMDB_READ_TOKEN: "offline-fixture" },
  }));
  try {
    mkdirSync(join(cwd, root, "tmdb-genre-v1"), { recursive: true });
    writeFileSync(join(cwd, root, "genre-v1-peers.json"), JSON.stringify({
      movies: { 11: ["Fixture", 2000, ["Horror"]] }, stats: { 11: [10, 40, 8, 1] },
    }));
    writeFileSync(join(cwd, "eval/tmdb-vote-counts.json"), JSON.stringify({ 11: 500 }));
    const old = { directors: [1], cast: [2], keywords: ["old"], language: "fr", runtime: 95 };
    writeFileSync(join(cwd, root, "tmdb-genre-v1/11.json"), JSON.stringify(old));
    expect(run()).toEqual({ 11: old });
    const fresh = { directors: [10], cast: [20], keywords: ["fresh"], language: "en", runtime: 121 };
    expect(run("--refresh")).toEqual({ 11: fresh });
    expect(run()).toEqual({ 11: fresh });
    writeFileSync(join(cwd, root, "tmdb-genre-v1/11.json"), JSON.stringify({ directors: [1], cast: [2], keywords: ["legacy"] }));
    expect(run()).toEqual({ 11: fresh });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test.skipIf(phase !== "tune" && phase !== "test")("runs the selected isolated genre benchmark phase", async () => {
  const tune = phase === "tune";
  const pipelinePath = `${root}/genre-v1-choice.json`;
  const raw = readFileSync(`${root}/genre-v1-${phase}.json`, "utf8");
  const split = JSON.parse(raw) as Split;
  for (const genre of GENRES) {
    expect(new Set(split.cohorts[genre]).size).toBe(tune ? 150 : 300);
    expect(split.cohorts[genre].every(id => split.accounts[id])).toBe(true);
  }
  const peerInput = readFileSync(`${root}/genre-v1-peers.json`, "utf8");
  const metadata = readFileSync(snapshot, "utf8");
  const voteCounts = readFileSync("eval/tmdb-vote-counts.json", "utf8");
  const inputs = digest(peerInput + metadata + JSON.stringify(HYBRIDS) + voteCounts);
  const locked = tune ? null : JSON.parse(readFileSync(pipelinePath, "utf8")) as {
    hybrid: Hybrid; inputs: string; accounts: string[];
  };
  if (locked) {
    expect(locked.inputs).toBe(inputs);
    expect(choices).toContain(locked.hybrid);
    expect(locked.accounts.some(id => split.accounts[id])).toBe(false);
  }
  const rankers = createGenreRankers(JSON.parse(peerInput) as PeerData, JSON.parse(metadata) as Metadata);
  const rated = Object.fromEntries(MODES.map(mode => [mode, new Map<string, Awaited<ReturnType<typeof rankers.rank>>>()]));
  for (const mode of MODES) {
    for (const [id, row] of Object.entries(split.accounts)) {
      rated[mode].set(id, await rankers.rank(mode, row, locked ? [locked.hybrid] : choices));
    }
  }
  const groups = cohortGroups(split);
  if (!locked) {
    const tuning = groups.map(({ mode, members }) => ({
      members, accounts: Object.fromEntries(members.map(id => [id, rated[mode].get(id)!.scores])),
    }));
    const results = chooseHybrid(tuning, choices);
    writeFileSync(pipelinePath, JSON.stringify({ hybrid: results[0].hybrid, inputs, accounts: Object.keys(split.accounts) }));
    console.log("Tune result", JSON.stringify({ split: digest(raw), uniqueAccounts: Object.keys(split.accounts).length, results }));
    return;
  }
  const cohorts = groups.map(({ mode, genre, members }) => {
    const users = members.map(id => rated[mode].get(id)!);
    const report = summarizeCohort(users.map(({ scores }) => scores), locked.hybrid);
    return {
      mode, genre, n: users.length, positiveMetadataAccounts: users.filter(user => user.positiveMetadata).length,
      reachable: users.reduce((sum, user) => sum + user.reachable, 0), heldOut: users.reduce((sum, user) => sum + user.heldOut, 0),
      metrics: report, gate: gateCohort(report),
    };
  });
  const report = {
    split: digest(raw), uniqueAccounts: Object.keys(split.accounts).length, coverage: rankers.coverage,
    hybrid: locked.hybrid, ship: cohorts.every(({ gate }) => gate.pass), cohorts,
  };
  writeFileSync(`${root}/genre-v1-report.json`, JSON.stringify(report, null, 2));
  console.log("Held-out gate", JSON.stringify({ ...report, cohorts: cohorts.map(({ mode, genre, n, gate }) => ({ mode, genre, n, gate })) }));
}, 600_000);
