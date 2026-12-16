#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

case "${1:-}" in
  capture)
    for mode in warm cold temporal temporal-cold; do
      REC_EVAL_CAPTURE_BLEND=1 REC_EVAL_MODE="$mode" REC_EVAL_TMDB_SOURCE=fixture \
        REC_EVAL_TEMPORAL_SHARED=0 REC_EVAL_LIVE_QUALITY=0 bash eval/run.sh
    done
    ;;
  tune)
    REC_EVAL_BLEND_PHASE=tune node_modules/.bin/vitest run --config eval/vitest.config.ts --reporter=verbose -t "searches the tune-only blend"
    ;;
  validate)
    REC_EVAL_BLEND_PHASE=validate node_modules/.bin/vitest run --config eval/vitest.config.ts --reporter=verbose -t "scores the locked blend on validation"
    ;;
  cohort-preflight)
    REC_EVAL_BLEND_PHASE=cohort-preflight node_modules/.bin/vitest run --config eval/vitest.config.ts --reporter=verbose -t "audits independent genre cohort feasibility before scoring"
    ;;
  cohort-select)
    archive=eval/.data/ml-32m.zip
    if [[ ! -f eval/.data/movielens.json ]]; then
      printf 'Prepare the pinned small catalog first with bash eval/run.sh.\n' >&2
      exit 1
    fi
    if [[ ! -f "$archive" ]]; then
      curl --fail --show-error --silent --location --max-time 300 --max-filesize 250000000 \
        https://files.grouplens.org/datasets/movielens/ml-32m.zip -o "$archive.part"
      mv "$archive.part" "$archive"
    fi
    candidates=eval/.data/cohort-candidates.jsonl
    trap 'rm -f "$candidates" "$candidates.part"' EXIT
    python3 eval/prepare-cohort.py "$archive" > "$candidates.part"
    mv "$candidates.part" "$candidates"
    REC_EVAL_TEMPORAL_SHARED=0 REC_EVAL_BLEND_PHASE=cohort-select node_modules/.bin/vitest run \
      --config eval/vitest.config.ts --reporter=verbose -t "freezes the independent 32M genre cohort"
    ;;
  cohort-replay)
    for mode in warm cold temporal temporal-cold; do
      REC_EVAL_INDEPENDENT_COHORT=1 REC_EVAL_CAPTURE_BLEND=0 REC_EVAL_MODE="$mode" REC_EVAL_TMDB_SOURCE=fixture \
        REC_EVAL_TEMPORAL_SHARED=0 REC_EVAL_LIVE_QUALITY=0 bash eval/run.sh
    done
    ;;
  *)
    printf 'Usage: bash eval/tune-blend.sh {capture|tune|validate|cohort-preflight|cohort-select|cohort-replay}\n' >&2
    exit 2
    ;;
esac
