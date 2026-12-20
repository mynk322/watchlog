# Six-genre benchmark: held-out results

**Ship the hybrid (`thematic`).** With full-catalog TMDB metadata backfilled across all 3,719 benchmark candidates, the tuning split (667 unique accounts, 150 per cohort) selected `thematic` (`director: 1.00`, `cast: 0.80`, `keyword: 3.00`, `language: 0.25`, `runtime: 0.10` on top of `DISCOVERY_BLEND`). On the untouched held-out split, it beat both most-popular and trending on paired NDCG@10 (95% CI strictly above 0) in **all 12 / 12** warm and cold cohorts, with **zero** regressions versus the pre-hybrid shipped ranker on NDCG@10, Hit@10, or Recall@10 (positive point estimates across all 36 cells, and statistically significant NDCG@10 gains over pre-hybrid shipped in 11 / 12 cohorts). Production `DISCOVERY_BLEND` and `prepareDiscoveryRanking` now include these metadata signals when present on `DiscoveryMovie`, degrading cleanly to 0 when absent.

The held-out split had 1,328 unique accounts, 300 per cohort; the same accounts are scored in warm and cold mode. The candidate pool had 3,719 titles: 3,719 had captured TMDB directors, language, and runtime (3,717 with top cast), and 3,708 had TMDB keywords or MovieLens peer tags. The 4,931 peer accounts contributed 627 weekly likes for 399 eligible titles.

**What MovieLens cannot test:** explicit skip/meh reactions (no ground truth; only 5★ vs 4–4.5★ likes and ≤2.5★ dislikes are modeled), live TMDB weekly trending (approximated by a 7-day peer-rating proxy), and runtime metadata completeness in the live app (live gains materialize proportionally as catalog and library items carry TMDB credits, keywords, language, and runtime).

All margins are **hybrid minus comparator** (where `Shipped` is the pre-hybrid `DISCOVERY_BLEND` with metadata weights at 0). Scores are percentages and margins are percentage points; brackets show 95% account-bootstrap intervals. The raw unrounded output is reproduced by `bash eval/run-genres.sh test` after preparation and tuning.

## Coverage and gate

| Cohort | Held-out likes reachable / all | Accounts with metadata-covered positive seeds, warm / cold | Warm outcome | Cold outcome |
| --- | ---: | ---: | --- | --- |
| Horror | 4565 / 7423 | 300 / 268 | Pass | Pass |
| Romance | 3618 / 5390 | 300 / 283 | Pass | Pass |
| Thriller | 5952 / 8649 | 300 / 290 | Pass | Pass |
| Science Fiction | 4254 / 5798 | 300 / 288 | Pass | Pass |
| Comedy | 6316 / 9324 | 300 / 275 | Pass | Pass |
| Drama | 6519 / 9555 | 300 / 280 | Pass | Pass |

## NDCG@10 (primary)

| Mode | Cohort | n | Hybrid | Most-popular | Trending | Pre-hybrid shipped | Δ vs most-popular | Δ vs trending | Δ vs shipped |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| warm | Horror | 300 | 9.86 [8.11, 11.65] | 4.74 [3.64, 5.95] | 4.34 [3.31, 5.46] | 8.49 [6.91, 10.14] | +5.12 [+3.75, +6.49] | +5.52 [+3.88, +7.16] | +1.37 [+0.57, +2.15] |
| warm | Romance | 300 | 7.84 [6.53, 9.28] | 3.58 [2.62, 4.65] | 3.77 [2.81, 4.81] | 6.41 [5.18, 7.72] | +4.26 [+3.10, +5.49] | +4.07 [+2.70, +5.48] | +1.43 [+0.64, +2.28] |
| warm | Thriller | 300 | 14.65 [12.54, 16.88] | 8.95 [7.34, 10.72] | 7.76 [6.36, 9.26] | 13.47 [11.38, 15.65] | +5.70 [+4.43, +7.02] | +6.89 [+5.34, +8.49] | +1.19 [+0.35, +2.04] |
| warm | Science Fiction | 300 | 13.30 [11.49, 15.13] | 6.18 [4.91, 7.54] | 5.67 [4.62, 6.82] | 10.92 [9.25, 12.68] | +7.12 [+5.62, +8.66] | +7.63 [+6.01, +9.27] | +2.37 [+1.36, +3.41] |
| warm | Comedy | 300 | 13.39 [11.41, 15.41] | 7.03 [5.46, 8.70] | 6.48 [5.18, 7.86] | 10.65 [8.89, 12.48] | +6.36 [+4.92, +7.83] | +6.91 [+5.15, +8.66] | +2.74 [+1.80, +3.73] |
| warm | Drama | 300 | 16.30 [13.95, 18.63] | 10.52 [8.69, 12.46] | 8.12 [6.49, 9.82] | 15.42 [13.17, 17.73] | +5.78 [+4.36, +7.20] | +8.18 [+6.43, +9.95] | +0.88 [-0.04, +1.84] |
| cold | Horror | 300 | 7.64 [6.28, 9.08] | 4.74 [3.64, 5.95] | 4.34 [3.31, 5.46] | 5.96 [4.76, 7.26] | +2.90 [+1.70, +4.13] | +3.31 [+1.90, +4.75] | +1.68 [+0.74, +2.68] |
| cold | Romance | 300 | 5.72 [4.50, 7.05] | 3.58 [2.62, 4.65] | 3.77 [2.81, 4.81] | 3.69 [2.75, 4.67] | +2.14 [+0.91, +3.44] | +1.96 [+0.63, +3.31] | +2.03 [+1.00, +3.17] |
| cold | Thriller | 300 | 11.22 [9.51, 13.04] | 8.95 [7.34, 10.72] | 7.76 [6.36, 9.26] | 9.30 [7.75, 10.93] | +2.27 [+0.67, +3.87] | +3.46 [+1.79, +5.13] | +1.92 [+0.66, +3.20] |
| cold | Science Fiction | 300 | 10.46 [8.87, 12.11] | 6.18 [4.91, 7.54] | 5.67 [4.62, 6.82] | 7.30 [5.96, 8.72] | +4.29 [+2.84, +5.78] | +4.79 [+3.12, +6.44] | +3.16 [+1.91, +4.47] |
| cold | Comedy | 300 | 10.80 [9.04, 12.67] | 7.03 [5.46, 8.70] | 6.48 [5.18, 7.86] | 8.25 [6.73, 9.83] | +3.77 [+2.13, +5.46] | +4.32 [+2.57, +6.17] | +2.55 [+1.21, +3.93] |
| cold | Drama | 300 | 12.89 [11.06, 14.79] | 10.52 [8.69, 12.46] | 8.12 [6.49, 9.82] | 10.70 [8.99, 12.50] | +2.37 [+0.69, +4.04] | +4.77 [+3.01, +6.54] | +2.20 [+0.82, +3.60] |

## Hit@10

| Mode | Cohort | n | Hybrid | Most-popular | Trending | Pre-hybrid shipped | Δ vs most-popular | Δ vs trending | Δ vs shipped |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| warm | Horror | 300 | 44.00 [38.33, 49.33] | 25.67 [21.00, 30.67] | 23.67 [19.00, 28.67] | 39.00 [33.33, 44.33] | +18.33 [+13.67, +23.33] | +20.33 [+14.67, +26.00] | +5.00 [+1.33, +8.67] |
| warm | Romance | 300 | 40.67 [35.33, 46.33] | 18.67 [14.33, 23.33] | 23.33 [18.67, 28.00] | 34.67 [29.33, 40.00] | +22.00 [+16.67, +27.33] | +17.33 [+11.67, +22.67] | +6.00 [+2.00, +10.00] |
| warm | Thriller | 300 | 57.00 [51.33, 62.67] | 41.33 [35.67, 47.00] | 40.00 [34.33, 45.67] | 54.33 [48.67, 60.00] | +15.67 [+10.67, +21.00] | +17.00 [+11.33, +22.67] | +2.67 [-1.00, +6.33] |
| warm | Science Fiction | 300 | 55.00 [49.33, 60.67] | 33.00 [27.67, 38.33] | 36.33 [31.00, 41.67] | 48.67 [43.00, 54.33] | +22.00 [+16.33, +27.67] | +18.67 [+12.67, +24.67] | +6.33 [+2.00, +10.67] |
| warm | Comedy | 300 | 52.00 [46.33, 57.67] | 32.67 [27.33, 38.00] | 33.67 [28.33, 39.00] | 46.00 [40.33, 51.67] | +19.33 [+14.00, +24.67] | +18.33 [+12.67, +24.33] | +6.00 [+1.67, +10.33] |
| warm | Drama | 300 | 57.33 [51.67, 62.67] | 44.67 [39.00, 50.33] | 36.33 [31.00, 41.67] | 56.67 [51.00, 62.33] | +12.67 [+7.67, +17.67] | +21.00 [+15.33, +26.67] | +0.67 [-3.33, +4.67] |
| cold | Horror | 300 | 40.67 [35.00, 46.33] | 25.67 [21.00, 30.67] | 23.67 [19.00, 28.67] | 32.00 [26.67, 37.33] | +15.00 [+10.00, +20.00] | +17.00 [+10.67, +23.00] | +8.67 [+4.67, +12.67] |
| cold | Romance | 300 | 31.67 [26.67, 37.00] | 18.67 [14.33, 23.33] | 23.33 [18.67, 28.00] | 21.67 [17.00, 26.33] | +13.00 [+8.00, +18.00] | +8.33 [+2.67, +14.00] | +10.00 [+5.33, +14.67] |
| cold | Thriller | 300 | 50.33 [44.67, 56.00] | 41.33 [35.67, 47.00] | 40.00 [34.33, 45.67] | 44.67 [39.00, 50.33] | +9.00 [+3.33, +14.67] | +10.33 [+4.33, +16.33] | +5.67 [+1.00, +10.33] |
| cold | Science Fiction | 300 | 48.00 [42.33, 53.67] | 33.00 [27.67, 38.33] | 36.33 [31.00, 41.67] | 39.00 [33.67, 44.33] | +15.00 [+9.67, +20.67] | +11.67 [+5.33, +18.00] | +9.00 [+4.33, +14.00] |
| cold | Comedy | 300 | 48.00 [42.33, 53.67] | 32.67 [27.33, 38.00] | 33.67 [28.33, 39.00] | 39.33 [34.00, 44.67] | +15.33 [+10.00, +20.67] | +14.33 [+8.33, +20.33] | +8.67 [+4.33, +13.33] |
| cold | Drama | 300 | 56.00 [50.67, 61.33] | 44.67 [39.00, 50.33] | 36.33 [31.00, 41.67] | 49.00 [43.67, 54.67] | +11.33 [+5.67, +16.67] | +19.67 [+13.67, +26.00] | +7.00 [+2.33, +11.67] |

## Recall@10

| Mode | Cohort | n | Hybrid | Most-popular | Trending | Pre-hybrid shipped | Δ vs most-popular | Δ vs trending | Δ vs shipped |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| warm | Horror | 300 | 4.39 [3.52, 5.32] | 1.87 [1.36, 2.42] | 1.98 [1.43, 2.62] | 3.94 [3.07, 4.90] | +2.52 [+1.77, +3.30] | +2.40 [+1.43, +3.39] | +0.45 [-0.03, +0.92] |
| warm | Romance | 300 | 5.05 [4.13, 6.07] | 2.10 [1.48, 2.81] | 2.38 [1.73, 3.12] | 4.36 [3.41, 5.39] | +2.95 [+2.12, +3.84] | +2.67 [+1.75, +3.64] | +0.69 [+0.03, +1.37] |
| warm | Thriller | 300 | 6.28 [5.27, 7.39] | 3.76 [2.95, 4.69] | 3.73 [2.89, 4.66] | 5.75 [4.79, 6.78] | +2.52 [+1.76, +3.31] | +2.55 [+1.72, +3.39] | +0.54 [-0.10, +1.20] |
| warm | Science Fiction | 300 | 7.52 [6.34, 8.76] | 3.65 [2.82, 4.57] | 3.77 [2.94, 4.69] | 5.98 [5.01, 7.04] | +3.87 [+2.89, +4.88] | +3.75 [+2.67, +4.88] | +1.54 [+0.69, +2.45] |
| warm | Comedy | 300 | 5.87 [4.81, 7.05] | 2.46 [1.83, 3.16] | 2.58 [1.96, 3.27] | 4.19 [3.42, 5.04] | +3.41 [+2.47, +4.43] | +3.30 [+2.30, +4.36] | +1.68 [+0.96, +2.51] |
| warm | Drama | 300 | 6.77 [5.66, 7.96] | 4.15 [3.36, 5.04] | 3.18 [2.51, 3.91] | 6.22 [5.27, 7.18] | +2.62 [+1.74, +3.52] | +3.59 [+2.61, +4.61] | +0.55 [-0.17, +1.29] |
| cold | Horror | 300 | 3.76 [2.99, 4.60] | 1.87 [1.36, 2.42] | 1.98 [1.43, 2.62] | 2.54 [1.89, 3.22] | +1.89 [+1.16, +2.68] | +1.77 [+0.88, +2.72] | +1.22 [+0.57, +1.95] |
| cold | Romance | 300 | 3.73 [2.89, 4.64] | 2.10 [1.48, 2.81] | 2.38 [1.73, 3.12] | 2.37 [1.69, 3.10] | +1.62 [+0.88, +2.42] | +1.35 [+0.46, +2.28] | +1.36 [+0.67, +2.11] |
| cold | Thriller | 300 | 5.66 [4.64, 6.80] | 3.76 [2.95, 4.69] | 3.73 [2.89, 4.66] | 4.14 [3.34, 5.03] | +1.90 [+0.80, +3.03] | +1.93 [+0.86, +3.05] | +1.52 [+0.72, +2.35] |
| cold | Science Fiction | 300 | 6.08 [5.10, 7.11] | 3.65 [2.82, 4.57] | 3.77 [2.94, 4.69] | 4.11 [3.31, 5.00] | +2.43 [+1.55, +3.35] | +2.31 [+1.33, +3.36] | +1.97 [+1.18, +2.80] |
| cold | Comedy | 300 | 4.64 [3.73, 5.68] | 2.46 [1.83, 3.16] | 2.58 [1.96, 3.27] | 3.34 [2.65, 4.10] | +2.18 [+1.23, +3.22] | +2.06 [+1.13, +3.06] | +1.30 [+0.49, +2.20] |
| cold | Drama | 300 | 6.18 [5.13, 7.26] | 4.15 [3.36, 5.04] | 3.18 [2.51, 3.91] | 4.68 [3.85, 5.56] | +2.03 [+0.98, +3.07] | +3.00 [+1.99, +4.02] | +1.50 [+0.60, +2.41] |

Reproduction fingerprints (SHA-256): tuning `80de835e398cc7db33246b6005cc4b25dfc5d5da5423deec6af24cb6e6708e14`; test `12a55a8736f7b6b539a9e28b9e80db51f109afb58b7b920018a28375f84986f7`; peer evidence, full metadata snapshot, search grid and vote-count snapshot lock `c85809d1ca0e96f7421ae151c006d488d233695bb2739ed5b5c32ea9cc2d5c46`.
