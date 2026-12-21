#!/usr/bin/env bash
#
# Fail a staging deploy loudly when the staging database has migrations that were
# never applied, instead of letting the site go live against an old schema.
#
# This exists because it happened: a migration reached staging but was not run
# on its database, and adding a photo failed with `column ... does not exist`,
# found only through Sentry. Migrations on staging are run by hand
# (`pnpm migrate:staging`), so this is the net under that habit: READ ONLY, it
# never applies anything and never changes the database.
#
#   - Production deploys: skipped. scripts/deploy-migrate.sh applies them there.
#   - Any other deploy: checks only when CHECK_MIGRATIONS_DATABASE_URL is set.
#     Set it in Netlify for the STAGING branch context alone, to the staging
#     database's session pooler URL (port 5432). Previews and other branches
#     have none set, so they are not checked and never touch a database.
#   - NODE_ENV=production for the check, for the same reason deploy-migrate.sh
#     sets it: unset, Payload would push the schema on connect.
set -euo pipefail

if [ "${CONTEXT:-}" = "production" ]; then
  echo "check-pending-migrations: production deploy - deploy-migrate.sh handles it."
  exit 0
fi

if [ -z "${CHECK_MIGRATIONS_DATABASE_URL:-}" ]; then
  echo "check-pending-migrations: CHECK_MIGRATIONS_DATABASE_URL not set for this deploy - skipping."
  exit 0
fi

echo "check-pending-migrations: checking the staging database for pending migrations..."
STATUS="$(NODE_ENV=production DATABASE_URL="$CHECK_MIGRATIONS_DATABASE_URL" pnpm --filter @vardenia/web migrate:status 2>&1)" || {
  echo "$STATUS" >&2
  echo "check-pending-migrations: could not read the migration status." >&2
  exit 1
}

# The status is a table; a row ending in "No" is a migration not applied yet.
PENDING="$(printf '%s\n' "$STATUS" | sed 's/\x1b\[[0-9;]*m//g' | grep -E '│[[:space:]]+No[[:space:]]+│' || true)"
if [ -n "$PENDING" ]; then
  echo "$PENDING" >&2
  echo "" >&2
  echo "check-pending-migrations: the staging database is missing the migrations above." >&2
  echo "Run  pnpm migrate:staging  (from your machine), then redeploy." >&2
  exit 1
fi
echo "check-pending-migrations: staging is up to date."
