/**
 * Apply pending migrations before the dev server starts (`pnpm dev`) - for a
 * database on THIS machine only.
 *
 * Payload's schema push is off for every remote database (seed/guard
 * mayPushSchema), and a remote database is never migrated from here by default:
 * the shared staging database is also the one every `pnpm dev` points at, so
 * migrating it on every start would let any branch, merged or not, change the
 * schema everybody tests on. It changes only when someone runs
 * `pnpm migrate:staging` after the work is on staging.
 *
 *   - a local database (localhost): migrated on every start, it is yours alone.
 *   - the remote database named in SEED_ALLOWED_DB: skipped, unless
 *     DEV_MIGRATE=1 is set for that run (`DEV_MIGRATE=1 pnpm dev`).
 *   - any other database, production above all: never, even with DEV_MIGRATE.
 *
 * A failing migration stops the start, loudly. NODE_ENV=production for the
 * child process, as scripts/deploy-migrate.sh does: unset, Payload would push
 * the schema on connect. Migrations need Supabase's session pooler (5432); the
 * app's URL uses the transaction pooler (6543).
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

/** Two keys from the root .env, read by hand: the file holds multi-line values a shell cannot source. */
function fromDotenv(key) {
  const file = join(root, '.env')
  if (!existsSync(file)) return undefined
  const line = readFileSync(file, 'utf8')
    .split('\n')
    .find((l) => l.startsWith(`${key}=`))
  return line
    ? line
        .slice(key.length + 1)
        .trim()
        .replace(/^["']|["']$/g, '')
    : undefined
}
const setting = (key) => process.env[key] || fromDotenv(key)

const url = setting('DATABASE_URL')
if (!url) {
  console.log('dev-migrate: no DATABASE_URL - skipping.')
  process.exit(0)
}

let parsed
try {
  parsed = new URL(url)
} catch {
  console.log('dev-migrate: DATABASE_URL is not a URL - skipping.')
  process.exit(0)
}
const host = parsed.hostname.toLowerCase()
const identity = `${decodeURIComponent(parsed.username)}@${host}${parsed.pathname}`.toLowerCase()
const local = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host)
const allowed = (setting('SEED_ALLOWED_DB') || '').trim().toLowerCase()

if (!local && !(allowed && identity === allowed)) {
  console.log(
    `dev-migrate: ${identity} is not named in SEED_ALLOWED_DB, so no migrations were applied to it.`,
  )
  process.exit(0)
}

if (!local && process.env.DEV_MIGRATE !== '1') {
  console.log(
    `dev-migrate: ${identity} is the shared database, so migrations are not applied from here.\n` +
      '             They are applied by hand once the work is on staging: pnpm migrate:staging\n' +
      "             (or DEV_MIGRATE=1 pnpm dev, to apply this branch's migrations to it now).",
  )
  process.exit(0)
}

const target = url.replace(':6543/', ':5432/')
console.log(`dev-migrate: applying pending migrations to ${identity} ...`)
const result = spawnSync('pnpm', ['migrate'], {
  cwd: join(root, 'apps', 'web'),
  env: { ...process.env, NODE_ENV: 'production', DATABASE_URL: target },
  input: 'y\n', // the generic data-loss prompt an old push marker raises
  stdio: ['pipe', 'inherit', 'inherit'],
})
if (result.status !== 0) {
  console.error('dev-migrate: a migration failed. Fix it before starting the server.')
  process.exit(result.status ?? 1)
}
