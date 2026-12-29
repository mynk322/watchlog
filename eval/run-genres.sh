#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

case "${1:-}" in
  prepare)
    mkdir -p eval/.data
    archive=eval/.data/ml-32m.zip
    if [[ ! -f "$archive" ]]; then
      curl --fail --show-error --silent --location --max-time 300 --max-filesize 250000000 \
        https://files.grouplens.org/datasets/movielens/ml-32m.zip -o "$archive.part"
      printf '%s  %s\n' e4a68655d7386b8f95f2f2424b2ff975dfdd15ffd59e0d864a14dca43e99d6ee "$archive.part" | sha256sum -c
      mv "$archive.part" "$archive"
    fi
    python3 eval/prepare-genres.py "$archive" eval/.data
    ;;
  tune|test)
    REC_EVAL_GENRE_PHASE="$1" node_modules/.bin/vitest run --config eval/vitest.config.ts eval/genre-benchmark.test.ts
    ;;
  *)
    printf 'Usage: bash eval/run-genres.sh {prepare|tune|test}\n' >&2
    exit 2
    ;;
esac
