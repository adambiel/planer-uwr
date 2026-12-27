#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
if [[ $# -gt 1 || ( $# -eq 1 && "$1" != --preview ) ]]; then
  echo "Usage: bash planer-uwr-webapp/tests/e2e/run.sh [--preview]" >&2
  exit 2
fi

network="planer-e2e-$$"
image=planer-uwr-webapp:e2e
mongo="mongodb://db:27017/planer"
docker build --tag "$image" .
docker network create "$network" >/dev/null
db=
app=
cleanup() {
  set +e
  if [[ -n "$app" ]]; then docker stop -t 3 "$app" >/dev/null; fi
  if [[ -n "$db" ]]; then docker stop -t 3 "$db" >/dev/null; fi
  docker network rm "$network" >/dev/null
}
trap cleanup EXIT

db=$(docker run --rm -d --network "$network" --network-alias db --tmpfs /data/db mongo:4.4)
tar -C planer-uwr-webapp -cf - package.json package-lock.json tsconfig.json imports/domain \
  server/imports tests/catalog.ts tests/fixtures/im.json tests/fixtures/ii.json |
  docker run --rm -i --network "$network" -w /work -e MONGO_URL="$mongo" node:14.17-slim sh -ec '
  tar -xf -
  npm ci --no-optional --ignore-scripts --no-audit
  npm run catalog:build
  for source in im ii; do
    node .meteor/local/catalog/server/imports/cli.js --test "tests/fixtures/$source.json"
  done'

app=$(docker run --rm -d --network "$network" -p 127.0.0.1::3000 -e PORT=3000 \
  -e ROOT_URL=http://127.0.0.1/ -e MONGO_URL="$mongo" \
  -e 'METEOR_SETTINGS={"public":{"catalogMode":"test"}}' "$image")
url="http://$(docker port "$app" 3000/tcp)/"
curl --retry 15 --retry-all-errors --retry-delay 1 -fsS -o /dev/null "$url"
if [[ "${1:-}" == --preview ]]; then
  echo "Podgląd testowy $url (Ctrl+C kończy sesję)"
  docker logs -f "$app"
  exit
fi
python3 planer-uwr-webapp/tests/e2e/isim.py "$url"
