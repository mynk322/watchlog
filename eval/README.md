# Recommendation evaluation

With Node 24, Docker, Python 3, curl and the app's dependencies installed (`npm ci`), run from the repository root:

```sh
bash eval/run.sh
REC_EVAL_MODE=cold bash eval/run.sh
REC_EVAL_MODE=temporal bash eval/run.sh
REC_EVAL_MODE=temporal-cold bash eval/run.sh
REC_EVAL_TEMPORAL_SHARED=1 REC_EVAL_MODE=temporal bash eval/run.sh
REC_EVAL_TEMPORAL_SHARED=1 REC_EVAL_MODE=temporal-cold bash eval/run.sh
```

This downloads GroupLens's [MovieLens latest-small](https://grouplens.org/datasets/movielens/latest/) archive (the September 2018 snapshot, pinned by SHA-256), starts a new local Postgres instance, migrates it, and removes it on exit. If the download is unavailable, put that archive in `eval/.data/ml-latest-small.zip` and rerun. Downloaded and prepared data are ignored by Git. No Watchlog, Clerk, or TMDB credentials are needed; the evaluation makes no live API requests. Use the dataset subject to the terms in its included README.

## What gets tested

- MovieLens `links.csv` joins anonymous MovieLens ratings to TMDB movie IDs. Users require at least 12 mapped likes (4 stars or more). The fixed-seed split hides 25% of each user's likes, then selects 200 accounts round-robin by their dominant training genre. This tests movies only, not TV.
- Eight concurrent workers replay remaining likes using the app's real `POST /api/titles` and `PATCH /api/titles/:id` route handlers against isolated Postgres. First adds trigger the real lazy profile creation. Workers request `GET /api/recommendations` before any held-out ratings are exposed. A loopback HTTP adapter calls the handlers directly; Clerk identity is mocked, so this is not a test of Clerk signup, Next middleware, browser interactions, or deployment.
- By default (`warm`), the harness inserts liked titles from MovieLens users outside the scoring cohort (even peer IDs as watched ratings, odd peer IDs as swipe loves), then builds the real app's co-like snapshot before replaying any scored user. `cold` builds an empty snapshot so every scored account uses the TMDB fallback with no peer signal. No MovieLens data is used in the shipped ranker.
- `temporal` freezes peers, popularity, and candidate availability at January 1, 2011 UTC. For each scored account, it withholds the last quarter of likes by timestamp (holding out the entire boundary timestamp on a tie). It selects 200 accounts with at least nine preceding likes and three later likes for pre-snapshot releases, with each holdout beginning on or after the peer cutoff. The account's own history can extend past the peer snapshot, but never into its holdout. Recall and NDCG still count all later likes, including unavailable releases.
- `temporal-cold` uses the same cohort, labels and frozen popularity statistics but no peer co-likes. Set `REC_EVAL_TEMPORAL_SHARED=1` in both modes to rerun the original shared January 1, 2017 cutoff (24 accounts). The temporal audit overlays historical availability and votes on the server-loaded catalog, including editorial titles, and reports the unfiltered score and unavailable exposures separately. Match `cohortHash` before comparing warm and cold; the hit masks are in identical account order for paired comparisons.
- The temporal audit also counts held-out titles present in the eligible candidate pool before ranking. The Romance- and Horror-affinity reports use accounts with at least five training likes and at least 30% of training likes in the genre. They score all held-out likes for those accounts and give 95% Wilson intervals. The separate Romance audit also reports title availability and retrieval.

### Offline vote-count fixture

`tmdb-vote-counts.json` contains only movie IDs and public vote counts from TMDB's film discovery API, captured on December 20, 2026 for non-adult films with primary release dates through 2018 and at least 500 votes. A missing ID means no evidence it meets the floor, not an observed count of zero. Fixture list and detail responses use the snapshot; the real application applies release, rating, and vote-count eligibility. The audit distinguishes fixture titles without 500-vote evidence from unseen shelf candidates that fail **only** that floor (after server candidate retrieval).

Counts are present-day evidence even in the temporal replay, because we do not have a 2011 TMDB vote snapshot. Release availability, peers, and MovieLens popularity are still frozen historically. Treat the result as a retrospective replay with today's eligibility evidence, not a historical estimate of which films would have passed the floor in 2011.

To refresh deliberately, inject the read-only `TMDB_READ_TOKEN` and run `node eval/capture-vote-counts.mjs YYYY-MM-DD`. The command writes an ID-to-count JSON object to stdout and reuses its dated gitignored page cache. It uses only serial GETs with at least 350 ms between requests, stops on errors and caps the capture at 350 pages. The ordinary benchmark never runs this command.

### Six-genre hybrid benchmark

```sh
bash eval/run-genres.sh prepare
bash eval/run-genres.sh tune
bash eval/run-genres.sh test
```

This scorer needs Node 24, Python 3 and the app dependencies, but no database, app server, credentials or live API calls. Preparation verifies the pinned [MovieLens 32M](https://grouplens.org/datasets/movielens/32m/) archive (228 MiB) and writes datasets under gitignored `eval/.data/`. It takes roughly two minutes. If download is unavailable, put the pinned archive at `eval/.data/ml-32m.zip`. The older app route replay above remains separate.

- **Splits and cohorts.** A seeded account hash assigns disjoint peer, tuning and test partitions before reading scores. Each evaluated account uses only ratings strictly before the last-quarter-of-likes boundary (including the entire tie timestamp in holdout), and needs at least nine training likes and three held-out likes. A genre cohort requires at least five and at least 30% of training likes to share that genre. Each cohort has 150 tuning and 300 held-out accounts. Genre cohorts can overlap *within* a split, so their sample counts aren't additive; tuning never reads the held-out file or scores. Cohorts measure how well we rank all later likes for a user with that taste, not recall restricted to their cohort's genre.
- **Comparators and candidate set.** All methods rank the same unseen titles: mapped movies released before January 2017 with peer support, a smoothed peer rating of at least 6/10 and the pinned TMDB 500-vote evidence. All labels stay in the denominators, including unavailable titles. Most-popular ranks by cumulative peer likes, and trending by peer likes in the seven days ending at the January 1, 2017 peer cutoff (popularity breaks ties). That is a historical MovieLens proxy, not TMDB trending or live Watchlog traffic. Shipped uses `DISCOVERY_BLEND` and the actual app ranking code on this shared fixture, with a genre-Jaccard proxy for TMDB seed affinity and the app's in-memory co-like index in warm mode; it does not reproduce app candidate retrieval or the UI shortlist.
- **Hybrid.** Log popularity and peer quality provide the prior. Warm ranking uses peer co-likes, while sparse cold-start ranking withholds all peers from personalization and supplies only the three most recent training likes plus low ratings in that slice. It subtracts the catalog genre prior from a smoothed personal genre profile rather than assuming globally common genres are user's preferences. Both modes exclude every previously rated film as already seen. The hybrid weights 5★ more than 4–4.5★, adds director, top-billed cast and keyword matches, and subtracts genre affinity inferred from ratings ≤2.5★. 3–3.5★ ratings are neutral, not invented skips or mehs. MovieLens cannot establish swipe skips, actual meh/loved reactions, exposure, mood chips, watch completion, or tastes on an account with zero observations.
- **Metadata.** Keywords combine timestamped tags from the disjoint peer partition and a pinned, partial TMDB movie metadata snapshot. `tmdb-genre-metadata.json` contains public director/cast IDs and keywords only, collected by alternating among the top peer-popular titles with 500-vote evidence in each genre (up to 180 titles). Missing credits/keywords contribute no affinity; present-day fields are not historical observations. To deliberately refresh, inject `TMDB_READ_TOKEN` and run `node eval/capture-genre-metadata.mjs --refresh` after preparation. This bypasses existing cache entries and replaces them with fresh results. Without `--refresh`, capture reuses cached results and requests only misses. Either mode emits the snapshot on stdout, with at most 180 serial GETs and at least 350 ms between reads. Routine benchmark runs never refresh the pinned snapshot.
- **Decision.** Four fixed hybrid profiles are compared only on tuning data, maximizing the worst cohort/mode NDCG@10 margin over the stronger baseline (macro mean breaks ties). Test verifies the locked inputs and account disjointness, then reports hit, NDCG and recall at 10, with seeded 10,000-resample percentile 95% intervals across accounts, including paired intervals on the same accounts for every comparison. This is a retrospective comparison, not an estimate of causal uplift. To pass, every cohort in both modes must show a positive lower bound on the paired NDCG delta against **both** baselines and no interval wholly below zero against shipped on any metric. The raw report is under `eval/.data/genre-v1-report.json`.

The [held-out results](genre-results.md) include all per-cohort scores, paired intervals, and the no-ship decision.

### Budgeted live TMDB candidate audit

Run `REC_EVAL_MODE=cold REC_EVAL_TMDB_SOURCE=matched-fixture bash eval/run.sh` and then `REC_EVAL_MODE=cold REC_EVAL_TMDB_SOURCE=live bash eval/run.sh` with the read-only test token injected as `TMDB_READ_TOKEN` only for the live command. The matched audit uses the first 50 deterministic accounts from the standard cohort, two highest-rated recent training seeds per account, and one results page per endpoint. Live combines the first page of recommendations and similar titles for each seed and uses live Discover and trending lists. The fixture comparator uses its single synthetic neighbor list for each seed; title details for the training replay still come from the fixture in both modes. This compares candidate sources on known MovieLens likes, not the app's unbounded live behavior or whether users would enjoy new titles unmapped to MovieLens.

The live audit uses only allowlisted TMDB GETs, serially with at least 350 ms between requests, with a 220-request cache budget. Responses are stored in gitignored `eval/.data/tmdb-live-v1/` so reruns on the same checkout reuse the snapshot without new reads. Do not run the live audit concurrently or delete the cache to rerun it. It never writes the token to disk or uses it for normal app configuration. The `TMDB source audit` line includes the cohort hash, transport counts, mapped top-ten exposures, and tag agreement against MovieLens.

Historical matched audit before the 500-vote eligibility filter (50 accounts; 214 live GETs):

| Candidate source | Hit@10 | NDCG@10 | Recall@20 | Overlap with popularity@10 |
| --- | ---: | ---: | ---: | ---: |
| Matched fixture | 60.00% | 15.80% | 16.65% | 70.00% |
| Live TMDB | 2.00% | 0.13% | 0.83% | 0.00% |
| MovieLens popularity | 54.00% | 14.03% | 13.80% | 100.00% |

All 500 top-ten slots in each run had genres, but only 87 live slots mapped to MovieLens, versus 500 fixture slots. Mean genre Jaccard against MovieLens among mapped slots was 69.14% live versus 99.41% on the fixture. The two sources shared an average of 0.04 titles per user's top ten. In the six-account Romance-affinity subgroup, the live pool contained 4 of 63 held-out Romance likes versus 15 for the fixture; neither put any in the top ten. The live source missed nearly all known likes in this replay, but the offline labels cannot judge unmapped titles, and the fixture's synthetic source comes from the same dataset as the labels. Do not extrapolate these scores to live user satisfaction.

Add `REC_EVAL_LIVE_QUALITY=1` to the live command to compare Watchlog's top ten with the first ten unseen titles from the same cached TMDB weekly trending snapshot. The extra report reuses those responses and issues no additional requests. It reports per-account means, plus observation counts (unavailable values are excluded, not scored as zero). It measures fit against the three most-liked genres, liked release decades and the most common inferred genre-based mood; recent release share (current year or two preceding years); TMDB vote average and count where both exist; pairwise genre diversity; trending overlap; and whether each generated “Shares …” claim matches the displayed metadata and a liked seed.

The label-free consensus proxy counts picks that appear on the first recommendations page for both sampled liked seeds. Similar-title lists are not counted as consensus. This is agreement with a source already in the candidate pool, not an independent human judgment. Separately, the report counts held-out hits among MovieLens-mapped picks as a lower bound: a mapped title without a held-out like is not necessarily a bad recommendation.

Historical cached live comparison before the eligibility filter (50 accounts; 500 slots per list; zero new reads):

| Top-ten metric | Watchlog | TMDB weekly trending |
| --- | ---: | ---: |
| Genre / era / inferred mood fit | 68.2% / 7.0% / 57.2% | 52.0% / 0.0% / 43.6% |
| TMDB mean vote average / vote count | 7.10 / 3,324 | 7.48 / 956 |
| Recent share / genre diversity | 82.2% / 77.1% | 100.0% / 85.6% |
| Weekly trending overlap | 67.2% | 100.0% |
| Verified “Shares …” claims | 498 / 498 | 491 / 491 |
| On both seeds' recommendation pages | 0 / 500 | 0 / 500 |
| Known holdout matches / MovieLens-mapped picks | 1 / 87 | Not judgeable (0 mapped) |

The vote metrics have metadata for 444 Watchlog slots and 500 trending slots. The fit scores favor Watchlog on this snapshot, while trending is newer and more genre-diverse. Neither source passed the two-seed agreement test; this small, first-page-only proxy should not be read as evidence of no broader consensus.

### Tune and validate the ranking blend

```sh
bash eval/tune-blend.sh capture
bash eval/tune-blend.sh tune
bash eval/tune-blend.sh validate
```

Capture replays all four modes in disposable Postgres, then saves their fixed candidate pools, inputs and shipped **core ranker** top tens (before the Discover shelf eligibility filter and reranking) under the gitignored `eval/.data/blend-v1/` directory. It uses the 200 chronological accounts for both split styles; standard mode still uses random held-out likes, but excludes the exact same 200 users from its peer data. Accounts are stratified by their temporal training's dominant genre, ordered within strata by stable ID hash, then alternated into disjoint 100/100 splits. This makes standard results here non-comparable to the benchmark's separately sampled standard results. Candidate retrieval is not tuned.

The tune phase opens only tune files. It runs two deterministic coordinate sweeps, starting from shipped weights and maximizing the mean of temporal warm and cold NDCG@10. Standard warm and cold hit@10 must both match or beat their tune baselines; ties keep the current choice. The locked weights and split fingerprint are saved in `chosen.json`. TMDB credit metadata is absent offline, so director and cast weights stay at zero; dislike weight stays fixed because this replay contains only positive entries. Keyword affinity uses normalized MovieLens tags from non-cohort users and, in the temporal replay, tags added before the frozen snapshot. No live credentials or calls are needed.

Validation reads the locked choice and scores it without trying alternatives. It saves the aggregate, dominant-genre, and genre-affinity comparisons vs shipped rank and popularity in `validation-report.json`, with paired account wins/losses/ties on hit and NDCG. Affinity means at least five training likes and at least 30% of training likes tagged with that genre. The release gate requires positive mean temporal NDCG@10 gain, no hit@10 regression in any mode, and no temporal NDCG@10 or Romance/Horror affinity hit@10 or NDCG@10 regression. Small subgroups and paired counts are descriptive, not a significance claim.

First validation, 100 accounts per mode (hit@10 / NDCG@10):

| Mode | Locked blend | Shipped | Popularity | Paired NDCG wins / losses / ties vs shipped |
| --- | ---: | ---: | ---: | ---: |
| Standard warm | 71.00% / 22.88% | 68.00% / 22.87% | 58.00% / 14.09% | 22 / 18 / 60 |
| Standard cold | 67.00% / 17.63% | 65.00% / 17.48% | 58.00% / 14.09% | 32 / 28 / 40 |
| Temporal warm | 41.00% / 9.60% | 39.00% / 8.89% | 34.00% / 6.83% | 19 / 6 / 75 |
| Temporal cold | 40.00% / 7.05% | 39.00% / 6.94% | 34.00% / 6.83% | 20 / 19 / 61 |

The 107 scanned blends produced a tune-set mean temporal NDCG@10 gain from 9.23% to 10.30%; validation improved from 7.91% to 8.32%. The locked blend did not ship: temporal-cold Romance-affinity hit@10 fell from 33.33% to 25.00% (one account), and the only standard-cold Horror-affinity account lost its hit. Standard-warm Romance-affinity NDCG@10 also fell. No weights were changed after validation.

#### Independent specialty-cohort gate

With the pinned dataset already prepared, run `bash eval/tune-blend.sh cohort-preflight` before scoring the locked blend on a new cohort. It excludes all 200 original benchmark accounts and every account that supplied co-like evidence in either original warm replay. A candidate account must be eligible for both the standard and chronological splits. Membership uses chronological training likes only: at least five likes and 30% in the genre, or that genre is the account's most common training genre.

On `ml-latest-small`, 409 of 610 accounts were standard peers, 393 were temporal peers, and only one account was outside both peer pools and the benchmark. That account cannot form a standard split. Even ignoring prior peer exposure, just one account outside the benchmark is eligible for both splits, and it meets neither genre definition. There are **zero** independent Romance and **zero** independent Horror accounts to score. The locked blend remains unshipped and available for a genuinely independent sample; changing eligibility or reusing tuning peers would answer a different question.

To use the larger MovieLens 32M release as an account source only:

1. Prepare the pinned small dataset with `bash eval/run.sh`, then run `bash eval/tune-blend.sh cohort-select`. This downloads and checks the pinned 239 MB archive (no download on repeat), streams the ratings, and freezes the selected IDs, ratings, and cohort memberships under gitignored `eval/.data` before scoring. Preparation temporarily uses additional disk space for mapped candidates. Observe the GroupLens research license; do not ship or redistribute these artifacts.
2. Run `bash eval/tune-blend.sh cohort-replay`. All four replays print the same frozen cohort hash and use the original small-catalogue metadata, tags, popularity, and warm peer pools. The original 200 accounts still do not enter these peer pools. No live APIs are used.

An account must have a strict majority of its ratings mapped into the pinned small catalogue and be eligible for both original split methods after restriction to that catalogue. Namespace IDs by release and reject any account with even one exact mapped title/rating/timestamp match to the small release. Anonymized releases provide no cross-release identity key, so this rules out detectable repeated histories, not every possible overlap of people. Using the chronological training-only genre rule above, take the lowest salted SHA-256 ID hashes up to 60 Romance and 40 Horror account memberships. If a user is selected in both, count them once in the aggregate, but retain both cohort memberships.

The report compares the previously locked blend with shipped and popularity rankings, using paired account wins/losses/ties and 95% percentile confidence intervals for mean differences from 10,000 deterministic paired bootstrap resamples. For each genre and mode, an interval wholly below zero on either metric is a regression beyond sampling noise. An interval spanning zero does not establish equivalence. The existing standard warm/cold hit@10 no-regression requirement still applies.

The frozen 32M draw contained 100 distinct accounts (60 Romance, 40 Horror). The locked blend held or improved standard hit@10, but failed the specialty gate: temporal-warm Horror NDCG@10 fell from 6.53% to 5.56% (95% paired interval −2.01 to −0.18 percentage points); temporal-cold Romance fell from 5.57% to 4.45% (−2.32 to −0.05 points). Keep the shipped weights.
- `api` runs the real server aggregation. Where co-likes have insufficient support, the fallback uses **offline TMDB fixture candidates**, sorted by genre overlap and year proximity, with popularity ties. The result is repeatable, but it does not measure actual TMDB candidate quality.
- `full` runs the app's server-loaded candidate list through the production default Discover shelf, including its eligibility gate and reranking; `starter` applies the same shelf to just the editorial starter catalog. Both use the test users' known likes and a fixed day. `popular` is most-liked unseen across the mapped MovieLens catalog; `starterPopular` limits that baseline to the editorial catalog.
- `trending` is a MovieLens proxy, not TMDB weekly trending: unseen titles with the most peer likes in the seven days before the cutoff (latest peer-like timestamp for the standard modes), with ties and remaining slots filled by all-time popularity. The fixture's TMDB trending endpoint separately continues to serve the stable popularity list. The popularity and trending baselines use the full mapped catalog within each mode's availability rules and do not apply the app's additional vote floor, so this is an end-to-end shelf comparison, not a reranking ablation.
- Metrics are per-user macro averages: hit rate, precision, binary NDCG, genre match, and known-dislike rate at 10, plus recall at 20. Missing slots count as no hits. Genre match is overlap with any of the three most-liked training genres, independently of the loader's metadata omissions. Coverage is the fraction of the **full mapped catalog** exposed in the top 20 across all 200 accounts, including for the restricted starter runs. Missing ratings are unknown, not dislikes; the known-dislike column only counts explicit ratings of 2 or lower.
- At 10, genre diversity is mean pairwise Jaccard distance between known genre sets; novelty is mean rank among mapped titles in the training popularity chart (higher is less popular). Popular overlap compares each list with that user's unseen popularity top 10; pairwise Jaccard compares top-ten lists between accounts (lower is less repetition).
- The dominant-genre breakdown reports hit rate, NDCG, popular overlap, and the fraction of top-ten titles carrying that genre. Romance is not a dedicated rom-com cohort; see the separate guest replay.
- Diagnostic probes check whether saving a just-recommended title removes it from the authenticated API, how often server-loaded non-starter items have genres, and what each guest starter-list replay returns after its final swipe.
- The fixture's broader discovery pool uses the disjoint-user popularity counts and known genre tags, with synthetic runtimes only to exercise the short-movie filter. Guest replays consume the full editorial shelf before assessing the wider pool, and keep the original horror and rom-com histories alongside three-love concentrated variants. Day-over-day change is the fraction of the same account's top 10 replaced on the next UTC date.

This is an offline relevance check, not a measure of watch-through or retention. Random holdout tests recovery of known likes, not predictions on future releases. MovieLens participants and catalog should not be treated as representative of all Watchlog audiences.
