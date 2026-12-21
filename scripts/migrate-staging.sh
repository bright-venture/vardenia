#!/usr/bin/env bash
#
# Apply pending migrations to the STAGING database, by hand:  pnpm migrate:staging
# See their status first, changing nothing:                    pnpm migrate:staging:status
#
# Where the staging database's URL comes from, first match wins:
#   1. STAGING_MIGRATE_DATABASE_URL, in the environment or a git-ignored
#      .env.staging at the repo root (the session pooler URL, port 5432).
#   2. DATABASE_URL in the root .env, but ONLY when that database is the one
#      named in the same file's SEED_ALLOWED_DB. That is the shared dev/staging
#      project; .env.prod sets SEED_ALLOWED_DB empty, so production can never
#      match. The port is moved to the session pooler (5432) for migrating.
# It never reads .env.prod, and it shows the project and asks you to type it
# back before it changes anything.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -z "${STAGING_MIGRATE_DATABASE_URL:-}" ] && [ -f .env.staging ]; then
  STAGING_MIGRATE_DATABASE_URL="$(grep -E '^STAGING_MIGRATE_DATABASE_URL=' .env.staging | head -1 | cut -d= -f2-)"
fi

# Two keys from a dotenv file, read by hand: the file holds multi-line values a
# shell cannot source.
dotenv_value() { [ -f "$2" ] && grep -E "^$1=" "$2" | head -1 | cut -d= -f2- | tr -d "\"'" || true; }
identity_of() { printf '%s' "$1" | sed -E 's#^[a-z]+://([^:@]+)(:[^@]*)?@([^:/]+).*/([^/?]+).*$#\1@\3/\4#' | tr 'A-Z' 'a-z'; }

if [ -z "${STAGING_MIGRATE_DATABASE_URL:-}" ]; then
  ENV_URL="$(dotenv_value DATABASE_URL .env)"
  ALLOWED="$(dotenv_value SEED_ALLOWED_DB .env | tr 'A-Z' 'a-z')"
  if [ -n "$ENV_URL" ] && [ -n "$ALLOWED" ] && [ "$(identity_of "$ENV_URL")" = "$ALLOWED" ]; then
    STAGING_MIGRATE_DATABASE_URL="${ENV_URL/:6543\//:5432/}"
    FROM_ENV=1 # proven to be the shared dev/staging database by SEED_ALLOWED_DB
  fi
fi
if [ -z "${STAGING_MIGRATE_DATABASE_URL:-}" ]; then
  echo "migrate-staging: no staging database found." >&2
  echo "  Set STAGING_MIGRATE_DATABASE_URL (environment or .env.staging), or make sure" >&2
  echo "  .env has DATABASE_URL and a SEED_ALLOWED_DB that names that same database." >&2
  exit 1
fi

URL="$STAGING_MIGRATE_DATABASE_URL"
# The project is the part of the user name after the dot: postgres.<project>
REF="$(printf '%s' "$URL" | sed -E 's#^[a-z]+://([^:@]+)(:[^@]*)?@.*#\1#; s#^[^.]*\.##')"
HOST="$(printf '%s' "$URL" | sed -E 's#^[a-z]+://[^@]*@([^:/]+).*#\1#')"
# Read-only: show which migrations are applied, change nothing, ask nothing.
if [ "${1:-}" = "--status" ]; then
  echo "Migration status of the staging database (project '$REF'):"
  NODE_ENV=production DATABASE_URL="$URL" pnpm --filter @vardenia/web migrate:status
  exit 0
fi

echo "About to apply pending migrations to the staging database (project '$REF', $HOST)."
if [ "${FROM_ENV:-}" = "1" ]; then
  # .env's SEED_ALLOWED_DB names this database, so it is the shared dev/staging
  # one and never production: confirming intent is enough.
  WANT="staging"
else
  # An explicitly given URL is not proven by anything, so type its project back.
  WANT="$REF"
fi
read -r -p "Type exactly '$WANT' to continue: " ANSWER
if [ "$ANSWER" != "$WANT" ]; then
  echo "migrate-staging: not confirmed - nothing changed." >&2
  exit 1
fi

# Migrations come from the code checked out here, so the branch matters: from
# staging (up to date) this applies exactly what staging has; from another
# branch it applies that branch's migrations, merged or not, to the shared
# staging database. Say so, and ask for a second confirmation off staging.
BRANCH="$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo unknown)"
if [ "$BRANCH" != "staging" ]; then
  echo ""
  echo "You are on branch '$BRANCH', not 'staging'. This applies the migrations"
  echo "of '$BRANCH', including any that are not merged into staging yet, and"
  echo "it will not apply migrations that exist only on staging."
  read -r -p "Type the branch name to continue anyway: " BRANCH_ANSWER
  if [ "$BRANCH_ANSWER" != "$BRANCH" ]; then
    echo "migrate-staging: not confirmed - nothing changed." >&2
    exit 1
  fi
fi

# NODE_ENV=production keeps Payload's schema push off, as deploy-migrate.sh does.
# `echo y` answers the generic data-loss prompt the old push marker raises.
echo y | NODE_ENV=production DATABASE_URL="$URL" pnpm --filter @vardenia/web migrate
