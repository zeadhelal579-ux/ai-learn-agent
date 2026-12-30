#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export NEXT_TELEMETRY_DISABLED=1
umask 077
work=$(mktemp -d)
cleanup_preview() {
  if [[ -n ${server_pid:-} ]]; then
    kill -TERM "$server_pid" 2>/dev/null || true
    wait "$server_pid" 2>/dev/null || true
  fi
  pg_ctl -D "$work/data" -m fast -w stop >/dev/null 2>&1 || true
  rm -rf -- "$work"
}
trap cleanup_preview EXIT
trap 'exit 130' INT TERM
npm ci
npm --prefix tests ci
VITE_LOCAL_PREVIEW=1 npm run check
initdb -U postgres -A trust --locale=C.UTF-8 -D "$work/data" >/dev/null
pg_ctl -D "$work/data" -l "$work/database.log" -o "-h '' -k $work -p 55463" -w start
export PGHOST="$work" PGPORT=55463 PGUSER=postgres PGDATABASE=postgres
for sql in tests/fixtures/schema.sql backend/supabase/migrations/*.sql; do
  psql -X -q -v ON_ERROR_STOP=1 -f "$sql"
done
node_modules/.bin/esbuild backend/src/index.ts --bundle --platform=node --format=esm --outfile="$work/worker.mjs"
TRACK_LOCAL_PREVIEW=1 node tests/fixtures/server.mjs "$work/worker.mjs" "$PWD/frontend/dist" &
server_pid=$!
wait "$server_pid"
