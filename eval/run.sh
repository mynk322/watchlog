#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ ! -x node_modules/.bin/vitest ]]; then
  echo "Install the app dependencies first with npm ci (Node 24 recommended)." >&2
  exit 1
fi

mkdir -p eval/.data
archive=eval/.data/ml-latest-small.zip
if [[ ! -f "$archive" ]]; then
  curl --fail --show-error --silent --location \
    https://files.grouplens.org/datasets/movielens/ml-latest-small.zip -o "$archive.part"
  mv "$archive.part" "$archive"
fi
prepared="$(mktemp eval/.data/movielens.XXXXXX)"
trap 'rm -f "$prepared"' EXIT
python3 eval/prepare.py "$archive" > "$prepared"
mv "$prepared" eval/.data/movielens.json

password="$(node -p 'require("node:crypto").randomBytes(20).toString("hex")')"
container="$(docker run --rm -d -e POSTGRES_USER=watchlog_eval -e POSTGRES_DB=watchlog_rec_eval \
  -e POSTGRES_PASSWORD="$password" -p 127.0.0.1::5432 postgres:17-alpine)"
trap 'docker rm -f "$container" >/dev/null' EXIT
for ((attempt=0; attempt<30; attempt++)); do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U watchlog_eval -d watchlog_rec_eval >/dev/null; then
    break
  fi
  sleep 1
done
docker exec "$container" pg_isready -h 127.0.0.1 -U watchlog_eval -d watchlog_rec_eval >/dev/null
port="$(docker port "$container" 5432/tcp)"
export DATABASE_URL="postgresql://watchlog_eval:$password@$port/watchlog_rec_eval"
unset NODE_OPTIONS DOTENV_CONFIG_PATH
node_modules/.bin/prisma migrate deploy
node_modules/.bin/vitest run --config eval/vitest.config.ts --reporter=verbose
