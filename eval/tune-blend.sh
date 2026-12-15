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
  *)
    printf 'Usage: bash eval/tune-blend.sh {capture|tune|validate|cohort-preflight}\n' >&2
    exit 2
    ;;
esac
