import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Indexes on `_parent_id` for three locale tables (1 December 2026).
 *
 * Payload gives every `*_locales` table one unique index on
 * (`_locale`, `_parent_id`). Its joins filter on `_parent_id` alone, which
 * that index cannot serve, so Postgres scans the table: the Supabase index
 * advisor flagged `media_locales` (the largest cost: about 430k calls),
 * `businesses_locales` and `businesses_stay_packages_locales`.
 *
 * Additive and idempotent. These are plain indexes outside the Payload schema,
 * so the schema snapshot (.json) is not touched. The tables are small and
 * written rarely, so the write cost is negligible. `CREATE INDEX` (not
 * `CONCURRENTLY`) because migrations run inside a transaction; the lock is
 * short on tables this size and `lock_timeout` stops it waiting behind a
 * long query.
 *
 * `down` drops the three indexes.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  CREATE INDEX IF NOT EXISTS "media_locales_parent_id_idx" ON "payload"."media_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "businesses_locales_parent_id_idx" ON "payload"."businesses_locales" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "businesses_stay_packages_locales_parent_id_idx" ON "payload"."businesses_stay_packages_locales" USING btree ("_parent_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP INDEX IF EXISTS "payload"."media_locales_parent_id_idx";
  DROP INDEX IF EXISTS "payload"."businesses_locales_parent_id_idx";
  DROP INDEX IF EXISTS "payload"."businesses_stay_packages_locales_parent_id_idx";`)
}
