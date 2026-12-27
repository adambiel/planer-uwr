#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "$0")" && pwd)
catalogs=${PLANER_CATALOG_DIR:-"$HOME/planer-ii"}
export PLANER_PORT=${PLANER_PORT:-3077}
compose=(docker compose --project-name planer-local --file "$root/compose.local.yml")

for file in im.json ii.json; do
  if [[ ! -s "$catalogs/$file" ]]; then
    echo "Brakuje katalogu $catalogs/$file. Sprawdź instrukcję w README.md." >&2
    exit 1
  fi
done

"${compose[@]}" up -d --wait --wait-timeout 60 db
tar -cf - -C "$catalogs" im.json ii.json -C "$root/planer-uwr-webapp" \
  package.json package-lock.json tsconfig.json imports/domain server/imports tests/catalog.ts |
  "${compose[@]}" run --rm -T --no-deps importer

"${compose[@]}" up -d --no-deps --build --force-recreate app
url="http://localhost:$PLANER_PORT/"
curl --retry 15 --retry-all-errors --retry-delay 1 -fsS -o /dev/null "$url"
echo "Planer UWr · $url"
