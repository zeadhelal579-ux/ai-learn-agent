#!/usr/bin/env bash
set -euo pipefail
audit_tmp=$(cat /tmp/ai-track-active-audit)
db_tmp=$(mktemp -d -t track-test-pg.XXXXXX)
trap 'pg_ctl -D "$db_tmp/data" -m fast -w stop >/dev/null 2>&1 || true' EXIT
initdb -U postgres -A trust --locale=C.UTF-8 -D "$db_tmp/data" >/dev/null
pg_ctl -D "$db_tmp/data" -l "$db_tmp/postgres.log" -o "-h '' -k $db_tmp -p 55463" -w start >/dev/null
export PGHOST="$db_tmp" PGPORT=55463 PGUSER=postgres PGDATABASE=postgres
psql -X -v ON_ERROR_STOP=1 -f tests/fixtures/schema.sql
for migration in backend/supabase/migrations/*.sql; do psql -X -v ON_ERROR_STOP=1 -f "$migration"; done
"$audit_tmp/node_modules/.bin/esbuild" "$audit_tmp/backend/src/index.ts" --bundle --platform=node --format=esm --outfile="$db_tmp/worker.mjs"
printf '%s\n' "$db_tmp" > /tmp/ai-track-audit-db
node tests/fixtures/server.mjs "$db_tmp/worker.mjs" "$audit_tmp/frontend/dist"
